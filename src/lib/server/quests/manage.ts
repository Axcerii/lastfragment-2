// Quêtes, côté MJ : créer, écrire, ordonner et vérifier les aventures. Tout ce qui arrive du
// navigateur est relu par lib/quests/types.ts ; les images sont réencodées (WebP) avant d'être
// gardées, et une aventure ne se publie que si chacun de ses chapitres a un parcours complet.

import { Prisma } from '@prisma/client';
import { factKey } from '$lib/cards/criteria';
import { isEmptyReward, type ShopReward } from '$lib/cards/shop';
import { isCardType, readFace } from '$lib/cards/types';
import { ROLE_ADMIN } from '$lib/game/labels';
import { plainText } from '$lib/quests/story';
import {
	checkChapter,
	cleanLine,
	cleanText,
	gateTargets,
	isQuestStatus,
	isSitePath,
	parseBlocks,
	parseGate,
	parseLock,
	parseStepReward,
	QUEST_LIMITS,
	slugify,
	type Block,
	type ChapterIssue,
	type Gate,
	type Lock,
	type QuestStatus
} from '$lib/quests/types';
import { prisma } from '../prisma';
import { renderStoryImage, thumbnail } from '../cards/images';
import { CardError } from '../cards/settings';
import { UploadError } from '../uploads';
import { chapterStates, lockComplete, readChapter, readQuest, readStep, type ChapterState } from './journal';

const CHAPTER_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];
const STEP_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

const json = (v: unknown) => v as Prisma.InputJsonValue;

function firstStep(chapterId: number) {
	return {
		chapterId,
		position: 1,
		title: 'Début',
		blocks: json([{ kind: 'texte', text: '' }]),
		gate: json({ kind: 'fin', label: 'Terminer le chapitre' })
	};
}

/** Cartes et séries à choisir dans les éditeurs de critères et de récompenses (quêtes et expéditions). */
export async function pickLists() {
	const [templates, sets, faces] = await Promise.all([
		prisma.cardTemplate.findMany({
			orderBy: [{ setId: 'asc' }, { number: 'asc' }, { name: 'asc' }],
			select: { id: true, name: true, number: true, rarity: true, status: true, setId: true }
		}),
		prisma.cardSet.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true, name: true, code: true, special: true } }),
		prisma.cardTemplate.findMany({ select: { type: true, rarity: true, face: true } })
	]);
	return { templates, sets, facts: factOptions(faces) };
}

/**
 * Lignes du verso déjà écrites sur les cartes (« Pays » → Augeaime, Saxifra…), proposées dans
 * l'éditeur de critères pour ne pas avoir à deviner l'orthographe exacte.
 */
function factOptions(rows: { type: string; rarity: number; face: unknown }[]): { label: string; values: string[] }[] {
	const byLabel = new Map<string, { label: string; values: Map<string, string> }>();
	for (const r of rows) {
		const face = readFace(r.face, isCardType(r.type) ? r.type : 'objet', r.rarity);
		for (const f of face.facts) {
			const label = f.label.trim().replace(/[\s:]+$/, '');
			const value = f.value.trim();
			if (!label || !value) continue;
			const key = factKey(label);
			const entry = byLabel.get(key) ?? { label, values: new Map<string, string>() };
			entry.values.set(factKey(value), value);
			byLabel.set(key, entry);
		}
	}
	return [...byLabel.values()]
		.map((e) => ({ label: e.label, values: [...e.values.values()].sort((a, b) => a.localeCompare(b, 'fr')) }))
		.sort((a, b) => a.label.localeCompare(b.label, 'fr'));
}

// ─── Liste ───────────────────────────────────────────────────────────────

export interface AdminQuestRow {
	id: number;
	slug: string;
	title: string;
	status: QuestStatus;
	cover: string | null;
	chapters: number;
	/** Chapitre ouvert le plus avancé (rang). */
	openChapters: number;
	players: number;
	finished: number;
	errors: number;
	locks: { title: string; percent: number; filled: boolean }[];
	updatedAt: string;
}

