// Quêtes, côté joueurs : liste des aventures, journal, et les gestes qui font avancer (commencer,
// passer une étape, ouvrir le chapitre suivant, contribuer à un verrou collectif).
//
// Chaque geste se fait en une transaction, la ligne d'avancée du joueur (ou le chapitre, pour un
// verrou) verrouillée jusqu'au bout : deux clics rapprochés ne passent pas deux fois la même étape,
// une récompense n'est donnée qu'une fois, un verrou ne se lève qu'une fois. Les cartes ne font que
// se montrer : elles restent à leur propriétaire, et chaque exemplaire ne sert qu'une fois par
// étape et par verrou (contrainte d'unicité de `quest_shown`).

import { Prisma } from '@prisma/client';
import { checkPicks, matchesCriteria, type CopyFacts } from '$lib/cards/criteria';
import { isEmptyReward, type ShopReward } from '$lib/cards/shop';
import { isCardType, readFace, type OwnedCard } from '$lib/cards/types';
import { parseDragons } from '$lib/game/labels';
import { answerMatches, riddleWait } from '$lib/quests/types';
import { prisma } from '../prisma';
import { withRetry } from '../cards/boosters';
import { READ_ALL, ownedForReader, type Viewer } from '../cards/secrets';
import { CardError, getRules, type CardRules } from '../cards/settings';
import { grantReward } from '../cards/shop';
import { refuseAway } from '../cards/away';
import { COPY_INCLUDE, collectorName, ownedView, setTotals } from '../cards/views';
import {
	buildJournal,
	chapterStates,
	lockComplete,
	questCard,
	readChapter,
	readProgress,
	readQuest,
	readStep,
	type ChapterData,
	type Contributor,
	type JournalView,
	type LockStats,
	type PathEntry,
	type QuestCard,
	type QuestData
} from './journal';

type Tx = Prisma.TransactionClient;
const TX = { timeout: 20_000 } as const;

// ─── Lectures ────────────────────────────────────────────────────────────

/** Exemplaires d'un joueur, avec tout ce que demandent les critères des quêtes. */
export async function copyFactsOf(playerId: number, db: Tx | typeof prisma = prisma): Promise<Map<number, CopyFacts>> {
	const rows = await db.card.findMany({
		where: { ownerId: playerId, away: { is: null } },
		select: { id: true, templateId: true, wear: true, serial: true, pinned: true, template: { select: { setId: true, rarity: true, type: true, face: true } } }
	});
	return new Map(
		rows.map((c) => {
			const type = isCardType(c.template.type) ? c.template.type : 'objet';
			const face = readFace(c.template.face, type, c.template.rarity);
			return [
				c.id,
				{ id: c.id, templateId: c.templateId, setId: c.template.setId, rarity: c.template.rarity, wear: c.wear, serial: c.serial, pinned: c.pinned, type, lineages: parseDragons(face.dragons), facts: face.facts }
			];
		})
	);
}

