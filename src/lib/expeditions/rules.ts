// Expéditions du jeu de cartes : des missions tirées au hasard, pour lesquelles le joueur envoie une
// équipe de cartes (5 par défaut). Chaque mission a des prérequis (« 2 cartes de lignée Pura »,
// « 1 Rare ou plus »…) qui rapportent des points, et un élément mis en avant qui rapporte des
// points par carte. Plus l'équipe marque de points, plus l'expédition est courte et plus elle
// rapporte de lots. Les cartes partent avec l'expédition : bloquées jusqu'au retour, puis rendues.
//
// Sans base de données : réglages du MJ, tirage des missions, score d'une équipe, durée, lots.
// Partagé entre l'espace MJ, la page des joueurs et le serveur ; testé dans rules.test.ts.

import { isRecord, matchesCriteria, readInt, type CardCriteria, type CopyFacts, type Parsed } from '$lib/cards/criteria';
import { emptyReward, isEmptyReward, parseReward, type ShopReward } from '$lib/cards/shop';
import { CARD_TYPE_KEYS, type CardType } from '$lib/cards/types';
import { DRAGONS, type Dragon } from '$lib/game/labels';
import { cleanLine, cleanText, isSitePath } from '$lib/quests/types';

// ─── Réglages du MJ ──────────────────────────────────────────────────────

export interface Destination {
	name: string;
	text: string;
	image: string | null;
}

export interface Lot {
	/** Nom affiché au joueur (« Coffre de contrebandier »). */
	name: string;
	/** Poids de tirage : un lot de poids 10 sort deux fois plus souvent qu'un lot de poids 5. */
	weight: number;
	reward: ShopReward;
}

export interface ExpeditionConfig {
	/** Expéditions proposées aux joueurs. */
	enabled: boolean;
	/** Cartes par équipe. */
	slots: number;
	/** Missions proposées à chaque joueur en même temps. */
	offers: number;
	/** Heures avant que les missions non choisies soient remplacées. */
	refreshHours: number;
	/** Expéditions en cours en même temps, par joueur. */
	simultaneous: number;
	/** Durée d'une expédition parfaite et d'une expédition sans aucun prérequis, en minutes. */
	minMinutes: number;
	maxMinutes: number;
	/** Prérequis par mission. */
	objectivesMin: number;
	objectivesMax: number;
	/** Points par carte de l'élément mis en avant. */
	bonusPoints: number;
	/** Lots tirés au retour : `drawsMin` pour 0 %, `drawsMax` pour 100 %. */
	drawsMin: number;
	drawsMax: number;
	destinations: Destination[];
	lots: Lot[];
}

export const EXPEDITION_LIMITS = {
	slots: [1, 10],
	offers: [1, 6],
	refreshHours: [1, 24 * 14],
	simultaneous: [1, 5],
	minutes: [1, 60 * 24 * 14],
	objectives: [1, 5],
	bonusPoints: [0, 100],
	draws: [0, 10],
	destinations: 60,
	destinationName: 80,
	destinationText: 2000,
	lots: 40,
	lotName: 80,
	weight: [1, 1000]
} as const;

/** Lieux proposés tant que le MJ n'en a pas écrit : les terres du continent. */
export const DEFAULT_DESTINATIONS: Destination[] = [
	{ name: 'Les terres d’Augeaime', text: 'Les montagnes enneigées du Nord cachent plus d’un passage oublié.', image: null },
	{ name: 'Les plaines de Saxifra', text: 'Des troupeaux de chapardeurs rôdent autour des caravanes.', image: null },
	{ name: 'La région de Mudan', text: 'La terre y est grasse, et la boue garde la trace de tout ce qui passe.', image: null },
	{ name: 'Les cités d’Irisia', text: 'On y échange plus de secrets que de marchandises.', image: null },
	{ name: 'Les forêts d’Edenia', text: 'Les habitants de la forêt n’aiment pas qu’on cueille sans demander.', image: null },
	{ name: 'Les côtes d’Amari', text: 'Les marées y découvrent, une fois par saison, des ruines englouties.', image: null },
	{ name: 'Les hauteurs de Céleste', text: 'Si près du ciel que les nuages y ont des noms.', image: null }
];

