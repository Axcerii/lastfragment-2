// Quêtes du jeu de cartes : aventures écrites par le MJ, en chapitres et en étapes. Sans base de
// données : lecture et vérification de ce que le MJ enregistre (blocs, conditions, verrous),
// règles d'ouverture des chapitres et des énigmes. Partagé entre l'espace MJ, la page des joueurs
// et le serveur, testé dans types.test.ts.
//
//   Aventure ─ Chapitres (date d'ouverture, verrou collectif) ─ Étapes (blocs + condition)
//
// Une étape montre des blocs (texte, image, dialogue), puis une condition pour passer : continuer,
// choisir, montrer des cartes, résoudre une énigme, ou finir le chapitre. Les cartes ne sont que
// montrées : le joueur les garde. Un exemplaire montré ne sert qu'une fois par étape et par verrou,
// quel que soit son propriétaire (sinon une carte prêtée servirait à tout un groupe).

import { isRecord, readCriteria, readInt, type CardCriteria, type Parsed } from '$lib/cards/criteria';
import { emptyReward, isEmptyReward, parseReward, type ShopReward } from '$lib/cards/shop';

export const QUEST_LIMITS = {
	title: 120,
	slug: 80,
	summary: 1000,
	chapterTitle: 120,
	chapters: 60,
	stepTitle: 80,
	steps: 300,
	blocks: 100,
	text: 20_000,
	caption: 300,
	dialogueName: 60,
	dialogueText: 4000,
	/** Taille du JSON des blocs d'une étape, en caractères. */
	stepJson: 250_000,
	label: 120,
	choicesMin: 2,
	choicesMax: 6,
	answers: 10,
	answer: 200,
	hint: 1000,
	gateLines: 6,
	gateCount: 20,
	lockLines: 6,
	lockTarget: 100_000,
	lockText: 20_000
} as const;

/** Énigme : attente après une mauvaise réponse, et essais permis par heure. */
export const RIDDLE_WAIT_MS = 30_000;
export const RIDDLE_PER_HOUR = 10;

export const QUEST_STATUSES = { brouillon: 'Brouillon', publiee: 'Publiée', archivee: 'Archivée' } as const;
export type QuestStatus = keyof typeof QUEST_STATUSES;
export const isQuestStatus = (v: unknown): v is QuestStatus => typeof v === 'string' && Object.hasOwn(QUEST_STATUSES, v);

// ─── Blocs ───────────────────────────────────────────────────────────────

export type Block =
	| { kind: 'texte'; text: string }
	/** `src` : image choisie par le MJ ; `large` : sa copie WebP, calculée par le serveur. */
	| { kind: 'image'; src: string; large: string | null; caption: string }
	/** Réplique d'un personnage des fiches (`characterId`) ou d'un nom libre. */
	| { kind: 'dialogue'; characterId: number | null; name: string; portrait: string | null; text: string };

export const BLOCK_KINDS = { texte: 'Texte', image: 'Image', dialogue: 'Dialogue' } as const;
export type BlockKind = keyof typeof BLOCK_KINDS;

// ─── Conditions ──────────────────────────────────────────────────────────

export type GateLine = CardCriteria & { count: number };

/** `next` : étape suivante dans le chapitre (null tant que le MJ ne l'a pas choisie). */
export type Gate =
	| { kind: 'suite'; label: string; next: number | null }
	| { kind: 'choix'; options: { label: string; next: number | null }[] }
	| { kind: 'cartes'; label: string; lines: GateLine[]; next: number | null }
	| { kind: 'enigme'; answers: string[]; hint: string; next: number | null }
	| { kind: 'fin'; label: string };

export const GATE_KINDS = {
	suite: 'Continuer',
	choix: 'Choix',
	cartes: 'Montrer des cartes',
	enigme: 'Énigme',
	fin: 'Fin du chapitre'
} as const;
export type GateKind = keyof typeof GATE_KINDS;

export const defaultGate = (kind: GateKind = 'suite'): Gate => {
	switch (kind) {
		case 'choix':
			return { kind, options: [{ label: '', next: null }, { label: '', next: null }] };
		case 'cartes':
			return { kind, label: 'Montrer', lines: [], next: null };
		case 'enigme':
			return { kind, answers: [], hint: '', next: null };
		case 'fin':
			return { kind, label: 'Terminer le chapitre' };
		default:
			return { kind: 'suite', label: 'Continuer', next: null };
	}
};

