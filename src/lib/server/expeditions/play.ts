// Expéditions, côté joueurs : missions proposées (tirées parmi celles du MJ, renouvelées d'elles-mêmes),
// départ d'une équipe, retour et butin.
//
// Les cartes envoyées restent à leur propriétaire mais sont bloquées : une ligne de
// `expedition_cards` par carte (clé primaire = la carte, elle ne part donc qu'une fois à la fois),
// supprimée au retour. Échanges, boutique et quêtes ignorent les cartes qui ont une telle ligne.

import { Prisma } from '@prisma/client';
import { isEmptyReward, type ShopReward } from '$lib/cards/shop';
import type { OwnedCard } from '$lib/cards/types';
import {
	assignSlots,
	buildMission,
	drawLots,
	drawsFor,
	lotChances,
	mergeRewards,
	minutesFor,
	pickMissions,
	readMission,
	scoreTeam,
	type Mission
} from '$lib/expeditions/rules';
import { prisma } from '../prisma';
import { withRetry } from '../cards/boosters';
import { READ_ALL, ownedForReader, type Viewer } from '../cards/secrets';
import { CardError, getRules } from '../cards/settings';
import { grantReward } from '../cards/shop';
import { COPY_INCLUDE, ownedView, setTotals } from '../cards/views';
import { copyFactsOf } from '../quests/play';
import { catalog, getConfig } from './config';
import { publishedMissions } from './missions';

const TX = { timeout: 20_000 } as const;

export interface OfferView {
	id: number;
	/** La mission, sans le contenu de son butin propre (il reste une surprise). */
	mission: Mission;
	/** Butin propre à la mission, avec ses chances ; null : la table générale. */
	lots: { name: string; chance: number }[] | null;
	expiresAt: string;
}

export interface ExpeditionView {
	id: number;
	mission: Mission;
	/** De 0 à 1. */
	score: number;
	startedAt: string;
	endsAt: string;
	/** Rentrée : le butin attend d'être récupéré. */
	back: boolean;
	cards: OwnedCard[];
}

export interface PastExpedition {
	id: number;
	name: string;
	score: number;
	claimedAt: string;
	lots: string[];
}

export interface ExpeditionsPage {
	enabled: boolean;
	simultaneous: number;
	offers: OfferView[];
	active: ExpeditionView[];
	past: PastExpedition[];
	/** Exemplaires du joueur partis en expédition (ils ne peuvent pas repartir). */
	away: number[];
	/** Lots possibles de la table générale, pour que le joueur sache ce qu'il peut gagner. */
	lots: { name: string; chance: number }[];
	/** Noms des cartes et des séries citées par les missions. */
	names: { templates: Record<number, string>; sets: Record<number, string> };
}

/** Mission envoyée au navigateur : le contenu des lots reste au serveur. */
const forPlayer = (m: Mission): Mission => ({ ...m, lots: null });

/**
 * Remplace les missions périmées (et celles de l'ancien format, aux lieux tirés au hasard) et
 * complète jusqu'au nombre réglé par le MJ, avec des missions tirées parmi celles qu'il a publiées.
 */
async function refreshOffers(playerId: number) {
	const config = await getConfig();
	const now = new Date();
	await prisma.expeditionOffer.deleteMany({ where: { playerId, expiresAt: { lte: now } } });
	const current = (await prisma.expeditionOffer.findMany({ where: { playerId }, select: { id: true, mission: true } })).map((o) => ({
		id: o.id,
		missionId: readMission(o.mission)?.missionId ?? null
	}));
	const outdated = current.filter((o) => o.missionId === null).map((o) => o.id);
	if (outdated.length) await prisma.expeditionOffer.deleteMany({ where: { id: { in: outdated } } });
	const kept = current.filter((o) => o.missionId !== null);
	const missing = config.offers - kept.length;
	if (missing <= 0) return;
	const missions = await publishedMissions();
	if (!missions.length) return;
	const already = new Set(kept.map((o) => missions.findIndex((m) => m.id === o.missionId)).filter((i) => i >= 0));
	const picked = pickMissions(Math.random, missions.map((m) => m.weight), missing, already);
	if (!picked.length) return;
	const cat = await catalog();
	const expiresAt = new Date(now.getTime() + config.refreshHours * 3_600_000);
	await prisma.expeditionOffer.createMany({
		data: picked.map((i) => ({
			playerId,
			mission: buildMission(Math.random, missions[i], cat) as unknown as Prisma.InputJsonValue,
			expiresAt
		}))
	});
}