export const defaultConfig = (): ExpeditionConfig => ({
	enabled: false,
	slots: 5,
	offers: 3,
	refreshHours: 24,
	simultaneous: 1,
	minMinutes: 120,
	maxMinutes: 720,
	objectivesMin: 2,
	objectivesMax: 3,
	bonusPoints: 5,
	drawsMin: 1,
	drawsMax: 3,
	destinations: [],
	lots: [{ name: 'Bourse de fragments', weight: 10, reward: { ...emptyReward(), points: 10 } }]
});

const clampInt = (v: unknown, [min, max]: readonly [number, number], fallback: number) => {
	const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : typeof v === 'string' && v.trim() !== '' ? Math.round(Number(v)) : NaN;
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/**
 * Relit des réglages (base ou formulaire du MJ). Les nombres hors limites sont ramenés dans les
 * limites ; un lot ou un lieu illisible est refusé avec un message.
 */
export function parseConfig(raw: unknown): Parsed<ExpeditionConfig> {
	const d = defaultConfig();
	if (!isRecord(raw)) return { ok: true, value: d };
	const L = EXPEDITION_LIMITS;
	const c: ExpeditionConfig = {
		enabled: raw.enabled === true,
		slots: clampInt(raw.slots, L.slots, d.slots),
		offers: clampInt(raw.offers, L.offers, d.offers),
		refreshHours: clampInt(raw.refreshHours, L.refreshHours, d.refreshHours),
		simultaneous: clampInt(raw.simultaneous, L.simultaneous, d.simultaneous),
		minMinutes: clampInt(raw.minMinutes, L.minutes, d.minMinutes),
		maxMinutes: clampInt(raw.maxMinutes, L.minutes, d.maxMinutes),
		objectivesMin: clampInt(raw.objectivesMin, L.objectives, d.objectivesMin),
		objectivesMax: clampInt(raw.objectivesMax, L.objectives, d.objectivesMax),
		bonusPoints: clampInt(raw.bonusPoints, L.bonusPoints, d.bonusPoints),
		drawsMin: clampInt(raw.drawsMin, L.draws, d.drawsMin),
		drawsMax: clampInt(raw.drawsMax, L.draws, d.drawsMax),
		destinations: [],
		lots: []
	};
	if (c.maxMinutes < c.minMinutes) [c.minMinutes, c.maxMinutes] = [c.maxMinutes, c.minMinutes];
	if (c.objectivesMax < c.objectivesMin) [c.objectivesMin, c.objectivesMax] = [c.objectivesMax, c.objectivesMin];
	if (c.drawsMax < c.drawsMin) [c.drawsMin, c.drawsMax] = [c.drawsMax, c.drawsMin];

	const destinations = Array.isArray(raw.destinations) ? raw.destinations : [];
	if (destinations.length > L.destinations) return { ok: false, error: `${L.destinations} lieux au plus.` };
	for (const item of destinations) {
		if (!isRecord(item)) return { ok: false, error: 'Lieu illisible.' };
		const name = cleanLine(item.name, L.destinationName);
		if (!name) return { ok: false, error: 'Chaque lieu a besoin d’un nom.' };
		const image = item.image ? item.image : null;
		if (image !== null && !isSitePath(image)) return { ok: false, error: `Image du lieu « ${name} » illisible.` };
		c.destinations.push({ name, text: cleanText(item.text, L.destinationText), image });
	}

	const lots = Array.isArray(raw.lots) ? raw.lots : raw.lots === undefined ? d.lots : [];
	if (lots.length > L.lots) return { ok: false, error: `${L.lots} lots au plus.` };
	for (const item of lots) {
		if (!isRecord(item)) return { ok: false, error: 'Lot illisible.' };
		const name = cleanLine(item.name, L.lotName) || 'Lot';
		const reward = parseReward(item.reward);
		if (!reward.ok) return { ok: false, error: `« ${name} » : ${reward.error}` };
		if (isEmptyReward(reward.value)) return { ok: false, error: `« ${name} » ne donne rien.` };
		c.lots.push({ name, weight: clampInt(item.weight, L.weight, 10), reward: reward.value });
	}
	return { ok: true, value: c };
}

// ─── Missions ────────────────────────────────────────────────────────────

export interface Objective {
	/** Ce que les cartes doivent être. */
	criteria: CardCriteria;
	/** Combien de cartes de l'équipe doivent y répondre. */
	count: number;
	points: number;
}

/** Mission telle qu'elle est tirée, puis gardée avec l'expédition (les réglages peuvent changer ensuite). */
export interface Mission {
	name: string;
	text: string;
	image: string | null;
	slots: number;
	objectives: Objective[];
	/** Élément mis en avant : points par carte de cette lignée. */
	bonus: { lineage: Dragon; points: number } | null;
	minMinutes: number;
	maxMinutes: number;
	drawsMin: number;
	drawsMax: number;
}

/** Cartes déjà tirées par les joueurs : les missions ne demandent que ce qui est connu (aucune révélation). */
export interface Catalog {
	/** Lignées portées par au moins une carte déjà tirée (avec le nombre de cartes). */
	lineages: Partial<Record<Dragon, number>>;
	types: Partial<Record<CardType, number>>;
	/** Plus haute rareté (hors Unique) déjà tirée. */
	maxRarity: number;
}

export type Rng = () => number;

const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length) % list.length];
const randInt = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));