/** Étapes vers lesquelles mène une condition. */
export function gateTargets(gate: Gate): (number | null)[] {
	switch (gate.kind) {
		case 'choix':
			return gate.options.map((o) => o.next);
		case 'fin':
			return [];
		default:
			return [gate.next];
	}
}

// ─── Verrous collectifs ──────────────────────────────────────────────────

export type LockLine = CardCriteria & { target: number };

/**
 * Verrou d'un chapitre : tant qu'il n'est pas levé, le chapitre suivant reste fermé.
 * `cartes` : la communauté montre `target` exemplaires différents par ligne.
 * `joueurs` : `count` joueurs ont fini le parcours du chapitre.
 */
export type Lock =
	| { kind: 'cartes'; title: string; text: string; lines: LockLine[]; reward: ShopReward }
	| { kind: 'joueurs'; title: string; text: string; count: number; reward: ShopReward };

export const LOCK_KINDS = { cartes: 'Cartes à montrer', joueurs: 'Joueurs au bout du chapitre' } as const;

// ─── Nettoyage des textes ────────────────────────────────────────────────

const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g;

/** Texte sur une ligne : caractères de contrôle retirés, espaces resserrés, longueur bornée. */
export function cleanLine(value: unknown, max: number): string {
	return String(value ?? '')
		.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, max);
}

/** Texte long : retours à la ligne gardés (deux lignes vides de suite au plus), longueur bornée. */
export function cleanText(value: unknown, max: number): string {
	return String(value ?? '')
		.replace(/\r\n?/g, '\n')
		.replace(/\t/g, '    ')
		.replace(CONTROL, '')
		.replace(/[  ]+$/gm, '')
		.replace(/\n{4,}/g, '\n\n\n')
		.replace(/^\n+/, '')
		.trimEnd()
		.slice(0, max);
}

/** Adresse d'image du site (« /uploads/… », « /dragons/… ») ; tout le reste est refusé. */
export function isSitePath(v: unknown): v is string {
	return typeof v === 'string' && v.length <= 255 && /^\/(?!\/)[A-Za-z0-9._~!$&'()*+,;=:@%\/-]*$/.test(v) && !v.includes('..');
}

/** « Le Col des Murmures » → « le-col-des-murmures » */
export function slugify(text: string): string {
	return (
		text
			.normalize('NFD')
			.replace(/[̀-ͯ]/g, '')
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, QUEST_LIMITS.slug) || 'aventure'
	);
}

/** Réponse d'énigme comparable : sans majuscules, accents, espaces ni ponctuation. */
export function normalizeAnswer(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/œ/g, 'oe')
		.replace(/æ/g, 'ae')
		.replace(/[^a-z0-9]+/g, '');
}

export function answerMatches(gate: { answers: string[] }, given: string): boolean {
	const n = normalizeAnswer(given);
	return n.length > 0 && gate.answers.some((a) => normalizeAnswer(a) === n);
}

// ─── Lecture de ce que le MJ enregistre ──────────────────────────────────

const stepId = (v: unknown) => readInt(v, 1, 999_999_999, null);

/**
 * Lit des blocs. `stored` : blocs relus de la base, dont la copie WebP des images (`large`) a été
 * calculée par le serveur ; venant du navigateur, elle est ignorée et recalculée.
 */
