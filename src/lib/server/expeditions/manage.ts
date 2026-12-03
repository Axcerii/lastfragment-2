// Expéditions, côté MJ : tableau de bord (missions, réglages généraux, table de lots, expéditions en
// cours), éditeur d'une mission, renouvellement des missions proposées.

import { readMission } from '$lib/expeditions/rules';
import { prisma } from '../prisma';
import { CardError } from '../cards/settings';
import { collectorName } from '../cards/views';
import { pickLists } from '../quests/manage';
import { catalog, getConfig } from './config';
import { getMission, listMissions, offeredCount } from './missions';

export async function adminExpeditions() {
	const now = new Date();
	const [config, missions, running, claimed, offers, lists] = await Promise.all([
		getConfig(),
		listMissions(),
		prisma.expedition.findMany({
			where: { claimedAt: null },
			orderBy: { endsAt: 'asc' },
			take: 100,
			include: { player: { select: { id: true, character: { select: { name: true } } } }, _count: { select: { cards: true } } }
		}),
		prisma.expedition.count({ where: { claimedAt: { not: null } } }),
		prisma.expeditionOffer.count(),
		pickLists()
	]);
	return {
		config,
		missions,
		running: running.map((e) => ({
			id: e.id,
			player: collectorName(e.player),
			name: readMission(e.mission)?.name ?? 'Expédition',
			score: e.score,
			cards: e._count.cards,
			endsAt: e.endsAt.toISOString(),
			back: e.endsAt <= now
		})),
		claimed,
		offers,
		templates: lists.templates,
		sets: lists.sets
	};
}

/** Tout ce que l'éditeur d'une mission affiche : la mission, les listes à choisir, la table générale. */
export async function adminMission(id: number) {
	const [mission, config, cat, lists, offered, published, running] = await Promise.all([
		getMission(id),
		getConfig(),
		catalog(),
		pickLists(),
		offeredCount(id),
		prisma.expeditionMission.findMany({ where: { status: 'publiee' }, select: { id: true, weight: true } }),
		prisma.expedition.findMany({ where: { claimedAt: null }, select: { mission: true } })
	]);
	return {
		mission,
		generalLots: config.lots.map((l) => ({ name: l.name, weight: l.weight })),
		catalog: cat,
		templates: lists.templates,
		sets: lists.sets,
		facts: lists.facts,
		offered,
		/** Fréquences des autres missions publiées, pour dire au MJ ses chances d'être tirée. */
		otherWeights: published.filter((m) => m.id !== id).map((m) => m.weight),
		running: running.filter((e) => readMission(e.mission)?.missionId === id).length
	};
}

/** Supprime toutes les missions proposées : chaque joueur en reçoit de nouvelles à sa prochaine visite. */
export async function renewOffers(): Promise<number> {
	return (await prisma.expeditionOffer.deleteMany({})).count;
}

/** Fait rentrer une expédition tout de suite (essais, ou geste du MJ). */
export async function finishNow(expeditionId: number) {
	const done = await prisma.expedition.updateMany({ where: { id: expeditionId, claimedAt: null }, data: { endsAt: new Date() } });
	if (done.count !== 1) throw new CardError('Expédition introuvable ou déjà récupérée.', 404);
}