export async function adminQuests(): Promise<AdminQuestRow[]> {
	const quests = await prisma.quest.findMany({
		orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
		include: { chapters: { orderBy: CHAPTER_ORDER, include: { steps: { select: { id: true, title: true, gate: true } } } } }
	});
	if (!quests.length) return [];
	const chapterIds = quests.flatMap((q) => q.chapters.map((c) => c.id));
	const [progress, shown, finishes] = await Promise.all([
		prisma.questProgress.groupBy({ by: ['questId'], _count: { _all: true }, _max: { finishedAt: true } }),
		prisma.questShown.groupBy({ by: ['chapterId', 'line'], where: { chapterId: { in: chapterIds } }, _count: { _all: true } }),
		prisma.questFinish.groupBy({ by: ['chapterId'], where: { chapterId: { in: chapterIds } }, _count: { _all: true } })
	]);
	const finishedCounts = await prisma.questProgress.groupBy({ by: ['questId'], where: { finishedAt: { not: null } }, _count: { _all: true } });
	const now = new Date();
	return quests.map((q) => {
		const chapters = q.chapters.map(readChapter);
		const states = chapterStates(chapters, now);
		let errors = 0;
		for (const c of q.chapters) {
			const steps = c.steps.map((s) => ({ id: s.id, title: s.title, gate: readStep({ ...s, chapterId: c.id, position: 0, blocks: [], reward: null }).gate }));
			errors += checkChapter(steps, c.startStepId).filter((i) => i.level === 'erreur').length;
		}
		const locks = chapters
			.filter((c) => c.lock && states.get(c.id)?.open)
			.map((c) => {
				const lock = c.lock as Lock;
				const done = lock.kind === 'cartes' ? lock.lines.map((_, i) => shown.find((s) => s.chapterId === c.id && s.line === i)?._count._all ?? 0) : [];
				const fin = finishes.find((f) => f.chapterId === c.id)?._count._all ?? 0;
				const need = lock.kind === 'cartes' ? lock.lines.reduce((s, l) => s + l.target, 0) : lock.count;
				const have = lock.kind === 'cartes' ? lock.lines.reduce((s, l, i) => s + Math.min(done[i], l.target), 0) : Math.min(fin, lock.count);
				return { title: lock.title, percent: need ? Math.floor((100 * have) / need) : 0, filled: !!c.lockFilledAt };
			});
		return {
			id: q.id,
			slug: q.slug,
			title: q.title,
			status: readQuest(q).status,
			cover: q.cover,
			chapters: chapters.length,
			openChapters: chapters.filter((c) => states.get(c.id)?.open).length,
			players: progress.find((p) => p.questId === q.id)?._count._all ?? 0,
			finished: finishedCounts.find((p) => p.questId === q.id)?._count._all ?? 0,
			errors,
			locks,
			updatedAt: q.updatedAt.toISOString()
		};
	});
}

async function uniqueSlug(base: string, exceptId: number | null): Promise<string> {
	let slug = base;
	for (let n = 2; ; n++) {
		// « expeditions » est l'adresse de la page des expéditions (/cartes/quetes/expeditions).
		const taken = slug === 'expeditions' ? { id: -1 } : await prisma.quest.findUnique({ where: { slug }, select: { id: true } });
		if (!taken || taken.id === exceptId) return slug;
		slug = `${base.slice(0, QUEST_LIMITS.slug - 4)}-${n}`;
	}
}

