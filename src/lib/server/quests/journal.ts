// Quêtes : lecture des lignes de la base, et vues envoyées aux navigateurs. Sans base de données,
// testé dans journal.test.ts : play.ts et manage.ts chargent les lignes, ce module décide de ce qui
// sort. Un joueur ne reçoit jamais les réponses d'une énigme, les étapes qu'il n'a pas atteintes,
// vers quelle étape mène un choix, ni le titre d'un chapitre qu'il n'a pas encore ouvert.

import type { ShopReward } from '$lib/cards/shop';
import {
	chapterOpen,
	gateView,
	parseBlocks,
	parseGate,
	parseLock,
	parseStepReward,
	riddleWait,
	type Block,
	type Gate,
	type GateView,
	type Lock,
	type LockLine,
	type QuestStatus,
	isQuestStatus
} from '$lib/quests/types';

// ─── Lignes de la base ───────────────────────────────────────────────────

export interface QuestData {
	id: number;
	slug: string;
	title: string;
	summary: string;
	cover: string | null;
	status: QuestStatus;
}

export interface ChapterData {
	id: number;
	questId: number;
	position: number;
	title: string;
	opensAt: Date | null;
	lock: Lock | null;
	lockFilledAt: Date | null;
	startStepId: number | null;
}

export interface StepData {
	id: number;
	chapterId: number;
	position: number;
	title: string;
	blocks: Block[];
	gate: Gate;
	reward: ShopReward | null;
}

/** Une étape vue ; `c` : rang de l'option choisie, si l'étape était un choix. */
export interface PathEntry {
	s: number;
	c?: number;
}

export interface ProgressData {
	chapterId: number | null;
	/** null : parcours du chapitre fini, en attente du suivant (ou aventure finie). */
	stepId: number | null;
	path: PathEntry[];
	rewarded: number[];
	/** Mauvaises réponses d'énigme récentes (ISO). */
	misses: string[];
	finishedAt: Date | null;
}

export function readQuest(row: { id: number; slug: string; title: string; summary: string | null; cover: string | null; status: string }): QuestData {
	return {
		id: row.id,
		slug: row.slug,
		title: row.title,
		summary: row.summary ?? '',
		cover: row.cover,
		status: isQuestStatus(row.status) ? row.status : 'brouillon'
	};
}

export function readChapter(row: {
	id: number;
	questId: number;
	position: number;
	title: string;
	opensAt: Date | null;
	lock: unknown;
	lockFilledAt: Date | null;
	startStepId: number | null;
}): ChapterData {
	const lock = parseLock(row.lock);
	return {
		id: row.id,
		questId: row.questId,
		position: row.position,
		title: row.title,
		opensAt: row.opensAt,
		lock: lock.ok ? lock.value : null,
		lockFilledAt: row.lockFilledAt,
		startStepId: row.startStepId
	};
}

export function readStep(row: { id: number; chapterId: number; position: number; title: string; blocks: unknown; gate: unknown; reward: unknown }): StepData {
	const blocks = parseBlocks(row.blocks, true);
	const gate = parseGate(row.gate);
	const reward = parseStepReward(row.reward);
	return {
		id: row.id,
		chapterId: row.chapterId,
		position: row.position,
		title: row.title,
		blocks: blocks.ok ? blocks.value : [],
		// Une condition illisible ne mène nulle part : le MJ la voit signalée dans son espace.
		gate: gate.ok ? gate.value : { kind: 'suite', label: 'Continuer', next: null },
		reward: reward.ok ? reward.value : null
	};
}

const ints = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : []);

export function readProgress(row: {
	chapterId: number | null;
	stepId: number | null;
	path: unknown;
	rewarded: unknown;
	misses: unknown;
	finishedAt: Date | null;
}): ProgressData {
	const path: PathEntry[] = Array.isArray(row.path)
		? row.path.flatMap((e) => {
				if (!e || typeof e !== 'object' || !Number.isInteger((e as PathEntry).s)) return [];
				const { s, c } = e as PathEntry;
				return [Number.isInteger(c) ? { s, c } : { s }];
			})
		: [];
	return {
		chapterId: row.chapterId,
		stepId: row.stepId,
		path,
		rewarded: ints(row.rewarded),
		misses: Array.isArray(row.misses) ? row.misses.filter((m): m is string => typeof m === 'string' && !Number.isNaN(Date.parse(m))) : [],
		finishedAt: row.finishedAt
	};
}

