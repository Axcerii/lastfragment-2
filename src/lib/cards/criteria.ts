// Ce qu'une carte doit être pour convenir à une demande : une ligne du prix en boutique, une
// mission de quête, un verrou collectif. Sans base de données ; partagé entre l'espace MJ, les
// pages des joueurs et le serveur, testé dans criteria.test.ts et shop.test.ts.
//
// Les critères d'origine (carte précise, série, rareté, état d'usure) servent à la boutique depuis
// le début. Les quêtes en ajoutent de plus précis (type, lignée, usure exacte, n° de série) : ils
// sont facultatifs et absents des offres déjà enregistrées, qui se relisent donc à l'identique.

import { isDragon, type Dragon } from '$lib/game/labels';
import { CARD_TYPES, FACE_LIMITS, isCardType, RARITIES, WEAR_TIERS, wearTier, type CardType } from './types';

export type WearKey = (typeof WEAR_TIERS)[number]['key'];
export const WEAR_KEYS = WEAR_TIERS.map((t) => t.key) as WearKey[];

export function isWearKey(value: unknown): value is WearKey {
	return typeof value === 'string' && (WEAR_KEYS as string[]).includes(value);
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const ID_MAX = 999_999_999;
export const SERIAL_MAX = 999_999;

/** Entier de `min` à `max` ; vide ou absent : `empty`. Toute autre valeur est refusée (undefined). */
export function readInt(v: unknown, min: number, max: number, empty: number | null): number | null | undefined {
	if (v === null || v === undefined || v === '') return empty;
	return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
}

/** Usure exacte de 0 à 1 ; vide ou absente : null. Toute autre valeur est refusée (undefined). */
function readWear(v: unknown): number | null | undefined {
	if (v === null || v === undefined || v === '') return null;
	return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? Math.round(v * 1e6) / 1e6 : undefined;
}

/** Ce qu'une carte doit être pour convenir ; un critère vide accepte tout. */
export interface CardCriteria {
	/** Une carte précise (son modèle). Les autres critères s'y ajoutent (son état, par exemple). */
	templateId: number | null;
	/** Série (« arc ») de la carte. */
	setId: number | null;
	rarity: number | null;
	/** Cette rareté ou plus rare. */
	rarityUp: boolean;
	wear: WearKey | null;
	/** Cet état ou en meilleur état (moins usée). */
	wearUp: boolean;
	/** Type de carte (personnage, monstre…). Quêtes. */
	type?: CardType | null;
	/** Lignée de dragon que la carte doit porter, parmi celles de sa descendance. Quêtes. */
	lineage?: Dragon | null;
	/** Usure exacte, bornes comprises (« usée à 0,90 ou plus »). Quêtes. */
	wearMin?: number | null;
	wearMax?: number | null;
	/** Numéro d'exemplaire au plus (« un des dix premiers »). Quêtes. */
	serialMax?: number | null;
	/**
	 * Une ligne du verso de la carte (« Pays : Augeaime »). Le libellé doit être le même, la valeur
	 * doit contenir celle demandée ; ni les majuscules ni les accents ne comptent. Quêtes.
	 */
	fact?: { label: string; value: string } | null;
}

/** Libellé ou valeur d'une ligne du verso, comparable : sans majuscules, accents, ni « : » final. */
export function factKey(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[\s:]+$/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

const factText = (v: unknown, max: number) =>
	String(v ?? '')
		.replace(/[\u0000-\u001f\u007f]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, max);

export const emptyCriteria = (): CardCriteria => ({
	templateId: null,
	setId: null,
	rarity: null,
	rarityUp: false,
	wear: null,
	wearUp: false
});

/**
 * Lit des critères. `extended` accepte aussi ceux des quêtes ; sans lui (boutique), ils sont
 * ignorés, et la sortie reste celle des offres d'origine.
 */
export function readCriteria(raw: Record<string, unknown>, extended = false): CardCriteria | string {
	const templateId = readInt(raw.templateId, 1, ID_MAX, null);
	const setId = readInt(raw.setId, 1, ID_MAX, null);
	const rarity = readInt(raw.rarity, 1, RARITIES.length, null);
	if (templateId === undefined || setId === undefined) return 'Carte ou série inconnue.';
	if (rarity === undefined) return 'Rareté inconnue.';
	const wear = raw.wear === null || raw.wear === undefined || raw.wear === '' ? null : raw.wear;
	if (wear !== null && !isWearKey(wear)) return 'État d’usure inconnu.';
	const base: CardCriteria = {
		templateId,
		setId,
		rarity,
		rarityUp: rarity !== null && raw.rarityUp === true,
		wear,
		wearUp: wear !== null && raw.wearUp === true
	};
	if (!extended) return base;

	const type = raw.type === null || raw.type === undefined || raw.type === '' ? null : raw.type;
	if (type !== null && !isCardType(type)) return 'Type de carte inconnu.';
	const lineage = raw.lineage === null || raw.lineage === undefined || raw.lineage === '' ? null : raw.lineage;
	if (lineage !== null && (typeof lineage !== 'string' || !isDragon(lineage))) return 'Lignée inconnue.';
	const wearMin = readWear(raw.wearMin);
	const wearMax = readWear(raw.wearMax);
	if (wearMin === undefined || wearMax === undefined) return 'L’usure va de 0 à 1.';
	if (wearMin !== null && wearMax !== null && wearMin > wearMax) return 'L’usure minimale dépasse l’usure maximale.';
	const serialMax = readInt(raw.serialMax, 1, SERIAL_MAX, null);
	if (serialMax === undefined) return `Numéro d’exemplaire de 1 à ${SERIAL_MAX}.`;
	let fact: { label: string; value: string } | null = null;
	if (raw.fact !== null && raw.fact !== undefined) {
		if (!isRecord(raw.fact)) return 'Ligne du verso illisible.';
		const label = factText(raw.fact.label, FACE_LIMITS.factLabel);
		const value = factText(raw.fact.value, FACE_LIMITS.factValue);
		if (label || value) {
			if (!label || !value) return 'Une ligne du verso demande un libellé et une valeur (« Pays » et « Augeaime »).';
			fact = { label, value };
		}
	}

	const out: CardCriteria = { ...base };
	if (type) out.type = type;
	if (lineage) out.lineage = lineage;
	if (wearMin !== null) out.wearMin = wearMin;
	if (wearMax !== null) out.wearMax = wearMax;
	if (serialMax !== null) out.serialMax = serialMax;
	if (fact) out.fact = fact;
	return out;
}

// ─── Cartes qui conviennent ──────────────────────────────────────────────

/** Ce qu'il faut savoir d'un exemplaire pour le comparer aux critères. */
export interface CopyFacts {
	id: number;
	templateId: number;
	setId: number | null;
	rarity: number;
	wear: number;
	pinned?: boolean;
	/** Utiles aux critères des quêtes ; une carte qui ne les donne pas ne leur convient pas. */
	type?: CardType;
	lineages?: readonly string[];
	serial?: number;
	/** Lignes du verso (« Pays : Augeaime »). */
	facts?: readonly { label: string; value: string }[];
}

const tierIndex = (wear: number) => WEAR_TIERS.indexOf(wearTier(wear));

export function matchesCriteria(c: CardCriteria, copy: CopyFacts): boolean {
	if (c.templateId !== null && copy.templateId !== c.templateId) return false;
	if (c.setId !== null && copy.setId !== c.setId) return false;
	if (c.rarity !== null && (c.rarityUp ? copy.rarity < c.rarity : copy.rarity !== c.rarity)) return false;
	if (c.wear !== null) {
		const target = WEAR_KEYS.indexOf(c.wear);
		const tier = tierIndex(copy.wear);
		if (c.wearUp ? tier > target : tier !== target) return false;
	}
	if (c.type && copy.type !== c.type) return false;
	if (c.lineage && !copy.lineages?.includes(c.lineage)) return false;
	if (c.wearMin !== undefined && c.wearMin !== null && copy.wear < c.wearMin) return false;
	if (c.wearMax !== undefined && c.wearMax !== null && copy.wear > c.wearMax) return false;
	if (c.serialMax && (copy.serial === undefined || copy.serial > c.serialMax)) return false;
	if (c.fact) {
		const label = factKey(c.fact.label);
		const value = factKey(c.fact.value);
		if (!copy.facts?.some((f) => factKey(f.label) === label && factKey(f.value).includes(value))) return false;
	}
	return true;
}

/** Ordre de service des lignes : les plus exigeantes d'abord, pour qu'une ligne large ne prenne pas leur carte. */
function strictness(c: CardCriteria): number {
	return (
		(c.templateId ? 8 : 0) +
		(c.setId ? 2 : 0) +
		(c.rarity ? (c.rarityUp ? 1 : 2) : 0) +
		(c.wear ? (c.wearUp ? 1 : 2) : 0) +
		(c.type ? 2 : 0) +
		(c.lineage ? 2 : 0) +
		(c.wearMin != null || c.wearMax != null ? 2 : 0) +
		(c.serialMax ? 3 : 0) +
		(c.fact ? 3 : 0)
	);
}

/**
 * Composition automatique des équipes d'expédition et des cartes montrées aux quêtes (étapes et
 * verrous) : bouton « Composer pour moi » et cartes pré-cochées à l'ouverture. Coupée le
 * 30/11/2026 pour que les joueurs forment eux-mêmes leur composition ; le code reste, il suffit
 * de repasser à `true`. La boutique n'est pas concernée.
 */
export const AUTO_COMPOSE = false;

/**
 * Cartes proposées d'office pour chaque ligne (le joueur peut changer). On propose d'abord les
 * doubles en gardant le meilleur exemplaire de chaque carte, puis les plus usées ; une carte en
 * vitrine passe en dernier. Une ligne qui ne peut pas être remplie reçoit ce qu'il y a.
 * `excluded` : exemplaires qui ne peuvent pas servir (déjà montrés pour cette étape, par exemple).
 */
export function suggestCards(lines: (CardCriteria & { count: number })[], copies: CopyFacts[], excluded: ReadonlySet<number> = new Set()): number[][] {
	const best = new Map<number, CopyFacts>();
	for (const copy of copies) {
		const kept = best.get(copy.templateId);
		if (!kept || copy.wear < kept.wear || (copy.wear === kept.wear && copy.id < kept.id)) best.set(copy.templateId, copy);
	}
	const score = (c: CopyFacts) => [c.pinned ? 1 : 0, best.get(c.templateId)?.id === c.id ? 1 : 0, -c.wear, -c.id];
	const sorted = [...copies].sort((a, b) => {
		const [x, y] = [score(a), score(b)];
		for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
		return 0;
	});

	const taken = new Set<number>(excluded);
	const picks: number[][] = lines.map(() => []);
	const order = lines.map((_, i) => i).sort((a, b) => strictness(lines[b]) - strictness(lines[a]) || a - b);
	for (const i of order) {
		for (const copy of sorted) {
			if (picks[i].length >= lines[i].count) break;
			if (!taken.has(copy.id) && matchesCriteria(lines[i], copy)) {
				taken.add(copy.id);
				picks[i].push(copy.id);
			}
		}
	}
	return picks;
}

/**
 * Vérifie les cartes choisies par le joueur : une liste par ligne, le bon nombre, chaque carte à
 * lui, une seule fois, et qui convient à sa ligne. `verb` nomme le geste dans les messages.
 */
export function checkPicks(
	lines: (CardCriteria & { count: number })[],
	raw: unknown,
	mine: Map<number, CopyFacts>,
	verb: 'céder' | 'montrer' = 'céder'
): Parsed<number[][]> {
	if (lines.length === 0) return { ok: true, value: [] };
	if (!Array.isArray(raw) || raw.length !== lines.length) return { ok: false, error: `Choisis les cartes à ${verb}.` };
	const seen = new Set<number>();
	const picks: number[][] = [];
	for (let i = 0; i < lines.length; i++) {
		const list = raw[i];
		if (!Array.isArray(list)) return { ok: false, error: `Choisis les cartes à ${verb}.` };
		if (list.length !== lines[i].count) {
			return { ok: false, error: `Il faut exactement ${lines[i].count} carte${lines[i].count > 1 ? 's' : ''} pour la ligne ${i + 1}.` };
		}
		const ids: number[] = [];
		for (const id of list) {
			if (typeof id !== 'number' || !Number.isInteger(id) || seen.has(id)) return { ok: false, error: 'Une carte est choisie deux fois.' };
			const copy = mine.get(id);
			if (!copy) return { ok: false, error: 'Une des cartes choisies ne t’appartient plus : recharge la page.' };
			if (!matchesCriteria(lines[i], copy)) return { ok: false, error: `Une carte ne convient pas à la ligne ${i + 1}.` };
			seen.add(id);
			ids.push(id);
		}
		picks.push(ids);
	}
	return { ok: true, value: picks };
}

// ─── Textes ──────────────────────────────────────────────────────────────

export interface CriteriaNames {
	template: (id: number) => string | undefined;
	set: (id: number) => string | undefined;
}

const RARITY_PLURAL = ['Communes', 'Singulières', 'Rares', 'Légendaires', 'Uniques'];
const TYPE_PLURAL: Record<CardType, string> = {
	personnage: 'Personnages',
	monstre: 'Monstres',
	arme: 'Armes',
	objet: 'Objets',
	lieu: 'Lieux',
	dragon: 'Dragons',
	evenement: 'Événements'
};
export const wearLabel = (key: WearKey) => WEAR_TIERS.find((t) => t.key === key)?.label ?? key;

/** « 0,90 », « 0,123456 » : au moins deux décimales, au plus six, sans zéros inutiles. */
export function formatWearBound(w: number): string {
	const text = w.toFixed(6).replace(/0+$/, '');
	const [int, dec = ''] = text.split('.');
	return `${int},${dec.padEnd(2, '0')}`;
}

/** « usure ≥ 0,90 », « usure ≤ 0,05 », « usure de 0,10 à 0,20 » */
export function wearRangeLabel(min: number | null | undefined, max: number | null | undefined): string | null {
	const lo = min ?? null;
	const hi = max ?? null;
	if (lo === null && hi === null) return null;
	if (lo !== null && hi !== null) return lo === hi ? `usure ${formatWearBound(lo)}` : `usure de ${formatWearBound(lo)} à ${formatWearBound(hi)}`;
	return lo !== null ? `usure ≥ ${formatWearBound(lo)}` : `usure ≤ ${formatWearBound(hi as number)}`;
}

/** « Rare ou plus », « Personnage », « Goliath », « Arc 1 », « usure ≥ 0,90 » : un morceau par critère. */
export function criteriaParts(c: CardCriteria, names: CriteriaNames, plural = false): string[] {
	const parts: string[] = [];
	if (c.templateId) parts.push(names.template(c.templateId) ?? `Carte n°${c.templateId}`);
	if (c.rarity) {
		const label = plural ? RARITY_PLURAL[c.rarity - 1] : RARITIES[c.rarity - 1];
		parts.push(c.rarityUp && c.rarity < RARITIES.length ? `${label} ou plus` : label);
	}
	if (c.type) parts.push(plural ? TYPE_PLURAL[c.type] : CARD_TYPES[c.type].label);
	if (c.lineage) parts.push(`lignée ${c.lineage}`);
	if (c.setId) parts.push(names.set(c.setId) ?? 'Série supprimée');
	if (c.wear) parts.push(c.wearUp && c.wear !== 'neuve' ? `${wearLabel(c.wear)} ou mieux` : wearLabel(c.wear));
	const range = wearRangeLabel(c.wearMin, c.wearMax);
	if (range) parts.push(range);
	if (c.serialMax) parts.push(c.serialMax === 1 ? 'exemplaire n°1' : `exemplaire n°${c.serialMax} ou moins`);
	if (c.fact) parts.push(`« ${c.fact.label} : ${c.fact.value} » au verso`);
	return parts;
}

/** « 2 cartes · Rares ou plus · Arc 1 » */
export function criteriaLineLabel(line: CardCriteria & { count: number }, names: CriteriaNames): string {
	const parts = criteriaParts(line, names, line.count > 1);
	const head = line.templateId ? `${line.count} ×` : `${line.count} carte${line.count > 1 ? 's' : ''}`;
	return parts.length ? `${head} ${parts.join(' · ')}` : `${head} au choix`;
}