/** Chiffres des verrous de ces chapitres. */
async function lockStats(chapters: ChapterData[], viewerId: number | null): Promise<Map<number, LockStats>> {
	const ids = chapters.filter((c) => c.lock).map((c) => c.id);
	const stats = new Map<number, LockStats>();
	if (!ids.length) return stats;
	const [lines, byPlayer, finishes, mine] = await Promise.all([
		prisma.questShown.groupBy({ by: ['chapterId', 'line'], where: { chapterId: { in: ids } }, _count: { _all: true } }),
		prisma.questShown.groupBy({ by: ['chapterId', 'playerId'], where: { chapterId: { in: ids }, playerId: { not: null } }, _count: { _all: true } }),
		prisma.questFinish.findMany({ where: { chapterId: { in: ids } }, select: { chapterId: true, playerId: true } }),
		viewerId ? prisma.questShown.findMany({ where: { chapterId: { in: ids }, playerId: viewerId }, select: { chapterId: true, cardId: true } }) : []
	]);
	const playerIds = new Set<number>();
	byPlayer.forEach((r) => r.playerId && playerIds.add(r.playerId));
	finishes.forEach((f) => playerIds.add(f.playerId));
	const players = playerIds.size
		? await prisma.player.findMany({ where: { id: { in: [...playerIds] } }, select: { id: true, character: { select: { name: true } } } })
		: [];
	const nameOf = new Map(players.map((p) => [p.id, collectorName(p)]));

	for (const ch of chapters) {
		if (!ch.lock) continue;
		const done: number[] = [];
		for (const r of lines) if (r.chapterId === ch.id) done[r.line] = r._count._all;
		let contributors: Contributor[];
		if (ch.lock.kind === 'cartes') {
			contributors = byPlayer
				.filter((r) => r.chapterId === ch.id && r.playerId)
				.map((r) => ({ playerId: r.playerId as number, name: nameOf.get(r.playerId as number) ?? 'Joueur', count: r._count._all }));
		} else {
			contributors = finishes.filter((f) => f.chapterId === ch.id).map((f) => ({ playerId: f.playerId, name: nameOf.get(f.playerId) ?? 'Joueur', count: 1 }));
		}
		contributors.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'));
		stats.set(ch.id, {
			done: Array.from({ length: ch.lock.kind === 'cartes' ? ch.lock.lines.length : 0 }, (_, i) => done[i] ?? 0),
			finishers: finishes.filter((f) => f.chapterId === ch.id).length,
			contributors,
			mineShown: mine.filter((m) => m.chapterId === ch.id).map((m) => m.cardId)
		});
	}
	return stats;
}


const CHAPTER_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

/** Aventures que voit ce joueur : publiées (et les brouillons pour le MJ), dans l'ordre du MJ. */
export async function questsFor(viewer: Viewer, options: { locks?: boolean } = {}): Promise<QuestCard[]> {
	const quests = await prisma.quest.findMany({
		where: { status: { in: viewer.isAdmin ? ['publiee', 'brouillon'] : ['publiee'] } },
		orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
		include: { chapters: { orderBy: CHAPTER_ORDER } }
	});
	if (!quests.length) return [];
	const [progress, stats] = await Promise.all([
		prisma.questProgress.findMany({ where: { playerId: viewer.id, questId: { in: quests.map((q) => q.id) } } }),
		options.locks === false ? new Map<number, LockStats>() : lockStats(quests.flatMap((q) => q.chapters.map(readChapter)), null)
	]);
	const progressOf = new Map(progress.map((p) => [p.questId, readProgress(p)]));
	const now = new Date();
	return quests.map((q) => questCard(readQuest(q), q.chapters.map(readChapter), progressOf.get(q.id) ?? null, stats, now));
}

/** Nombre d'aventures où une étape attend ce joueur (repère de l'onglet Quêtes). */
export async function questsWaiting(viewer: Viewer): Promise<number> {
	const cards = await questsFor(viewer, { locks: false });
	return cards.filter((c) => c.status === 'publiee' && (c.state === 'en-cours' || c.state === 'pret' || c.state === 'nouvelle')).length;
}

/** Aventure par son adresse, si ce joueur peut la voir. */
async function questFor(viewer: Viewer, slug: string) {
	const quest = await prisma.quest.findUnique({ where: { slug }, include: { chapters: { orderBy: CHAPTER_ORDER } } });
	if (!quest) throw new CardError('Aventure introuvable.', 404);
	if (quest.status === 'brouillon' && !viewer.isAdmin) throw new CardError('Aventure introuvable.', 404);
	if (quest.status === 'archivee' && !viewer.isAdmin) {
		const started = await prisma.questProgress.count({ where: { questId: quest.id, playerId: viewer.id } });
		if (!started) throw new CardError('Aventure introuvable.', 404);
	}
	return { quest: readQuest(quest), chapters: quest.chapters.map(readChapter) };
}