/** Nouvelle aventure, en brouillon, avec un premier chapitre et une première étape. */
export async function createQuest(rawTitle: unknown): Promise<number> {
	const title = cleanLine(rawTitle, QUEST_LIMITS.title);
	if (!title) throw new CardError('Donne un titre à l’aventure.');
	const slug = await uniqueSlug(slugify(title), null);
	return prisma.$transaction(async (tx) => {
		const quest = await tx.quest.create({ data: { title, slug } });
		const chapter = await tx.questChapter.create({ data: { questId: quest.id, position: 1, title: 'Chapitre 1' } });
		const step = await tx.questStep.create({ data: firstStep(chapter.id) });
		await tx.questChapter.update({ where: { id: chapter.id }, data: { startStepId: step.id } });
		return quest.id;
	});
}

// ─── Une aventure ────────────────────────────────────────────────────────

export interface AdminStep {
	id: number;
	title: string;
	position: number;
	gate: Gate;
	reward: ShopReward | null;
	blocks: number;
	words: number;
	preview: string;
	/** Joueurs arrêtés sur cette étape. */
	here: number;
}

export interface AdminChapter {
	id: number;
	position: number;
	title: string;
	opensAt: string | null;
	lock: Lock | null;
	lockFilledAt: string | null;
	startStepId: number | null;
	steps: AdminStep[];
	issues: ChapterIssue[];
	state: { open: boolean; waitingDate: string | null; waitingLock: boolean };
	finishers: number;
	/** Verrou « cartes » : exemplaires montrés par ligne. */
	lockDone: number[];
	lockComplete: boolean;
}

function words(blocks: Block[]): number {
	return blocks.reduce((n, b) => n + (b.kind === 'image' ? 0 : (b.text.match(/\S+/g)?.length ?? 0)), 0);
}