function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
	const a = [...list];
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

const blank = (): CardCriteria => ({ templateId: null, setId: null, rarity: null, rarityUp: false, wear: null, wearUp: false });

type ObjectiveKind = 'lignee' | 'type' | 'rarete' | 'usee' | 'neuve';

/** Un prérequis d'une sorte donnée, ou null si le catalogue ne le permet pas. */
function makeObjective(rng: Rng, kind: ObjectiveKind, slots: number, catalog: Catalog, avoid: Set<string>): Objective | null {
	const maxCount = Math.max(1, Math.min(3, slots - 1));
	switch (kind) {
		case 'lignee': {
			const options = (Object.keys(catalog.lineages) as Dragon[]).filter((l) => !avoid.has(l));
			if (!options.length) return null;
			const lineage = pick(rng, options);
			avoid.add(lineage);
			const count = randInt(rng, 1, Math.min(maxCount, catalog.lineages[lineage] ?? 1, 3));
			return { criteria: { ...blank(), lineage }, count, points: 10 * count };
		}
		case 'type': {
			const options = (Object.keys(catalog.types) as CardType[]).filter((t) => CARD_TYPE_KEYS.includes(t));
			if (!options.length) return null;
			const type = pick(rng, options);
			const count = randInt(rng, 1, Math.min(maxCount, catalog.types[type] ?? 1));
			return { criteria: { ...blank(), type }, count, points: 8 * count };
		}
		case 'rarete': {
			if (catalog.maxRarity < 2) return null;
			const rarity = randInt(rng, 2, Math.min(4, catalog.maxRarity));
			const count = rarity >= 4 ? 1 : randInt(rng, 1, Math.min(2, maxCount));
			return { criteria: { ...blank(), rarity, rarityUp: true }, count, points: (rarity * 5) * count };
		}
		case 'usee': {
			const count = randInt(rng, 1, Math.min(2, maxCount));
			return { criteria: { ...blank(), wearMin: 0.45 }, count, points: 12 * count };
		}
		case 'neuve': {
			return { criteria: { ...blank(), wearMax: 0.15 }, count: 1, points: 15 };
		}
	}
}