// ─── Calendrier ──────────────────────────────────────────────────────────

export interface ChapterState {
	open: boolean;
	waitingDate: Date | null;
	waitingLock: boolean;
}

/** État de chaque chapitre (triés par position) à l'instant `now`. */
export function chapterStates(chapters: ChapterData[], now: Date): Map<number, ChapterState> {
	const states = new Map<number, ChapterState>();
	chapters.forEach((ch, i) => {
		const prev = chapters[i - 1];
		states.set(ch.id, chapterOpen(ch, prev ? { hasLock: !!prev.lock, filledAt: prev.lockFilledAt } : null, now));
	});
	return states;
}

// ─── Verrous ─────────────────────────────────────────────────────────────

export interface Contributor {
	playerId: number;
	name: string;
	count: number;
}

/** Ce que la base dit d'un verrou : exemplaires montrés par ligne, ou joueurs au bout du chapitre. */
export interface LockStats {
	/** Verrou « cartes » : exemplaires montrés, par ligne. */
	done: number[];
	/** Verrou « joueurs » : joueurs qui ont fini le parcours du chapitre. */
	finishers: number;
	contributors: Contributor[];
	/** Exemplaires du joueur qui regarde déjà montrés pour ce verrou. */
	mineShown: number[];
}

export interface LockView {
	chapterId: number;
	chapterPosition: number;
	kind: Lock['kind'];
	title: string;
	text: string;
	reward: ShopReward;
	filled: boolean;
	filledAt: string | null;
	/** Verrou « cartes ». */
	lines: (LockLine & { done: number })[];
	/** Verrou « joueurs ». */
	count: number;
	finishers: number;
	contributors: { name: string; count: number }[];
	/** Ce qu'a apporté le joueur qui regarde. */
	mine: number;
	mineShown: number[];
}

export function lockView(ch: ChapterData, stats: LockStats, viewerId: number | null): LockView | null {
	if (!ch.lock) return null;
	const lock = ch.lock;
	return {
		chapterId: ch.id,
		chapterPosition: ch.position,
		kind: lock.kind,
		title: lock.title,
		text: lock.text,
		reward: lock.reward,
		filled: ch.lockFilledAt !== null,
		filledAt: ch.lockFilledAt?.toISOString() ?? null,
		lines: lock.kind === 'cartes' ? lock.lines.map((l, i) => ({ ...l, done: stats.done[i] ?? 0 })) : [],
		count: lock.kind === 'joueurs' ? lock.count : 0,
		finishers: stats.finishers,
		contributors: stats.contributors.map(({ name, count }) => ({ name, count })),
		mine: stats.contributors.find((c) => c.playerId === viewerId)?.count ?? 0,
		mineShown: stats.mineShown
	};
}

/** Le verrou est-il rempli avec ces chiffres ? */
export function lockComplete(lock: Lock, done: number[], finishers: number): boolean {
	return lock.kind === 'cartes' ? lock.lines.every((l, i) => (done[i] ?? 0) >= l.target) : finishers >= lock.count;
}

// ─── Journal d'un joueur ─────────────────────────────────────────────────

export interface StepView {
	stepId: number;
	blocks: Block[];
}

export interface HistoryEntry extends StepView {
	/** Texte de l'option choisie, si l'étape était un choix. */
	choice: string | null;
}

export type JournalNext =
	| { kind: 'vide' }
	| { kind: 'debut' }
	| { kind: 'chapitre'; chapterId: number; position: number; title: string }
	| { kind: 'attente'; position: number; opensAt: string | null; waitingLock: boolean }
	| { kind: 'fin' };