function preview(blocks: Block[]): string {
	const first = blocks.find((b) => b.kind !== 'image' && b.text.trim());
	if (!first || first.kind === 'image') return '';
	const text = plainText(first.text).replace(/\s+/g, ' ');
	return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

export async function adminQuest(id: number) {
	const quest = await prisma.quest.findUnique({
		where: { id },
		include: { chapters: { orderBy: CHAPTER_ORDER, include: { steps: { orderBy: STEP_ORDER } } } }
	});
	if (!quest) throw new CardError('Aventure introuvable.', 404);
	const chapterIds = quest.chapters.map((c) => c.id);
	const [here, finishes, shown, players, finished, lists] = await Promise.all([
		prisma.questProgress.groupBy({ by: ['stepId'], where: { questId: id, stepId: { not: null } }, _count: { _all: true } }),
		prisma.questFinish.groupBy({ by: ['chapterId'], where: { chapterId: { in: chapterIds } }, _count: { _all: true } }),
		prisma.questShown.groupBy({ by: ['chapterId', 'line'], where: { chapterId: { in: chapterIds } }, _count: { _all: true } }),
		prisma.questProgress.count({ where: { questId: id } }),
		prisma.questProgress.count({ where: { questId: id, finishedAt: { not: null } } }),
		pickLists()
	]);
	const chapters = quest.chapters.map(readChapter);
	const states = chapterStates(chapters, new Date());

	const adminChapters: AdminChapter[] = quest.chapters.map((c, i) => {
		const ch = chapters[i];
		const steps = c.steps.map(readStep);
		const st = states.get(c.id) as ChapterState;
		const fin = finishes.find((f) => f.chapterId === c.id)?._count._all ?? 0;
		const lockDone = ch.lock?.kind === 'cartes' ? ch.lock.lines.map((_, li) => shown.find((s) => s.chapterId === c.id && s.line === li)?._count._all ?? 0) : [];
		return {
			id: c.id,
			position: i + 1,
			title: c.title,
			opensAt: c.opensAt?.toISOString() ?? null,
			lock: ch.lock,
			lockFilledAt: c.lockFilledAt?.toISOString() ?? null,
			startStepId: c.startStepId,
			steps: steps.map((s) => ({
				id: s.id,
				title: s.title,
				position: s.position,
				gate: s.gate,
				reward: s.reward,
				blocks: s.blocks.length,
				words: words(s.blocks),
				preview: preview(s.blocks),
				here: here.find((h) => h.stepId === s.id)?._count._all ?? 0
			})),
			issues: checkChapter(steps, c.startStepId),
			state: { open: st.open, waitingDate: st.waitingDate?.toISOString() ?? null, waitingLock: st.waitingLock },
			finishers: fin,
			lockDone,
			lockComplete: ch.lock ? lockComplete(ch.lock, lockDone, fin) : false
		};
	});

	return {
		quest: { ...readQuest(quest), sortOrder: quest.sortOrder, updatedAt: quest.updatedAt.toISOString() },
		chapters: adminChapters,
		players,
		finished,
		...lists
	};
}

export interface QuestInput {
	title: string;
	slug: string;
	summary: string;
	cover: string | null;
	status: string;
	sortOrder: number;
}

export async function saveQuest(id: number, input: QuestInput) {
	const quest = await prisma.quest.findUnique({ where: { id }, include: { chapters: { include: { steps: true } } } });
	if (!quest) throw new CardError('Aventure introuvable.', 404);
	const title = cleanLine(input.title, QUEST_LIMITS.title);
	if (!title) throw new CardError('Donne un titre à l’aventure.');
	const slug = await uniqueSlug(slugify(cleanLine(input.slug, QUEST_LIMITS.slug) || title), id);
	if (!isQuestStatus(input.status)) throw new CardError('Statut inconnu.');
	if (input.status === 'publiee') {
		if (!quest.chapters.length) throw new CardError('L’aventure n’a aucun chapitre.');
		for (const c of [...quest.chapters].sort((a, b) => a.position - b.position)) {
			const issue = checkChapter(c.steps.map(readStep), c.startStepId).find((i) => i.level === 'erreur');
			if (issue) throw new CardError(`« ${c.title} » : ${issue.message} L’aventure reste en brouillon tant que c’est le cas.`);
		}
	}
	let cover: string | null = null;
	if (input.cover) {
		if (!isSitePath(input.cover)) throw new CardError('Couverture illisible.');
		cover = input.cover.startsWith('/uploads/cartes/rendus/') ? input.cover : await storyImage(input.cover);
	}
	await prisma.quest.update({
		where: { id },
		data: {
			title,
			slug,
			summary: cleanText(input.summary, QUEST_LIMITS.summary) || null,
			cover,
			status: input.status,
			sortOrder: Math.max(0, Math.min(9999, Math.trunc(input.sortOrder) || 0))
		}
	});
	return slug;
}

/** Supprimer une aventure : seulement si aucun joueur ne l'a commencée (le MJ peut l'archiver). */
export async function deleteQuest(id: number) {
	const players = await prisma.questProgress.count({ where: { questId: id, player: { role: { lt: ROLE_ADMIN } } } });
	if (players) throw new CardError(`${players} joueur${players > 1 ? 's l’ont commencée' : ' l’a commencée'} : archive-la plutôt, leur journal restera lisible.`, 409);
	await prisma.quest.delete({ where: { id } });
}

// ─── Chapitres ───────────────────────────────────────────────────────────

export async function addChapter(questId: number): Promise<number> {
	const count = await prisma.questChapter.count({ where: { questId } });
	if (count >= QUEST_LIMITS.chapters) throw new CardError(`${QUEST_LIMITS.chapters} chapitres au plus.`);
	const last = await prisma.questChapter.findFirst({ where: { questId }, orderBy: { position: 'desc' }, select: { position: true } });
	return prisma.$transaction(async (tx) => {
		const chapter = await tx.questChapter.create({ data: { questId, position: (last?.position ?? 0) + 1, title: `Chapitre ${count + 1}` } });
		const step = await tx.questStep.create({ data: firstStep(chapter.id) });
		await tx.questChapter.update({ where: { id: chapter.id }, data: { startStepId: step.id } });
		await tx.quest.update({ where: { id: questId }, data: { updatedAt: new Date() } });
		return chapter.id;
	});
}

export interface ChapterInput {
	title: string;
	opensAt: Date | null;
	lock: unknown;
	startStepId: number | null;
}

export async function saveChapter(chapterId: number, input: ChapterInput) {
	const chapter = await prisma.questChapter.findUnique({ where: { id: chapterId }, include: { steps: { select: { id: true } } } });
	if (!chapter) throw new CardError('Chapitre introuvable.', 404);
	const title = cleanLine(input.title, QUEST_LIMITS.chapterTitle);
	if (!title) throw new CardError('Donne un titre au chapitre.');
	const lock = parseLock(input.lock);
	if (!lock.ok) throw new CardError(lock.error);
	if (input.startStepId !== null && !chapter.steps.some((s) => s.id === input.startStepId)) throw new CardError('L’étape de départ doit être une étape de ce chapitre.');
	await prisma.questChapter.update({
		where: { id: chapterId },
		data: {
			title,
			opensAt: input.opensAt,
			lock: lock.value ? json(lock.value) : Prisma.DbNull,
			startStepId: input.startStepId
		}
	});
	await prisma.quest.update({ where: { id: chapter.questId }, data: { updatedAt: new Date() } });
}

export async function moveChapter(chapterId: number, direction: -1 | 1) {
	const chapter = await prisma.questChapter.findUnique({ where: { id: chapterId } });
	if (!chapter) throw new CardError('Chapitre introuvable.', 404);
	const list = await prisma.questChapter.findMany({ where: { questId: chapter.questId }, orderBy: CHAPTER_ORDER, select: { id: true } });
	const i = list.findIndex((c) => c.id === chapterId);
	const j = i + direction;
	if (j < 0 || j >= list.length) return;
	[list[i], list[j]] = [list[j], list[i]];
	await prisma.$transaction(list.map((c, k) => prisma.questChapter.update({ where: { id: c.id }, data: { position: k + 1 } })));
}

export async function deleteChapter(chapterId: number) {
	const chapter = await prisma.questChapter.findUnique({ where: { id: chapterId } });
	if (!chapter) throw new CardError('Chapitre introuvable.', 404);
	if ((await prisma.questChapter.count({ where: { questId: chapter.questId } })) <= 1) throw new CardError('Une aventure garde au moins un chapitre.');
	const [inside, done] = await Promise.all([
		prisma.questProgress.count({ where: { chapterId } }),
		prisma.questFinish.count({ where: { chapterId } })
	]);
	if (inside || done) throw new CardError('Des joueurs ont déjà joué ce chapitre : il ne peut plus être supprimé.', 409);
	await prisma.questChapter.delete({ where: { id: chapterId } });
}

/** Le MJ lève un verrou à la main (sans récompense), ou le remet en place. */
export async function setLockFilled(chapterId: number, filled: boolean) {
	const chapter = await prisma.questChapter.findUnique({ where: { id: chapterId }, select: { lock: true } });
	if (!chapter) throw new CardError('Chapitre introuvable.', 404);
	await prisma.questChapter.update({ where: { id: chapterId }, data: { lockFilledAt: filled ? new Date() : null } });
}

// ─── Étapes ──────────────────────────────────────────────────────────────

export async function addStep(chapterId: number, rawTitle: unknown): Promise<number> {
	const chapter = await prisma.questChapter.findUnique({ where: { id: chapterId }, select: { id: true, questId: true, startStepId: true } });
	if (!chapter) throw new CardError('Chapitre introuvable.', 404);
	const count = await prisma.questStep.count({ where: { chapterId } });
	if (count >= QUEST_LIMITS.steps) throw new CardError(`${QUEST_LIMITS.steps} étapes au plus par chapitre.`);
	const last = await prisma.questStep.findFirst({ where: { chapterId }, orderBy: { position: 'desc' }, select: { position: true } });
	const step = await prisma.questStep.create({
		data: {
			chapterId,
			position: (last?.position ?? 0) + 1,
			title: cleanLine(rawTitle, QUEST_LIMITS.stepTitle) || `Étape ${count + 1}`,
			blocks: json([{ kind: 'texte', text: '' }]),
			gate: json({ kind: 'suite', label: 'Continuer', next: null })
		}
	});
	if (!chapter.startStepId) await prisma.questChapter.update({ where: { id: chapterId }, data: { startStepId: step.id } });
	await prisma.quest.update({ where: { id: chapter.questId }, data: { updatedAt: new Date() } });
	return step.id;
}

export async function duplicateStep(stepId: number): Promise<number> {
	const step = await prisma.questStep.findUnique({ where: { id: stepId } });
	if (!step) throw new CardError('Étape introuvable.', 404);
	const last = await prisma.questStep.findFirst({ where: { chapterId: step.chapterId }, orderBy: { position: 'desc' }, select: { position: true } });
	const copy = await prisma.questStep.create({
		data: {
			chapterId: step.chapterId,
			position: (last?.position ?? 0) + 1,
			title: `${step.title} (copie)`.slice(0, QUEST_LIMITS.stepTitle),
			blocks: json(step.blocks),
			gate: json(step.gate),
			reward: step.reward === null ? Prisma.DbNull : json(step.reward)
		}
	});
	return copy.id;
}

export async function moveStep(stepId: number, direction: -1 | 1) {
	const step = await prisma.questStep.findUnique({ where: { id: stepId }, select: { chapterId: true } });
	if (!step) throw new CardError('Étape introuvable.', 404);
	const list = await prisma.questStep.findMany({ where: { chapterId: step.chapterId }, orderBy: STEP_ORDER, select: { id: true } });
	const i = list.findIndex((s) => s.id === stepId);
	const j = i + direction;
	if (j < 0 || j >= list.length) return;
	[list[i], list[j]] = [list[j], list[i]];
	await prisma.$transaction(list.map((s, k) => prisma.questStep.update({ where: { id: s.id }, data: { position: k + 1 } })));
}

export async function deleteStep(stepId: number) {
	const step = await prisma.questStep.findUnique({ where: { id: stepId }, include: { chapter: { select: { id: true, startStepId: true } } } });
	if (!step) throw new CardError('Étape introuvable.', 404);
	const here = await prisma.questProgress.count({ where: { stepId } });
	if (here) throw new CardError(`${here} joueur${here > 1 ? 's sont arrêtés' : ' est arrêté'} sur cette étape : elle ne peut pas être supprimée.`, 409);
	await prisma.$transaction(async (tx) => {
		if (step.chapter.startStepId === stepId) await tx.questChapter.update({ where: { id: step.chapter.id }, data: { startStepId: null } });
		await tx.questStep.delete({ where: { id: stepId } });
	});
}

export async function adminStep(stepId: number) {
	const row = await prisma.questStep.findUnique({
		where: { id: stepId },
		include: { chapter: { include: { quest: true, steps: { orderBy: STEP_ORDER, select: { id: true, title: true, position: true } } } } }
	});
	if (!row) throw new CardError('Étape introuvable.', 404);
	const [characters, lists, here, chapterPosition] = await Promise.all([
		prisma.character.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, title: true, image: true } }),
		pickLists(),
		prisma.questProgress.count({ where: { stepId } }),
		prisma.questChapter.count({ where: { questId: row.chapter.questId, position: { lt: row.chapter.position } } })
	]);
	return {
		quest: { id: row.chapter.quest.id, slug: row.chapter.quest.slug, title: row.chapter.quest.title, status: readQuest(row.chapter.quest).status },
		chapter: { id: row.chapter.id, title: row.chapter.title, position: chapterPosition + 1, startStepId: row.chapter.startStepId },
		step: readStep(row),
		updatedAt: row.updatedAt.toISOString(),
		siblings: row.chapter.steps,
		characters,
		here,
		...lists
	};
}