/** Tire une mission au hasard (lieu, prérequis, élément mis en avant). */
export function generateMission(rng: Rng, config: ExpeditionConfig, catalog: Catalog): Mission {
	const place = pick(rng, config.destinations.length ? config.destinations : DEFAULT_DESTINATIONS);
	const wanted = randInt(rng, config.objectivesMin, config.objectivesMax);
	const kinds = shuffle<ObjectiveKind>(rng, ['lignee', 'type', 'rarete', 'usee', 'neuve', 'lignee']);
	const objectives: Objective[] = [];
	const avoid = new Set<string>();
	let wear = false;
	for (const kind of kinds) {
		if (objectives.length >= wanted) break;
		// Une seule exigence d'usure par mission : « usée » et « neuve » se contrediraient.
		if ((kind === 'usee' || kind === 'neuve') && wear) continue;
		const o = makeObjective(rng, kind, config.slots, catalog, avoid);
		if (!o) continue;
		if (kind === 'usee' || kind === 'neuve') wear = true;
		objectives.push(o);
	}
	const lineages = (Object.keys(catalog.lineages) as Dragon[]).filter((l) => !avoid.has(l));
	const bonusLineage = lineages.length ? pick(rng, lineages) : Object.keys(catalog.lineages).length ? pick(rng, Object.keys(catalog.lineages) as Dragon[]) : null;
	return {
		name: place.name,
		text: place.text,
		image: place.image,
		slots: config.slots,
		objectives,
		bonus: bonusLineage && config.bonusPoints > 0 ? { lineage: bonusLineage, points: config.bonusPoints } : null,
		minMinutes: config.minMinutes,
		maxMinutes: config.maxMinutes,
		drawsMin: config.drawsMin,
		drawsMax: config.drawsMax
	};
}

/** Relit une mission gardée en base ; null si elle est illisible. */
export function readMission(raw: unknown): Mission | null {
	if (!isRecord(raw) || !Array.isArray(raw.objectives)) return null;
	const n = (v: unknown, min: number, max: number, d: number) => readInt(v, min, max, d) ?? d;
	const bonus = isRecord(raw.bonus) && typeof raw.bonus.lineage === 'string' && (DRAGONS as readonly string[]).includes(raw.bonus.lineage) ? { lineage: raw.bonus.lineage as Dragon, points: n(raw.bonus.points, 0, 100, 0) } : null;
	return {
		name: cleanLine(raw.name, 120) || 'Expédition',
		text: cleanText(raw.text, 2000),
		image: isSitePath(raw.image) ? raw.image : null,
		slots: n(raw.slots, 1, 10, 5),
		objectives: raw.objectives.filter(isRecord).map((o) => ({
			criteria: { ...blank(), ...(isRecord(o.criteria) ? o.criteria : {}) } as CardCriteria,
			count: n(o.count, 1, 10, 1),
			points: n(o.points, 0, 1000, 0)
		})),
		bonus,
		minMinutes: n(raw.minMinutes, 1, 60 * 24 * 14, 120),
		maxMinutes: n(raw.maxMinutes, 1, 60 * 24 * 14, 720),
		drawsMin: n(raw.drawsMin, 0, 10, 1),
		drawsMax: n(raw.drawsMax, 0, 10, 3)
	};
}

// ─── Score d'une équipe ──────────────────────────────────────────────────

export interface TeamScore {
	objectives: { have: number; met: boolean; points: number }[];
	/** Cartes de l'élément mis en avant. */
	bonusCards: number;
	points: number;
	max: number;
	/** De 0 à 1. */
	ratio: number;
	minutes: number;
	draws: number;
}

/** Points maximum d'une mission : tous les prérequis, et toute l'équipe de l'élément mis en avant. */
export function maxPoints(m: Mission): number {
	return m.objectives.reduce((s, o) => s + o.points, 0) + (m.bonus ? m.bonus.points * m.slots : 0);
}