/** Journal d'une aventure pour ce joueur. */
export async function journalFor(viewer: Viewer, slug: string): Promise<JournalView> {
	const { quest, chapters } = await questFor(viewer, slug);
	const row = await prisma.questProgress.findUnique({ where: { questId_playerId: { questId: quest.id, playerId: viewer.id } } });
	const progress = row ? readProgress(row) : null;
	const stepIds = new Set<number>(progress?.path.map((e) => e.s) ?? []);
	if (progress?.stepId) stepIds.add(progress.stepId);
	const [steps, stats, excluded] = await Promise.all([
		stepIds.size ? prisma.questStep.findMany({ where: { id: { in: [...stepIds] }, chapter: { questId: quest.id } } }) : [],
		lockStats(chapters, viewer.id),
		progress?.stepId
			? prisma.questShown.findMany({ where: { stepId: progress.stepId, card: { ownerId: viewer.id } }, select: { cardId: true } })
			: []
	]);
	return buildJournal({
		quest,
		chapters,
		steps: new Map(steps.map((s) => [s.id, readStep(s)])),
		progress,
		locks: stats,
		excluded: excluded.map((e) => e.cardId),
		viewerId: viewer.id,
		now: new Date()
	});
}

/** Noms des cartes et des séries citées par le journal (demandes, verrous, récompenses). */
export async function journalNames(journal: JournalView): Promise<{ templates: Record<number, string>; sets: Record<number, string> }> {
	const templateIds = new Set<number>();
	const setIds = new Set<number>();
	const lines = [...(journal.current?.gate.kind === 'cartes' ? journal.current.gate.lines : []), ...journal.locks.flatMap((l) => l.lines)];
	for (const l of lines) {
		if (l.templateId) templateIds.add(l.templateId);
		if (l.setId) setIds.add(l.setId);
	}
	for (const r of [journal.current?.reward, ...journal.locks.map((l) => l.reward)]) {
		if (!r) continue;
		for (const c of r.cards) {
			if (c.templateId) templateIds.add(c.templateId);
			if (c.setId) setIds.add(c.setId);
		}
		for (const h of r.held) setIds.add(h.setId);
	}
	const [templates, sets] = await Promise.all([
		templateIds.size ? prisma.cardTemplate.findMany({ where: { id: { in: [...templateIds] } }, select: { id: true, name: true } }) : [],
		setIds.size ? prisma.cardSet.findMany({ where: { id: { in: [...setIds] } }, select: { id: true, name: true } }) : []
	]);
	return { templates: Object.fromEntries(templates.map((t) => [t.id, t.name])), sets: Object.fromEntries(sets.map((s) => [s.id, s.name])) };
}

// ─── Gestes ──────────────────────────────────────────────────────────────

export interface QuestResult {
	/** Mauvaise réponse à une énigme : rien n'avance. */
	wrong?: { waitUntil: string | null };
	/** Ce qu'a rapporté le geste (récompense d'étape ou de verrou levé). */
	reward?: { points: number; boosters: number; held: { setId: number; count: number }[]; cards: OwnedCard[] };
	/** Un verrou collectif vient d'être levé. */
	lifted?: boolean;
	/** Le joueur vient de finir l'aventure. */
	finished?: boolean;
}

/** Réserve du joueur, créée au besoin, dans la transaction (récompenses données à plusieurs joueurs). */
async function walletIn(tx: Tx, playerId: number, rules: CardRules) {
	await tx.cardWallet.upsert({ where: { playerId }, create: { playerId, stock: rules.starter, since: new Date() }, update: {} });
}

async function rewardIn(tx: Tx, playerId: number, reward: ShopReward | null, rules: CardRules): Promise<number[] | null> {
	if (!reward || isEmptyReward(reward)) return null;
	await walletIn(tx, playerId, rules);
	return grantReward(tx, playerId, reward, rules, 'quete');
}

/** Exemplaires reçus, tels que leur nouveau propriétaire les voit. */
async function receivedViews(ids: number[]): Promise<OwnedCard[]> {
	if (!ids.length) return [];
	const [rows, totals] = await Promise.all([prisma.card.findMany({ where: { id: { in: ids } }, include: COPY_INCLUDE }), setTotals()]);
	return rows.sort((a, b) => b.template.rarity - a.template.rarity).map((row) => ownedForReader(ownedView(row, totals), READ_ALL));
}