export interface JournalChapter {
	id: number;
	position: number;
	/** null pour un chapitre que le joueur n'a pas encore pu ouvrir (pas de révélation). */
	title: string | null;
	state: 'fini' | 'en-cours' | 'ouvert' | 'ferme';
	opensAt: string | null;
	waitingLock: boolean;
}

export interface JournalView {
	quest: QuestData;
	started: boolean;
	chapters: JournalChapter[];
	history: { chapterId: number; position: number; title: string; steps: HistoryEntry[] }[];
	current: null | {
		chapterId: number;
		position: number;
		chapterTitle: string;
		step: StepView;
		gate: GateView;
		/** Récompense de l'étape, si le joueur ne l'a pas encore reçue. */
		reward: ShopReward | null;
		riddleWaitUntil: string | null;
		/** Exemplaires du joueur déjà montrés pour cette étape (ils ne servent plus ici). */
		excluded: number[];
	};
	/** Ce qui vient quand aucune étape n'attend : commencer, chapitre suivant, attente, fin. */
	ahead: JournalNext | null;
	/** Verrous des chapitres ouverts, levés ou non. */
	locks: LockView[];
}

export interface JournalInput {
	quest: QuestData;
	chapters: ChapterData[];
	/** Au moins les étapes du chemin du joueur et son étape en cours. */
	steps: Map<number, StepData>;
	progress: ProgressData | null;
	locks: Map<number, LockStats>;
	excluded: number[];
	viewerId: number | null;
	now: Date;
}

/** Ce que voit un joueur d'une aventure. */
export function buildJournal(input: JournalInput): JournalView {
	const { quest, steps, progress, now } = input;
	const chapters = [...input.chapters].sort((a, b) => a.position - b.position || a.id - b.id);
	const states = chapterStates(chapters, now);
	const position = new Map(chapters.map((c, i) => [c.id, i + 1]));
	const byId = new Map(chapters.map((c) => [c.id, c]));
	const currentIndex = progress?.chapterId ? chapters.findIndex((c) => c.id === progress.chapterId) : -1;
	const finished = !!progress?.finishedAt;

	const journalChapters: JournalChapter[] = chapters.map((ch, i) => {
		const st = states.get(ch.id) as ChapterState;
		let state: JournalChapter['state'];
		if (finished || (currentIndex >= 0 && (i < currentIndex || (i === currentIndex && progress?.stepId === null)))) state = 'fini';
		else if (i === currentIndex) state = 'en-cours';
		else state = st.open ? 'ouvert' : 'ferme';
		const reached = state === 'fini' || state === 'en-cours';
		return {
			id: ch.id,
			position: i + 1,
			title: reached || st.open ? ch.title : null,
			state,
			opensAt: st.waitingDate?.toISOString() ?? null,
			waitingLock: st.waitingLock
		};
	});

	// Chemin déjà parcouru, regroupé par chapitre. L'étape en cours n'en fait pas partie.
	const path = progress?.path ?? [];
	const done = progress?.stepId !== null && progress?.stepId !== undefined ? path.slice(0, -1) : path;
	const history: JournalView['history'] = [];
	for (const entry of done) {
		const step = steps.get(entry.s);
		if (!step) continue;
		const ch = byId.get(step.chapterId);
		if (!ch) continue;
		let group = history[history.length - 1];
		if (!group || group.chapterId !== ch.id) {
			group = { chapterId: ch.id, position: position.get(ch.id) ?? 0, title: ch.title, steps: [] };
			history.push(group);
		}
		const choice = step.gate.kind === 'choix' && entry.c !== undefined ? (step.gate.options[entry.c]?.label ?? null) : null;
		group.steps.push({ stepId: step.id, blocks: step.blocks, choice });
	}

	let current: JournalView['current'] = null;
	if (progress && progress.stepId !== null && progress.chapterId !== null) {
		const step = steps.get(progress.stepId);
		const ch = byId.get(progress.chapterId);
		if (step && ch) {
			const wait = step.gate.kind === 'enigme' ? riddleWait(progress.misses.map((m) => new Date(m)), now) : null;
			current = {
				chapterId: ch.id,
				position: position.get(ch.id) ?? 0,
				chapterTitle: ch.title,
				step: { stepId: step.id, blocks: step.blocks },
				gate: gateView(step.gate),
				reward: step.reward && !progress.rewarded.includes(step.id) ? step.reward : null,
				riddleWaitUntil: wait?.toISOString() ?? null,
				excluded: input.excluded
			};
		}
	}

	let ahead: JournalNext | null = null;
	if (!current) {
		if (!chapters.length) ahead = { kind: 'vide' };
		else if (finished) ahead = { kind: 'fin' };
		else {
			const target = progress ? chapters[currentIndex + 1] : chapters[0];
			if (!target) ahead = { kind: 'fin' };
			else {
				const st = states.get(target.id) as ChapterState;
				if (st.open && target.startStepId) {
					ahead = progress
						? { kind: 'chapitre', chapterId: target.id, position: position.get(target.id) ?? 0, title: target.title }
						: { kind: 'debut' };
				} else {
					ahead = { kind: 'attente', position: position.get(target.id) ?? 0, opensAt: st.waitingDate?.toISOString() ?? null, waitingLock: st.waitingLock };
				}
			}
		}
	}

	const locks: LockView[] = [];
	for (const ch of chapters) {
		if (!ch.lock || !states.get(ch.id)?.open) continue;
		const view = lockView({ ...ch, position: position.get(ch.id) ?? 0 }, input.locks.get(ch.id) ?? { done: [], finishers: 0, contributors: [], mineShown: [] }, input.viewerId);
		if (view) locks.push(view);
	}

	return { quest, started: !!progress, chapters: journalChapters, history, current, ahead, locks };
}