export function parseBlocks(raw: unknown, stored = false): Parsed<Block[]> {
	if (!Array.isArray(raw)) return { ok: false, error: 'Blocs illisibles.' };
	if (raw.length > QUEST_LIMITS.blocks) return { ok: false, error: `${QUEST_LIMITS.blocks} blocs au plus par étape : coupe-la en deux.` };
	const blocks: Block[] = [];
	for (const item of raw) {
		if (!isRecord(item)) return { ok: false, error: 'Blocs illisibles.' };
		if (item.kind === 'texte') {
			if (typeof item.text === 'string' && item.text.length > QUEST_LIMITS.text) {
				return { ok: false, error: `Un bloc de texte dépasse ${QUEST_LIMITS.text.toLocaleString('fr-FR')} caractères : coupe-le en deux blocs.` };
			}
			blocks.push({ kind: 'texte', text: cleanText(item.text, QUEST_LIMITS.text) });
		} else if (item.kind === 'image') {
			if (!isSitePath(item.src)) return { ok: false, error: 'Une image n’est pas choisie.' };
			blocks.push({ kind: 'image', src: item.src, large: stored && isSitePath(item.large) ? item.large : null, caption: cleanLine(item.caption, QUEST_LIMITS.caption) });
		} else if (item.kind === 'dialogue') {
			const characterId = readInt(item.characterId, 1, 999_999_999, null);
			if (characterId === undefined) return { ok: false, error: 'Personnage inconnu.' };
			const portrait = item.portrait === null || item.portrait === undefined || item.portrait === '' ? null : item.portrait;
			if (portrait !== null && !isSitePath(portrait)) return { ok: false, error: 'Portrait illisible.' };
			const name = cleanLine(item.name, QUEST_LIMITS.dialogueName);
			if (!characterId && !name) return { ok: false, error: 'Chaque dialogue a besoin d’un personnage ou d’un nom.' };
			blocks.push({ kind: 'dialogue', characterId, name, portrait, text: cleanText(item.text, QUEST_LIMITS.dialogueText) });
		} else {
			return { ok: false, error: 'Bloc inconnu.' };
		}
	}
	return { ok: true, value: blocks };
}

function readLines<T extends 'count' | 'target'>(raw: unknown, key: T, max: number, maxLines: number): Parsed<(CardCriteria & Record<T, number>)[]> {
	if (!Array.isArray(raw)) return { ok: false, error: 'Cartes demandées illisibles.' };
	if (raw.length > maxLines) return { ok: false, error: `${maxLines} lignes de cartes au plus.` };
	const lines: (CardCriteria & Record<T, number>)[] = [];
	for (const item of raw) {
		if (!isRecord(item)) return { ok: false, error: 'Cartes demandées illisibles.' };
		const n = readInt(item[key], 1, max, null);
		if (!n) return { ok: false, error: `De 1 à ${max.toLocaleString('fr-FR')} cartes par ligne.` };
		const criteria = readCriteria(item, true);
		if (typeof criteria === 'string') return { ok: false, error: criteria };
		lines.push({ ...criteria, [key]: n } as CardCriteria & Record<T, number>);
	}
	return { ok: true, value: lines };
}

export function parseGate(raw: unknown): Parsed<Gate> {
	if (!isRecord(raw)) return { ok: false, error: 'Condition illisible.' };
	const next = stepId(raw.next);
	if (next === undefined) return { ok: false, error: 'Étape suivante inconnue.' };
	const label = (fallback: string) => cleanLine(raw.label, QUEST_LIMITS.label) || fallback;
	switch (raw.kind) {
		case 'suite':
			return { ok: true, value: { kind: 'suite', label: label('Continuer'), next } };
		case 'fin':
			return { ok: true, value: { kind: 'fin', label: label('Terminer le chapitre') } };
		case 'choix': {
			if (!Array.isArray(raw.options)) return { ok: false, error: 'Choix illisibles.' };
			if (raw.options.length < QUEST_LIMITS.choicesMin || raw.options.length > QUEST_LIMITS.choicesMax) {
				return { ok: false, error: `De ${QUEST_LIMITS.choicesMin} à ${QUEST_LIMITS.choicesMax} choix.` };
			}
			const options: { label: string; next: number | null }[] = [];
			for (const o of raw.options) {
				if (!isRecord(o)) return { ok: false, error: 'Choix illisibles.' };
				const target = stepId(o.next);
				if (target === undefined) return { ok: false, error: 'Étape suivante inconnue.' };
				const text = cleanLine(o.label, QUEST_LIMITS.label);
				if (!text) return { ok: false, error: 'Chaque choix a besoin d’un texte.' };
				options.push({ label: text, next: target });
			}
			return { ok: true, value: { kind: 'choix', options } };
		}
		case 'cartes': {
			const lines = readLines(raw.lines, 'count', QUEST_LIMITS.gateCount, QUEST_LIMITS.gateLines);
			if (!lines.ok) return lines;
			if (!lines.value.length) return { ok: false, error: 'Ajoute au moins une ligne de cartes à montrer.' };
			return { ok: true, value: { kind: 'cartes', label: label('Montrer'), lines: lines.value, next } };
		}
		case 'enigme': {
			if (!Array.isArray(raw.answers)) return { ok: false, error: 'Réponses illisibles.' };
			const answers = [...new Set(raw.answers.map((a) => cleanLine(a, QUEST_LIMITS.answer)).filter((a) => normalizeAnswer(a)))];
			if (!answers.length) return { ok: false, error: 'Donne au moins une réponse acceptée.' };
			if (answers.length > QUEST_LIMITS.answers) return { ok: false, error: `${QUEST_LIMITS.answers} réponses acceptées au plus.` };
			return { ok: true, value: { kind: 'enigme', answers, hint: cleanText(raw.hint, QUEST_LIMITS.hint), next } };
		}
		default:
			return { ok: false, error: 'Condition inconnue.' };
	}
}