function rewardSummary(reward: ShopReward | null, cards: OwnedCard[]): QuestResult['reward'] {
	if (!reward || isEmptyReward(reward)) return undefined;
	return { points: reward.points, boosters: reward.boosters, held: reward.held, cards };
}

async function lockProgressRow(tx: Tx, questId: number, playerId: number) {
	await tx.$queryRaw`SELECT quest_id FROM quest_progress WHERE quest_id = ${questId} AND player_id = ${playerId} FOR UPDATE`;
	return tx.questProgress.findUnique({ where: { questId_playerId: { questId, playerId } } });
}

async function saveProgress(tx: Tx, questId: number, playerId: number, data: { chapterId?: number | null; stepId: number | null; path: PathEntry[]; rewarded: number[]; misses: string[]; finishedAt?: Date | null }) {
	await tx.questProgress.update({
		where: { questId_playerId: { questId, playerId } },
		data: {
			...(data.chapterId !== undefined ? { chapterId: data.chapterId } : {}),
			stepId: data.stepId,
			path: data.path as unknown as Prisma.InputJsonValue,
			rewarded: data.rewarded,
			misses: data.misses,
			...(data.finishedAt !== undefined ? { finishedAt: data.finishedAt } : {})
		}
	});
}

/**
 * Lève un verrou rempli : date de levée, puis récompense de chaque contributeur (exemplaires
 * montrés pour un verrou « cartes », parcours fini pour un verrou « joueurs »).
 */
async function liftLock(tx: Tx, ch: ChapterData, rules: CardRules, viewerId: number): Promise<number[]> {
	await tx.questChapter.update({ where: { id: ch.id }, data: { lockFilledAt: new Date() } });
	if (!ch.lock || isEmptyReward(ch.lock.reward)) return [];
	const ids =
		ch.lock.kind === 'cartes'
			? (await tx.questShown.findMany({ where: { chapterId: ch.id, playerId: { not: null } }, select: { playerId: true }, distinct: ['playerId'] })).map((r) => r.playerId as number)
			: (await tx.questFinish.findMany({ where: { chapterId: ch.id }, select: { playerId: true } })).map((r) => r.playerId);
	let mine: number[] = [];
	for (const playerId of ids) {
		const got = (await rewardIn(tx, playerId, ch.lock.reward, rules)) ?? [];
		if (playerId === viewerId) mine = got;
	}
	return mine;
}

/** Note les exemplaires montrés ; la base refuse qu'un exemplaire serve deux fois au même endroit. */
async function showCards(tx: Tx, rows: Prisma.QuestShownCreateManyInput[]) {
	try {
		await tx.questShown.createMany({ data: rows });
	} catch (e) {
		if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
			throw new CardError('Une de ces cartes a déjà servi ici : choisis-en une autre.', 409);
		}
		throw e;
	}
}

/** Commencer une aventure : le premier chapitre doit être ouvert. */
export async function startQuest(viewer: Viewer, slug: string): Promise<QuestResult> {
	const { quest, chapters } = await questFor(viewer, slug);
	if (quest.status === 'archivee') throw new CardError('Cette aventure est terminée.', 409);
	const first = chapters[0];
	if (!first || !first.startStepId) throw new CardError('Cette aventure n’est pas encore prête.', 409);
	if (!chapterStates(chapters, new Date()).get(first.id)?.open) throw new CardError('Le premier chapitre n’est pas encore ouvert.', 409);
	try {
		await prisma.questProgress.create({
			data: { questId: quest.id, playerId: viewer.id, chapterId: first.id, stepId: first.startStepId, path: [{ s: first.startStepId }], rewarded: [], misses: [] }
		});
	} catch (e) {
		// Déjà commencée (double clic) : rien à faire.
		if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
	}
	return {};
}