/** Durée d'une expédition selon son score : la durée maximale à 0 %, la minimale à 100 %. */
export function minutesFor(m: Mission, ratio: number): number {
	const r = Math.min(1, Math.max(0, ratio));
	return Math.round(m.maxMinutes - (m.maxMinutes - m.minMinutes) * r);
}

/** Lots tirés au retour : de `drawsMin` à 0 % à `drawsMax` à 100 %. */
export function drawsFor(m: Mission, ratio: number): number {
	const r = Math.min(1, Math.max(0, ratio));
	return m.drawsMin + Math.floor((m.drawsMax - m.drawsMin) * r + 1e-9);
}

/** Score d'une équipe : chaque prérequis compte toutes les cartes de l'équipe, indépendamment. */
export function scoreTeam(m: Mission, team: CopyFacts[]): TeamScore {
	const objectives = m.objectives.map((o) => {
		const have = team.filter((c) => matchesCriteria(o.criteria, c)).length;
		const met = have >= o.count;
		return { have, met, points: met ? o.points : 0 };
	});
	const bonusCards = m.bonus ? team.filter((c) => c.lineages?.includes(m.bonus!.lineage)).length : 0;
	const points = objectives.reduce((s, o) => s + o.points, 0) + (m.bonus ? m.bonus.points * bonusCards : 0);
	const max = maxPoints(m);
	const ratio = max ? Math.min(1, points / max) : 1;
	return { objectives, bonusCards, points, max, ratio, minutes: minutesFor(m, ratio), draws: drawsFor(m, ratio) };
}

/**
 * Équipe proposée d'office : on ajoute à chaque tour la carte qui fait gagner le plus de points
 * (à égalité, la plus usée, pour garder les belles cartes à l'abri).
 */
export function suggestTeam(m: Mission, copies: CopyFacts[]): number[] {
	const team: CopyFacts[] = [];
	const left = [...copies];
	while (team.length < m.slots && left.length) {
		let best = -1;
		let bestPoints = -1;
		for (let i = 0; i < left.length; i++) {
			const p = scoreTeam(m, [...team, left[i]]).points;
			if (p > bestPoints || (p === bestPoints && best >= 0 && left[i].wear > left[best].wear)) {
				best = i;
				bestPoints = p;
			}
		}
		team.push(left.splice(best, 1)[0]);
	}
	return team.map((c) => c.id);
}

// ─── Lots ────────────────────────────────────────────────────────────────

/** Tire `count` lots (avec remise), selon leur poids. Rend les rangs des lots tirés. */
export function drawLots(rng: Rng, lots: Lot[], count: number): number[] {
	const total = lots.reduce((s, l) => s + l.weight, 0);
	if (!total || count <= 0) return [];
	const out: number[] = [];
	for (let k = 0; k < count; k++) {
		let x = rng() * total;
		let chosen = lots.length - 1;
		for (let i = 0; i < lots.length; i++) {
			x -= lots[i].weight;
			if (x < 0) {
				chosen = i;
				break;
			}
		}
		out.push(chosen);
	}
	return out;
}

/** Récompenses réunies en une seule (pour les donner en une fois). */
export function mergeRewards(list: ShopReward[]): ShopReward {
	const out = emptyReward();
	for (const r of list) {
		out.points += r.points;
		out.boosters += r.boosters;
		for (const h of r.held) {
			const same = out.held.find((x) => x.setId === h.setId);
			if (same) same.count += h.count;
			else out.held.push({ ...h });
		}
		out.cards.push(...r.cards.map((c) => ({ ...c })));
	}
	return out;
}

/** « 2 h 30 », « 45 min », « 3 j 4 h » */
export function formatMinutes(total: number): string {
	const m = Math.max(0, Math.round(total));
	const d = Math.floor(m / 1440);
	const h = Math.floor((m % 1440) / 60);
	const min = m % 60;
	if (d) return h ? `${d} j ${h} h` : `${d} j`;
	if (h) return min ? `${h} h ${String(min).padStart(2, '0')}` : `${h} h`;
	return `${min} min`;
}