async function storyImage(url: string): Promise<string> {
	try {
		return await renderStoryImage(url);
	} catch (e) {
		if (e instanceof UploadError) throw new CardError(e.message);
		throw e;
	}
}

/** Blocs prêts à garder : copies WebP des images, nom et portrait des personnages des fiches. */
async function prepareBlocks(blocks: Block[]): Promise<Block[]> {
	const ids = [...new Set(blocks.flatMap((b) => (b.kind === 'dialogue' && b.characterId ? [b.characterId] : [])))];
	const characters = ids.length ? await prisma.character.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, image: true } }) : [];
	const byId = new Map(characters.map((c) => [c.id, c]));
	const out: Block[] = [];
	for (const b of blocks) {
		if (b.kind === 'image') out.push({ ...b, large: await storyImage(b.src) });
		else if (b.kind === 'dialogue') {
			if (b.characterId) {
				const c = byId.get(b.characterId);
				if (!c) throw new CardError('Un personnage des dialogues n’existe plus.');
				const portrait = c.image && isSitePath(c.image) ? await thumbnail(c.image) : null;
				out.push({ ...b, name: b.name || c.name, portrait });
			} else if (b.portrait) {
				const portrait = await thumbnail(b.portrait);
				if (!portrait) throw new CardError('Le portrait d’un dialogue est introuvable : choisis-le à nouveau.');
				out.push({ ...b, portrait });
			} else out.push(b);
		} else out.push(b);
	}
	return out;
}