/** Ouvrir le chapitre suivant, une fois le parcours du précédent fini. */
export async function nextChapter(viewer: Viewer, slug: string): Promise<QuestResult> {
	const { quest, chapters } = await questFor(viewer, slug);
	await prisma.$transaction(async (tx) => {
		const row = await lockProgressRow(tx, quest.id, viewer.id);
		if (!row) throw new CardError('Commence d’abord l’aventure.', 409);
		const p = readProgress(row);
		if (p.stepId !== null || p.finishedAt) throw new CardError('La page n’est plus à jour : recharge-la.', 409);
		const index = chapters.findIndex((c) => c.id === p.chapterId);
		const target = chapters[index + 1];
		if (!target) throw new CardError('Il n’y a pas de chapitre suivant.', 409);
		const state = chapterStates(chapters, new Date()).get(target.id);
		if (!state?.open || !target.startStepId) throw new CardError('Le chapitre suivant n’est pas encore ouvert.', 409);
		await saveProgress(tx, quest.id, viewer.id, { chapterId: target.id, stepId: target.startStepId, path: [...p.path, { s: target.startStepId }], rewarded: p.rewarded, misses: [] });
	}, TX);
	return {};
}

export interface AdvanceInput {
	stepId: number;
	option?: unknown;
	answer?: unknown;
	picks?: unknown;
}