/** Noms des cartes et des séries citées par des missions (prérequis et emplacements réservés). */
async function missionNames(missions: Mission[]): Promise<ExpeditionsPage['names']> {
	const templateIds = new Set<number>();
	const setIds = new Set<number>();
	for (const m of missions) {
		for (const c of [...m.objectives.map((o) => o.criteria), ...m.groups.map((g) => g.criteria)]) {
			if (c?.templateId) templateIds.add(c.templateId);
			if (c?.setId) setIds.add(c.setId);
		}
	}
	const [templates, sets] = await Promise.all([
		templateIds.size ? prisma.cardTemplate.findMany({ where: { id: { in: [...templateIds] } }, select: { id: true, name: true } }) : [],
		setIds.size ? prisma.cardSet.findMany({ where: { id: { in: [...setIds] } }, select: { id: true, name: true } }) : []
	]);
	return { templates: Object.fromEntries(templates.map((t) => [t.id, t.name])), sets: Object.fromEntries(sets.map((s) => [s.id, s.name])) };
}

async function cardViews(ids: number[]): Promise<Map<number, OwnedCard>> {
	if (!ids.length) return new Map();
	const [rows, totals] = await Promise.all([prisma.card.findMany({ where: { id: { in: ids } }, include: COPY_INCLUDE }), setTotals()]);
	return new Map(rows.map((r) => [r.id, ownedForReader(ownedView(r, totals), READ_ALL)]));
}

export async function expeditionsFor(viewer: Viewer): Promise<ExpeditionsPage> {
	const config = await getConfig();
	const enabled = config.enabled || viewer.isAdmin;
	if (enabled) await refreshOffers(viewer.id);
	const [offers, active, past, away] = await Promise.all([
		enabled ? prisma.expeditionOffer.findMany({ where: { playerId: viewer.id }, orderBy: { id: 'asc' } }) : [],
		prisma.expedition.findMany({ where: { playerId: viewer.id, claimedAt: null }, orderBy: { endsAt: 'asc' }, include: { cards: { select: { cardId: true } } } }),
		prisma.expedition.findMany({ where: { playerId: viewer.id, claimedAt: { not: null } }, orderBy: { claimedAt: 'desc' }, take: 10 }),
		prisma.expeditionCard.findMany({ where: { card: { ownerId: viewer.id } }, select: { cardId: true } })
	]);
	const views = await cardViews(active.flatMap((e) => e.cards.map((c) => c.cardId)));
	const now = Date.now();
	const offerViews: OfferView[] = offers.flatMap((o) => {
		const mission = readMission(o.mission);
		return mission ? [{ id: o.id, mission: forPlayer(mission), lots: mission.lots ? lotChances(mission.lots) : null, expiresAt: o.expiresAt.toISOString() }] : [];
	});
	return {
		enabled,
		simultaneous: config.simultaneous,
		offers: offerViews,
		active: active.flatMap((e) => {
			const mission = readMission(e.mission);
			if (!mission) return [];
			return [
				{
					id: e.id,
					mission: forPlayer(mission),
					score: e.score,
					startedAt: e.startedAt.toISOString(),
					endsAt: e.endsAt.toISOString(),
					back: e.endsAt.getTime() <= now,
					cards: e.cards.flatMap((c) => (views.has(c.cardId) ? [views.get(c.cardId) as OwnedCard] : []))
				}
			];
		}),
		past: past.map((e) => {
			const result = (e.result ?? {}) as { lots?: unknown };
			return {
				id: e.id,
				name: readMission(e.mission)?.name ?? 'Expédition',
				score: e.score,
				claimedAt: (e.claimedAt as Date).toISOString(),
				lots: Array.isArray(result.lots) ? result.lots.filter((l): l is string => typeof l === 'string') : []
			};
		}),
		away: away.map((a) => a.cardId),
		lots: lotChances(config.lots),
		names: await missionNames(offerViews.map((o) => o.mission))
	};
}