export interface StepInput {
	title: string;
	blocks: unknown;
	gate: unknown;
	reward: unknown;
}

export async function saveStep(stepId: number, input: StepInput) {
	const step = await prisma.questStep.findUnique({ where: { id: stepId }, include: { chapter: { select: { questId: true, steps: { select: { id: true } } } } } });
	if (!step) throw new CardError('Étape introuvable.', 404);
	const title = cleanLine(input.title, QUEST_LIMITS.stepTitle);
	if (!title) throw new CardError('Donne un titre à l’étape (il n’est vu que par toi).');
	const blocks = parseBlocks(input.blocks);
	if (!blocks.ok) throw new CardError(blocks.error);
	const gate = parseGate(input.gate);
	if (!gate.ok) throw new CardError(gate.error);
	const ids = new Set(step.chapter.steps.map((s) => s.id));
	if (gateTargets(gate.value).some((t) => t !== null && !ids.has(t))) throw new CardError('Une flèche mène à une étape d’un autre chapitre.');
	const reward = parseStepReward(input.reward);
	if (!reward.ok) throw new CardError(reward.error);
	const prepared = await prepareBlocks(blocks.value);
	await prisma.questStep.update({
		where: { id: stepId },
		data: {
			title,
			blocks: json(prepared),
			gate: json(gate.value),
			reward: reward.value && !isEmptyReward(reward.value) ? json(reward.value) : Prisma.DbNull
		}
	});
	await prisma.quest.update({ where: { id: step.chapter.questId }, data: { updatedAt: new Date() } });
	return readStep({ ...step, title, blocks: prepared, gate: gate.value, reward: reward.value });
}

/** Le MJ efface sa propre avancée (et les cartes qu'il a montrées) pour rejouer l'aventure. */
export async function resetProgress(questId: number, playerId: number) {
	const chapters = await prisma.questChapter.findMany({ where: { questId }, select: { id: true, steps: { select: { id: true } } } });
	const chapterIds = chapters.map((c) => c.id);
	const stepIds = chapters.flatMap((c) => c.steps.map((s) => s.id));
	await prisma.$transaction([
		prisma.questShown.deleteMany({ where: { playerId, OR: [{ stepId: { in: stepIds } }, { chapterId: { in: chapterIds } }] } }),
		prisma.questFinish.deleteMany({ where: { playerId, chapterId: { in: chapterIds } } }),
		prisma.questProgress.deleteMany({ where: { questId, playerId } })
	]);
}