/** Passer l'étape en cours : continuer, choisir, répondre à l'énigme, montrer des cartes, finir. */
export async function advance(viewer: Viewer, slug: string, input: AdvanceInput): Promise<QuestResult> {
	const { quest, chapters } = await questFor(viewer, slug);
	if (quest.status === 'archivee') throw new CardError('Cette aventure est terminée.', 409);
	const rules = await getRules();
	const now = new Date();
	// Les cartes du joueur se lisent avant la transaction ; leur propriétaire est revérifié dedans.
	const mine = await copyFactsOf(viewer.id);

	const outcome = await withRetry(() =>
		prisma.$transaction(async (tx): Promise<QuestResult & { received: number[] }> => {
			const row = await lockProgressRow(tx, quest.id, viewer.id);
			if (!row) throw new CardError('Commence d’abord l’aventure.', 409);
			const p = readProgress(row);
			if (p.stepId === null || p.stepId !== input.stepId) throw new CardError('La page n’est plus à jour : recharge-la.', 409);
			const stepRow = await tx.questStep.findUnique({ where: { id: p.stepId } });
			if (!stepRow || stepRow.chapterId !== p.chapterId) throw new CardError('Cette étape n’existe plus : préviens le MJ.', 409);
			const step = readStep(stepRow);
			const gate = step.gate;
			const path = p.path.map((e) => ({ ...e }));
			let next: number | null = null;

			switch (gate.kind) {
				case 'suite':
					next = gate.next;
					break;
				case 'choix': {
					const option = input.option;
					if (typeof option !== 'number' || !Number.isInteger(option) || option < 0 || option >= gate.options.length) {
						throw new CardError('Choix inconnu.');
					}
					next = gate.options[option].next;
					const last = path[path.length - 1];
					if (last && last.s === step.id) last.c = option;
					break;
				}
				case 'enigme': {
					const recent = p.misses.map((m) => new Date(m)).filter((d) => now.getTime() - d.getTime() < 3_600_000);
					const wait = riddleWait(recent, now);
					if (wait) throw new CardError(`Attends encore ${Math.ceil((wait.getTime() - now.getTime()) / 1000)} s avant de répondre.`, 429);
					const answer = typeof input.answer === 'string' ? input.answer.slice(0, 300) : '';
					if (!answerMatches(gate, answer)) {
						const misses = [...recent, now].map((d) => d.toISOString());
						await saveProgress(tx, quest.id, viewer.id, { stepId: p.stepId, path: p.path, rewarded: p.rewarded, misses });
						const after = riddleWait([...recent, now], now);
						return { wrong: { waitUntil: after?.toISOString() ?? null }, received: [] };
					}
					next = gate.next;
					break;
				}
				case 'cartes': {
					await refuseAway(input.picks);
					const picks = checkPicks(gate.lines, input.picks, mine, 'montrer');
					if (!picks.ok) throw new CardError(picks.error);
					const ids = picks.value.flat();
					const owned = await tx.card.count({ where: { id: { in: ids }, ownerId: viewer.id } });
					if (owned !== ids.length) throw new CardError('Une des cartes choisies a changé de mains : recharge la page.', 409);
					const used = await tx.questShown.count({ where: { stepId: step.id, cardId: { in: ids } } });
					if (used) throw new CardError('Une de ces cartes a déjà servi pour cette étape : choisis-en une autre.', 409);
					await showCards(tx, picks.value.flatMap((list, line) => list.map((cardId) => ({ cardId, playerId: viewer.id, stepId: step.id, line }))));
					await tx.cardEvent.createMany({ data: ids.map((cardId) => ({ cardId, kind: 'quete', fromId: viewer.id })) });
					next = gate.next;
					break;
				}
				case 'fin':
					break;
			}

			if (gate.kind !== 'fin') {
				if (next === null) throw new CardError('La suite de cette étape n’est pas encore écrite : préviens le MJ.', 409);
				const target = await tx.questStep.findFirst({ where: { id: next, chapterId: step.chapterId }, select: { id: true } });
				if (!target) throw new CardError('La suite de cette étape n’existe plus : préviens le MJ.', 409);
			}

			// Récompense de l'étape, une seule fois par joueur.
			const rewarded = [...p.rewarded];
			let received: number[] = [];
			let stepReward: ShopReward | null = null;
			if (step.reward && !rewarded.includes(step.id)) {
				received = (await rewardIn(tx, viewer.id, step.reward, rules)) ?? [];
				stepReward = step.reward;
				rewarded.push(step.id);
			}

			if (gate.kind !== 'fin') {
				await saveProgress(tx, quest.id, viewer.id, { stepId: next, path: [...path, { s: next as number }], rewarded, misses: [] });
				return { reward: rewardSummary(stepReward, []), received };
			}

			// Fin du parcours du chapitre.
			await tx.questFinish.upsert({
				where: { chapterId_playerId: { chapterId: step.chapterId, playerId: viewer.id } },
				create: { chapterId: step.chapterId, playerId: viewer.id },
				update: {}
			});
			const index = chapters.findIndex((c) => c.id === step.chapterId);
			const last = index === chapters.length - 1;
			await saveProgress(tx, quest.id, viewer.id, { stepId: null, path, rewarded, misses: [], finishedAt: last ? now : null });

			let lifted = false;
			const ch = chapters[index];
			if (ch?.lock?.kind === 'joueurs') {
				await tx.$queryRaw`SELECT id FROM quest_chapters WHERE id = ${ch.id} FOR UPDATE`;
				const fresh = await tx.questChapter.findUnique({ where: { id: ch.id }, select: { lockFilledAt: true } });
				const finishers = await tx.questFinish.count({ where: { chapterId: ch.id } });
				if (fresh && !fresh.lockFilledAt && lockComplete(ch.lock, [], finishers)) {
					received = [...received, ...(await liftLock(tx, ch, rules, viewer.id))];
					lifted = true;
				}
			}
			const lockReward = lifted && ch?.lock ? ch.lock.reward : null;
			return {
				reward: rewardSummary(mergeRewards(stepReward, lockReward), []),
				received,
				lifted,
				finished: last
			};
		}, TX)
	);

	const { received, ...result } = outcome;
	if (result.reward) result.reward.cards = await receivedViews(received);
	return result;
}

function mergeRewards(a: ShopReward | null, b: ShopReward | null): ShopReward | null {
	if (!a) return b;
	if (!b) return a;
	return { points: a.points + b.points, boosters: a.boosters + b.boosters, held: [...a.held, ...b.held], cards: [...a.cards, ...b.cards] };
}

/**
 * Contribuer au verrou « cartes » d'un chapitre ouvert : `rawPicks` donne, pour chaque ligne du
 * verrou, les exemplaires montrés (autant qu'on veut, dans la limite de ce qui manque).
 */