// ─── Liste des aventures ─────────────────────────────────────────────────

export interface QuestCard {
	id: number;
	slug: string;
	title: string;
	summary: string;
	cover: string | null;
	status: QuestStatus;
	chapters: number;
	/** Où en est le joueur. */
	state: 'nouvelle' | 'en-cours' | 'attente' | 'pret' | 'finie' | 'fermee';
	/** Chapitre en cours ou suivant (rang). */
	position: number;
	opensAt: string | null;
	/** Verrous ouverts et pas encore levés : progression en %. */
	locks: { title: string; percent: number }[];
}

/** Vignette d'une aventure pour un joueur : la même logique que le journal, en résumé. */
export function questCard(quest: QuestData, chapters: ChapterData[], progress: ProgressData | null, locks: Map<number, LockStats>, now: Date): QuestCard {
	const journal = buildJournal({ quest, chapters, steps: new Map(), progress, locks, excluded: [], viewerId: null, now });
	let state: QuestCard['state'];
	let position = 1;
	let opensAt: string | null = null;
	const sorted = [...chapters].sort((a, b) => a.position - b.position || a.id - b.id);
	const curIndex = progress?.chapterId ? sorted.findIndex((c) => c.id === progress.chapterId) : -1;
	if (progress?.stepId) {
		state = 'en-cours';
		position = curIndex + 1;
	} else if (journal.ahead?.kind === 'fin') state = 'finie';
	else if (journal.ahead?.kind === 'debut') state = 'nouvelle';
	else if (journal.ahead?.kind === 'chapitre') (state = 'pret'), (position = journal.ahead.position);
	else if (journal.ahead?.kind === 'attente') {
		state = progress ? 'attente' : 'fermee';
		position = journal.ahead.position;
		opensAt = journal.ahead.opensAt;
	} else state = 'fermee';
	return {
		id: quest.id,
		slug: quest.slug,
		title: quest.title,
		summary: quest.summary,
		cover: quest.cover,
		status: quest.status,
		chapters: chapters.length,
		state,
		position,
		opensAt,
		locks: journal.locks
			.filter((l) => !l.filled)
			.map((l) => {
				const need = l.kind === 'cartes' ? l.lines.reduce((s, x) => s + x.target, 0) : l.count;
				const have = l.kind === 'cartes' ? l.lines.reduce((s, x) => s + Math.min(x.done, x.target), 0) : Math.min(l.finishers, l.count);
				return { title: l.title, percent: need ? Math.floor((100 * have) / need) : 0 };
			})
	};
}