export interface ExpeditionSummary {
	enabled: boolean;
	/** Missions qui attendent le joueur (sans en tirer de nouvelles). */
	offers: number;
	running: number;
	back: number;
	/** Prochain retour d'une équipe encore en route. */
	nextReturn: string | null;
	simultaneous: number;
}

/** Résumé pour la page des quêtes : de quoi rendre la porte des expéditions vivante. */
export async function expeditionSummary(viewer: Viewer): Promise<ExpeditionSummary> {
	const config = await getConfig();
	const now = new Date();
	const [offers, running, published] = await Promise.all([
		prisma.expeditionOffer.count({ where: { playerId: viewer.id, expiresAt: { gt: now } } }),
		prisma.expedition.findMany({ where: { playerId: viewer.id, claimedAt: null }, select: { endsAt: true }, orderBy: { endsAt: 'asc' } }),
		prisma.expeditionMission.count({ where: { status: 'publiee' } })
	]);
	const back = running.filter((e) => e.endsAt <= now).length;
	const next = running.find((e) => e.endsAt > now);
	return {
		enabled: config.enabled || viewer.isAdmin,
		// Pas encore de mission tirée : la page des expéditions en proposera dès la visite, s'il y en a de publiées.
		offers: offers || (published && (config.enabled || viewer.isAdmin) ? config.offers : 0),
		running: running.length - back,
		back,
		nextReturn: next?.endsAt.toISOString() ?? null,
		simultaneous: config.simultaneous
	};
}

/** Expéditions rentrées dont le butin attend (repère de l'onglet Quêtes). */
export async function expeditionsBack(viewer: Viewer): Promise<number> {
	return prisma.expedition.count({ where: { playerId: viewer.id, claimedAt: null, endsAt: { lte: new Date() } } });
}