export function parseLock(raw: unknown): Parsed<Lock | null> {
	if (raw === null || raw === undefined) return { ok: true, value: null };
	if (!isRecord(raw)) return { ok: false, error: 'Verrou illisible.' };
	const title = cleanLine(raw.title, QUEST_LIMITS.chapterTitle) || 'Événement collectif';
	const text = cleanText(raw.text, QUEST_LIMITS.lockText);
	const reward = raw.reward === null || raw.reward === undefined ? { ok: true as const, value: emptyReward() } : parseReward(raw.reward);
	if (!reward.ok) return reward;
	if (raw.kind === 'cartes') {
		const lines = readLines(raw.lines, 'target', QUEST_LIMITS.lockTarget, QUEST_LIMITS.lockLines);
		if (!lines.ok) return lines;
		if (!lines.value.length) return { ok: false, error: 'Ajoute au moins une ligne de cartes au verrou.' };
		return { ok: true, value: { kind: 'cartes', title, text, lines: lines.value, reward: reward.value } };
	}
	if (raw.kind === 'joueurs') {
		const count = readInt(raw.count, 1, QUEST_LIMITS.lockTarget, null);
		if (!count) return { ok: false, error: `De 1 à ${QUEST_LIMITS.lockTarget.toLocaleString('fr-FR')} joueurs.` };
		return { ok: true, value: { kind: 'joueurs', title, text, count, reward: reward.value } };
	}
	return { ok: false, error: 'Verrou inconnu.' };
}

/** Récompense d'étape : absente, ou celle de la boutique (vide = aucune). */
export function parseStepReward(raw: unknown): Parsed<ShopReward | null> {
	if (raw === null || raw === undefined) return { ok: true, value: null };
	const reward = parseReward(raw);
	if (!reward.ok) return reward;
	return { ok: true, value: isEmptyReward(reward.value) ? null : reward.value };
}

// ─── Vérification d'un chapitre ──────────────────────────────────────────

export interface StepShape {
	id: number;
	title: string;
	gate: Gate;
}

export interface ChapterIssue {
	stepId: number | null;
	/** Une erreur empêche la publication ; une alerte la laisse passer. */
	level: 'erreur' | 'alerte';
	message: string;
}

/**
 * Ce qui cloche dans le parcours d'un chapitre : pas d'étape de départ, une flèche vers une étape
 * absente, une étape qu'aucun chemin n'atteint, un cul-de-sac d'où aucune fin n'est atteignable.
 */