export async function contribute(viewer: Viewer, slug: string, chapterId: number, rawPicks: unknown): Promise<QuestResult> {
	const { quest, chapters } = await questFor(viewer, slug);
	if (quest.status === 'archivee') throw new CardError('Cette aventure est terminée.', 409);
	const ch = chapters.find((c) => c.id === chapterId);
	if (!ch || !ch.lock) throw new CardError('Ce verrou n’existe pas.', 404);
	const lock = ch.lock;
	if (lock.kind !== 'cartes') throw new CardError('Ce verrou se lève en finissant le chapitre, pas en montrant des cartes.', 409);
	if (!chapterStates(chapters, new Date()).get(ch.id)?.open) throw new CardError('Ce chapitre n’est pas encore ouvert.', 409);
	if (!(await prisma.questProgress.count({ where: { questId: quest.id, playerId: viewer.id } }))) {
		throw new CardError('Commence l’aventure pour participer.', 409);
	}

	// Une liste par ligne, éventuellement vide ; au moins une carte en tout.
	if (!Array.isArray(rawPicks) || rawPicks.length !== lock.lines.length || !rawPicks.every(Array.isArray)) {
		throw new CardError('Choisis les cartes à montrer.');
	}
	const lists = rawPicks as unknown[][];
	await refuseAway(lists);
	const total = lists.reduce((s, l) => s + l.length, 0);
	if (!total) throw new CardError('Choisis au moins une carte.');
	const mine = await copyFactsOf(viewer.id);
	const seen = new Set<number>();
	for (let i = 0; i < lists.length; i++) {
		for (const id of lists[i]) {
			if (typeof id !== 'number' || !Number.isInteger(id) || seen.has(id)) throw new CardError('Une carte est choisie deux fois.');
			const copy = mine.get(id);
			if (!copy) throw new CardError('Une des cartes choisies ne t’appartient plus : recharge la page.');
			if (!matchesCriteria(lock.lines[i], copy)) throw new CardError(`Une carte ne convient pas à la ligne ${i + 1}.`);
			seen.add(id);
		}
	}
	const rules = await getRules();
	const ids = [...seen];

	const outcome = await withRetry(() =>
		prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM quest_chapters WHERE id = ${ch.id} FOR UPDATE`;
			const fresh = await tx.questChapter.findUnique({ where: { id: ch.id }, select: { lockFilledAt: true } });
			if (!fresh || fresh.lockFilledAt) throw new CardError('Ce verrou vient d’être levé : merci quand même !', 409);
			const owned = await tx.card.count({ where: { id: { in: ids }, ownerId: viewer.id } });
			if (owned !== ids.length) throw new CardError('Une des cartes choisies a changé de mains : recharge la page.', 409);
			if (await tx.questShown.count({ where: { chapterId: ch.id, cardId: { in: ids } } })) {
				throw new CardError('Une de ces cartes a déjà été montrée pour ce verrou.', 409);
			}
			const counts = await tx.questShown.groupBy({ by: ['line'], where: { chapterId: ch.id }, _count: { _all: true } });
			const done = lock.lines.map((_, i) => counts.find((c) => c.line === i)?._count._all ?? 0);
			lists.forEach((list, i) => {
				const left = lock.lines[i].target - done[i];
				if (list.length > left) {
					throw new CardError(left > 0 ? `La ligne ${i + 1} n’attend plus que ${left} carte${left > 1 ? 's' : ''}.` : `La ligne ${i + 1} est déjà complète.`, 409);
				}
			});
			await showCards(tx, lists.flatMap((list, line) => (list as number[]).map((cardId) => ({ cardId, playerId: viewer.id, chapterId: ch.id, line }))));
			await tx.cardEvent.createMany({ data: ids.map((cardId) => ({ cardId, kind: 'quete', fromId: viewer.id })) });
			const after = done.map((d, i) => d + lists[i].length);
			if (!lockComplete(lock, after, 0)) return { lifted: false, received: [] as number[] };
			const received = await liftLock(tx, ch, rules, viewer.id);
			return { lifted: true, received };
		}, TX)
	);

	if (!outcome.lifted) return {};
	return { lifted: true, reward: rewardSummary(lock.reward, await receivedViews(outcome.received)) };
}

export type { QuestData };