/** Envoie une équipe sur une mission proposée. */
export async function startExpedition(viewer: Viewer, offerId: number, rawCards: unknown): Promise<{ id: number; endsAt: string }> {
	const config = await getConfig();
	if (!config.enabled && !viewer.isAdmin) throw new CardError('Les expéditions ne sont pas ouvertes.', 409);
	const offer = await prisma.expeditionOffer.findUnique({ where: { id: offerId } });
	if (!offer || offer.playerId !== viewer.id) throw new CardError('Cette mission n’est plus proposée : recharge la page.', 404);
	if (offer.expiresAt <= new Date()) throw new CardError('Cette mission a expiré : recharge la page.', 409);
	const mission = readMission(offer.mission);
	if (!mission) throw new CardError('Mission illisible : préviens le MJ.', 409);

	if (!Array.isArray(rawCards)) throw new CardError('Choisis ton équipe.');
	const ids = [...new Set(rawCards)];
	if (ids.length !== rawCards.length || !ids.every((id) => typeof id === 'number' && Number.isInteger(id))) throw new CardError('Une carte est choisie deux fois.');
	if (ids.length !== mission.slots) throw new CardError(`Il faut exactement ${mission.slots} cartes.`);
	const mine = await copyFactsOf(viewer.id);
	const found = (ids as number[]).map((id) => mine.get(id));
	if (found.some((c) => !c)) throw new CardError('Une des cartes ne t’appartient plus ou est déjà en expédition : recharge la page.', 409);
	const team = found as NonNullable<(typeof found)[number]>[];
	if (!assignSlots(mission.groups, team)) throw new CardError('Une carte n’a pas sa place : les emplacements réservés demandent des cartes précises.');
	const score = scoreTeam(mission, team);

	return prisma.$transaction(async (tx) => {
		const running = await tx.expedition.count({ where: { playerId: viewer.id, claimedAt: null } });
		if (running >= config.simultaneous) {
			throw new CardError(config.simultaneous === 1 ? 'Tu as déjà une expédition en cours.' : `Tu as déjà ${config.simultaneous} expéditions en cours.`, 409);
		}
		const taken = await tx.expeditionOffer.deleteMany({ where: { id: offerId, playerId: viewer.id } });
		if (taken.count !== 1) throw new CardError('Cette mission n’est plus proposée : recharge la page.', 409);
		const owned = await tx.card.count({ where: { id: { in: ids as number[] }, ownerId: viewer.id, away: { is: null } } });
		if (owned !== ids.length) throw new CardError('Une des cartes a changé de mains ou est déjà partie : recharge la page.', 409);
		const endsAt = new Date(Date.now() + minutesFor(mission, score.ratio) * 60_000);
		const expedition = await tx.expedition.create({
			data: { playerId: viewer.id, mission: mission as unknown as Prisma.InputJsonValue, score: score.ratio, endsAt }
		});
		try {
			await tx.expeditionCard.createMany({ data: (ids as number[]).map((cardId) => ({ cardId, expeditionId: expedition.id })) });
		} catch (e) {
			if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new CardError('Une de ces cartes est déjà en expédition.', 409);
			throw e;
		}
		return { id: expedition.id, endsAt: endsAt.toISOString() };
	}, TX);
}

export interface ClaimResult {
	name: string;
	lots: string[];
	reward: ShopReward | null;
	cards: OwnedCard[];
}

/** Récupère une expédition rentrée : tirage des lots, butin donné, cartes rendues. */
export async function claimExpedition(viewer: Viewer, expeditionId: number): Promise<ClaimResult> {
	const config = await getConfig();
	const rules = await getRules();
	const outcome = await withRetry(() =>
		prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM expeditions WHERE id = ${expeditionId} FOR UPDATE`;
			const e = await tx.expedition.findUnique({ where: { id: expeditionId } });
			if (!e || e.playerId !== viewer.id) throw new CardError('Expédition introuvable.', 404);
			if (e.claimedAt) throw new CardError('Ce butin a déjà été récupéré.', 409);
			if (e.endsAt > new Date()) throw new CardError('L’équipe n’est pas encore rentrée.', 409);
			const mission = readMission(e.mission);
			// Butin propre à la mission (copie figée au départ), sinon la table générale du moment.
			const table = mission?.lots ?? config.lots;
			const picked = drawLots(Math.random, table, mission ? drawsFor(mission, e.score) : 1);
			const lots = picked.map((i) => table[i]);
			const reward = mergeRewards(lots.map((l) => l.reward));
			let received: number[] = [];
			if (!isEmptyReward(reward)) {
				await tx.cardWallet.upsert({ where: { playerId: viewer.id }, create: { playerId: viewer.id, stock: rules.starter, since: new Date() }, update: {} });
				received = await grantReward(tx, viewer.id, reward, rules, 'expedition');
			}
			await tx.expeditionCard.deleteMany({ where: { expeditionId } });
			const names = lots.map((l) => l.name);
			await tx.expedition.update({
				where: { id: expeditionId },
				data: { claimedAt: new Date(), result: { lots: names, reward, received } as unknown as Prisma.InputJsonValue }
			});
			return { name: mission?.name ?? 'Expédition', lots: names, reward: isEmptyReward(reward) ? null : reward, received };
		}, TX)
	);
	const views = await cardViews(outcome.received);
	return { name: outcome.name, lots: outcome.lots, reward: outcome.reward, cards: outcome.received.flatMap((id) => (views.has(id) ? [views.get(id) as OwnedCard] : [])) };
}