export function checkChapter(steps: StepShape[], startStepId: number | null): ChapterIssue[] {
	const issues: ChapterIssue[] = [];
	const byId = new Map(steps.map((s) => [s.id, s]));
	const name = (s: StepShape) => `« ${s.title || `Étape ${s.id}`} »`;
	if (!steps.length) return [{ stepId: null, level: 'erreur', message: 'Ce chapitre n’a aucune étape.' }];
	if (!startStepId || !byId.has(startStepId)) {
		issues.push({ stepId: null, level: 'erreur', message: 'Choisis l’étape par laquelle commence le chapitre.' });
	}
	for (const s of steps) {
		const targets = gateTargets(s.gate);
		if (targets.some((t) => t === null)) issues.push({ stepId: s.id, level: 'erreur', message: `${name(s)} ne dit pas vers quelle étape aller.` });
		if (targets.some((t) => t !== null && !byId.has(t))) issues.push({ stepId: s.id, level: 'erreur', message: `${name(s)} mène à une étape supprimée.` });
		if (targets.some((t) => t === s.id)) issues.push({ stepId: s.id, level: 'alerte', message: `${name(s)} renvoie sur elle-même.` });
	}
	if (!startStepId || !byId.has(startStepId)) return issues;

	const reach = new Set<number>([startStepId]);
	const queue = [startStepId];
	while (queue.length) {
		const s = byId.get(queue.shift() as number);
		if (!s) continue;
		for (const t of gateTargets(s.gate)) if (t !== null && byId.has(t) && !reach.has(t)) reach.add(t), queue.push(t);
	}
	for (const s of steps) if (!reach.has(s.id)) issues.push({ stepId: s.id, level: 'alerte', message: `${name(s)} n’est atteinte par aucun chemin.` });

	// Étapes d'où l'on peut atteindre une fin : on remonte les flèches depuis chaque fin.
	const ends = new Set(steps.filter((s) => s.gate.kind === 'fin').map((s) => s.id));
	if (![...reach].some((id) => ends.has(id))) {
		issues.push({ stepId: null, level: 'erreur', message: 'Aucun chemin ne mène à une fin de chapitre.' });
		return issues;
	}
	const canEnd = new Set(ends);
	let grew = true;
	while (grew) {
		grew = false;
		for (const s of steps) {
			if (canEnd.has(s.id)) continue;
			if (gateTargets(s.gate).some((t) => t !== null && canEnd.has(t))) canEnd.add(s.id), (grew = true);
		}
	}
	for (const id of reach) {
		const s = byId.get(id) as StepShape;
		if (!canEnd.has(id)) issues.push({ stepId: id, level: 'erreur', message: `${name(s)} est un cul-de-sac : aucune fin n’est atteignable après elle.` });
	}
	return issues;
}

// ─── Calendrier ──────────────────────────────────────────────────────────

export interface ChapterTiming {
	opensAt: Date | null;
}
export interface PreviousLock {
	hasLock: boolean;
	filledAt: Date | null;
}

/**
 * Un chapitre s'ouvre quand sa date est passée (s'il en a une) et que le verrou du chapitre
 * précédent est levé (s'il y en a un). Rien n'est planifié : tout se calcule à la lecture.
 */
export function chapterOpen(chapter: ChapterTiming, previous: PreviousLock | null, now: Date) {
	const dateOk = !chapter.opensAt || chapter.opensAt <= now;
	const lockOk = !previous || !previous.hasLock || previous.filledAt !== null;
	return { open: dateOk && lockOk, waitingDate: dateOk ? null : chapter.opensAt, waitingLock: !lockOk };
}

/**
 * Énigme : peut-on répondre maintenant ? `recent` : dates des mauvaises réponses de l'heure
 * écoulée (les plus anciennes d'abord). Rend l'instant où l'on pourra de nouveau répondre.
 */
export function riddleWait(recent: Date[], now: Date): Date | null {
	const hour = recent.filter((d) => now.getTime() - d.getTime() < 3_600_000);
	if (hour.length >= RIDDLE_PER_HOUR) return new Date(hour[hour.length - RIDDLE_PER_HOUR].getTime() + 3_600_000);
	const last = hour[hour.length - 1];
	if (last && now.getTime() - last.getTime() < RIDDLE_WAIT_MS) return new Date(last.getTime() + RIDDLE_WAIT_MS);
	return null;
}

// ─── Ce que voit un joueur ───────────────────────────────────────────────

/** Condition telle que le joueur la voit : jamais les réponses ni les étapes suivantes. */
export type GateView =
	| { kind: 'suite'; label: string }
	| { kind: 'choix'; options: string[] }
	| { kind: 'cartes'; label: string; lines: GateLine[] }
	| { kind: 'enigme'; hint: string }
	| { kind: 'fin'; label: string };

export function gateView(gate: Gate): GateView {
	switch (gate.kind) {
		case 'suite':
			return { kind: 'suite', label: gate.label };
		case 'choix':
			return { kind: 'choix', options: gate.options.map((o) => o.label) };
		case 'cartes':
			return { kind: 'cartes', label: gate.label, lines: gate.lines };
		case 'enigme':
			return { kind: 'enigme', hint: gate.hint };
		case 'fin':
			return { kind: 'fin', label: gate.label };
	}
}

export { emptyReward };
