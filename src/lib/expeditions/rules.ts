// Expéditions du jeu de cartes. Le MJ écrit des missions (« Chasse aux ours ») : un pays, un texte,
// une équipe découpée en emplacements (libres, ou réservés à certaines cartes : « emplacements 1 à
// 3 : Métier : Chasseur »), des prérequis qui rapportent des points, un élément mis en avant, une
// durée et un butin. Chaque joueur reçoit quelques missions tirées parmi celles qui sont publiées.
// Plus l'équipe marque de points, plus l'expédition est courte et plus elle rapporte de lots. Les
// cartes partent avec l'expédition : bloquées jusqu'au retour, puis rendues.
//
// Sans base de données : réglages, lecture des missions, tirage, placement des cartes, score,
// durée, lots. Partagé entre l'espace MJ, la page des joueurs et le serveur ; testé dans rules.test.ts.

import { isRecord, matchesCriteria, readCriteria, readInt, type CardCriteria, type CopyFacts, type Parsed } from '$lib/cards/criteria';
import { emptyReward, isEmptyReward, parseReward, type ShopReward } from '$lib/cards/shop';
import { CARD_TYPE_KEYS, type CardType } from '$lib/cards/types';
import { DRAGONS, type Dragon } from '$lib/game/labels';
import { cleanLine, cleanText, isSitePath } from '$lib/quests/types';

// ─── Pays ────────────────────────────────────────────────────────────────

/** Pays d'Arthera, dans l'ordre de la carte. La clé est aussi le nom de l'emblème (/icones/pays/<clé>.svg). */
export const COUNTRIES = ['Augeaime', 'Saxifra', 'Mudan', 'Irisia', 'Edenia', 'Amari', 'Celeste'] as const;
export type Country = (typeof COUNTRIES)[number];

export const COUNTRY_LABELS: Record<Country, string> = {
	Augeaime: 'Augeaime',
	Saxifra: 'Saxifra',
	Mudan: 'Mudan',
	Irisia: 'Irisia',
	Edenia: 'Edenia',
	Amari: 'Amari',
	Celeste: 'Céleste'
};

export const isCountry = (v: unknown): v is Country => typeof v === 'string' && (COUNTRIES as readonly string[]).includes(v);

// ─── Réglages généraux ───────────────────────────────────────────────────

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
	/** Missions proposées à chaque joueur en même temps. */
	offers: number;
	/** Heures avant que les missions non choisies soient remplacées. */
	refreshHours: number;
	/** Expéditions en cours en même temps, par joueur. */
	simultaneous: number;
	/** Table de lots générale, pour les missions qui n'ont pas de butin propre. */
	lots: Lot[];
}

export const EXPEDITION_LIMITS = {
	offers: [1, 6],
	refreshHours: [1, 24 * 14],
	simultaneous: [1, 5],
	lots: 40,
	lotName: 80,
	weight: [1, 1000],
	// Missions
	name: 120,
	text: 2000,
	slots: [1, 10],
	groups: 6,
	objectives: 6,
	randomObjectives: [0, 5],
	points: [0, 1000],
	bonusPoints: [1, 100],
	minutes: [1, 60 * 24 * 14],
	draws: [0, 10],
	frequency: [1, 10],
	missions: 300
} as const;

export const defaultConfig = (): ExpeditionConfig => ({
	enabled: false,
	offers: 3,
	refreshHours: 24,
	simultaneous: 1,
	lots: [{ name: 'Bourse de fragments', weight: 10, reward: { ...emptyReward(), points: 10 } }]
});

const clampInt = (v: unknown, [min, max]: readonly [number, number], fallback: number) => {
	const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : typeof v === 'string' && v.trim() !== '' ? Math.round(Number(v)) : NaN;
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Relit une table de lots ; un lot illisible ou qui ne donne rien est refusé avec un message. */
function parseLots(raw: unknown[]): Parsed<Lot[]> {
	const L = EXPEDITION_LIMITS;
	if (raw.length > L.lots) return { ok: false, error: `${L.lots} lots au plus.` };
	const lots: Lot[] = [];
	for (const item of raw) {
		if (!isRecord(item)) return { ok: false, error: 'Lot illisible.' };
		const name = cleanLine(item.name, L.lotName) || 'Lot';
		const reward = parseReward(item.reward);
		if (!reward.ok) return { ok: false, error: `« ${name} » : ${reward.error}` };
		if (isEmptyReward(reward.value)) return { ok: false, error: `Le lot « ${name} » ne donne rien.` };
		lots.push({ name, weight: clampInt(item.weight, L.weight, 10), reward: reward.value });
	}
	return { ok: true, value: lots };
}

/**
 * Relit les réglages généraux (base ou formulaire du MJ). Les nombres hors limites sont ramenés dans
 * les limites. Les anciens réglages (lieux, durées, cartes par équipe…) vivent désormais dans
 * chaque mission : ils sont ignorés.
 */
export function parseConfig(raw: unknown): Parsed<ExpeditionConfig> {
	const d = defaultConfig();
	if (!isRecord(raw)) return { ok: true, value: d };
	const L = EXPEDITION_LIMITS;
	const lots = parseLots(Array.isArray(raw.lots) ? raw.lots : raw.lots === undefined ? d.lots : []);
	if (!lots.ok) return lots;
	return {
		ok: true,
		value: {
			enabled: raw.enabled === true,
			offers: clampInt(raw.offers, L.offers, d.offers),
			refreshHours: clampInt(raw.refreshHours, L.refreshHours, d.refreshHours),
			simultaneous: clampInt(raw.simultaneous, L.simultaneous, d.simultaneous),
			lots: lots.value
		}
	};
}

// ─── Missions écrites par le MJ ──────────────────────────────────────────

export interface Objective {
	/** Ce que les cartes doivent être. */
	criteria: CardCriteria;
	/** Combien de cartes de l'équipe doivent y répondre. */
	count: number;
	points: number;
}

/** Emplacements de l'équipe : `count` cartes, libres (`criteria` null) ou qui doivent répondre aux critères. */
export interface SlotGroup {
	count: number;
	criteria: CardCriteria | null;
}

/** Réglages d'une mission écrite par le MJ (colonne `data` de `expedition_missions`). */
export interface MissionPlan {
	/** Pays dont la mission porte l'emblème ; null : contrée inconnue. */
	country: Country | null;
	text: string;
	image: string | null;
	groups: SlotGroup[];
	objectives: Objective[];
	/** Prérequis tirés au hasard en plus, à chaque fois que la mission est proposée. */
	randomObjectives: number;
	/** Élément mis en avant : points par carte de cette lignée (« hasard » : tirée à chaque fois). */
	bonus: { lineage: Dragon | 'hasard'; points: number } | null;
	/** Durée d'une équipe parfaite et d'une équipe qui ne remplit rien, en minutes. */
	minMinutes: number;
	maxMinutes: number;
	/** Lots tirés au retour : `drawsMin` à 0 %, `drawsMax` à 100 %. */
	drawsMin: number;
	drawsMax: number;
	/** Butin propre à la mission ; null : la table de lots générale. */
	lots: Lot[] | null;
}

/** Une mission telle que le MJ l'enregistre. */
export interface MissionInput {
	name: string;
	published: boolean;
	/** Fréquence de tirage parmi les missions publiées. */
	weight: number;
	plan: MissionPlan;
}

/** Fréquences proposées au MJ. */
export const FREQUENCIES = [
	{ weight: 1, label: 'Rare' },
	{ weight: 3, label: 'Normale' },
	{ weight: 6, label: 'Fréquente' }
] as const;

export const defaultPlan = (): MissionPlan => ({
	country: null,
	text: '',
	image: null,
	groups: [{ count: 5, criteria: null }],
	objectives: [],
	randomObjectives: 2,
	bonus: { lineage: 'hasard', points: 5 },
	minMinutes: 120,
	maxMinutes: 720,
	drawsMin: 1,
	drawsMax: 3,
	lots: null
});

/** Missions d'exemple, une par pays, pour démarrer (créées en brouillon, à modifier). */
export const EXAMPLE_MISSIONS: { name: string; country: Country; text: string }[] = [
	{ name: 'Les terres d’Augeaime', country: 'Augeaime', text: 'Les montagnes enneigées du Nord cachent plus d’un passage oublié.' },
	{ name: 'Les plaines de Saxifra', country: 'Saxifra', text: 'Des troupeaux de chapardeurs rôdent autour des caravanes.' },
	{ name: 'La région de Mudan', country: 'Mudan', text: 'La terre y est grasse, et la boue garde la trace de tout ce qui passe.' },
	{ name: 'Les cités d’Irisia', country: 'Irisia', text: 'On y échange plus de secrets que de marchandises.' },
	{ name: 'Les forêts d’Edenia', country: 'Edenia', text: 'Les habitants de la forêt n’aiment pas qu’on cueille sans demander.' },
	{ name: 'Les côtes d’Amari', country: 'Amari', text: 'Les marées y découvrent, une fois par saison, des ruines englouties.' },
	{ name: 'Les hauteurs de Céleste', country: 'Celeste', text: 'Si près du ciel que les nuages y ont des noms.' }
];

export const totalSlots = (groups: readonly SlotGroup[]) => groups.reduce((s, g) => s + g.count, 0);

/** Relit une ligne de critères écrite par le MJ (mêmes règles que les quêtes, ligne du verso comprise). */
function criteriaOf(raw: unknown, what: string): Parsed<CardCriteria> {
	if (!isRecord(raw)) return { ok: false, error: `${what} : critères illisibles.` };
	const c = readCriteria(raw, true);
	return typeof c === 'string' ? { ok: false, error: `${what} : ${c}` } : { ok: true, value: c };
}

/**
 * Relit une mission envoyée par le MJ. Les nombres hors limites sont ramenés dans les limites ;
 * ce qui ne peut pas l'être (critères illisibles, équipe trop grande, butin vide) est refusé avec
 * un message.
 */
export function parseMission(raw: unknown): Parsed<MissionInput> {
	if (!isRecord(raw)) return { ok: false, error: 'Mission illisible : recharge la page.' };
	const L = EXPEDITION_LIMITS;
	const d = defaultPlan();
	const name = cleanLine(raw.name, L.name);
	if (!name) return { ok: false, error: 'La mission a besoin d’un nom.' };
	const p = isRecord(raw.plan) ? raw.plan : {};

	const image = p.image ? p.image : null;
	if (image !== null && !isSitePath(image)) return { ok: false, error: 'Image de la mission illisible : choisis-la à nouveau.' };

	// Équipe
	const rawGroups = Array.isArray(p.groups) ? p.groups : [];
	if (!rawGroups.length) return { ok: false, error: 'L’équipe a besoin d’au moins un emplacement.' };
	if (rawGroups.length > L.groups) return { ok: false, error: `${L.groups} groupes d’emplacements au plus.` };
	const groups: SlotGroup[] = [];
	for (const [i, g] of rawGroups.entries()) {
		if (!isRecord(g)) return { ok: false, error: 'Emplacements illisibles.' };
		let criteria: CardCriteria | null = null;
		if (g.criteria !== null && g.criteria !== undefined) {
			const c = criteriaOf(g.criteria, `Emplacements (groupe ${i + 1})`);
			if (!c.ok) return c;
			criteria = c.value;
		}
		groups.push({ count: clampInt(g.count, L.slots, 1), criteria });
	}
	const slots = totalSlots(groups);
	if (slots > L.slots[1]) return { ok: false, error: `Une équipe compte ${L.slots[1]} cartes au plus (ici ${slots}).` };

	// Prérequis
	const rawObjectives = Array.isArray(p.objectives) ? p.objectives : [];
	if (rawObjectives.length > L.objectives) return { ok: false, error: `${L.objectives} prérequis écrits au plus.` };
	const objectives: Objective[] = [];
	for (const [i, o] of rawObjectives.entries()) {
		if (!isRecord(o)) return { ok: false, error: 'Prérequis illisible.' };
		const c = criteriaOf(o.criteria, `Prérequis ${i + 1}`);
		if (!c.ok) return c;
		objectives.push({ criteria: c.value, count: clampInt(o.count, [1, slots] as const, 1), points: clampInt(o.points, L.points, 10) });
	}

	let bonus: MissionPlan['bonus'] = null;
	if (isRecord(p.bonus)) {
		const lineage = p.bonus.lineage === 'hasard' ? 'hasard' : (DRAGONS as readonly string[]).includes(String(p.bonus.lineage)) ? (p.bonus.lineage as Dragon) : null;
		if (!lineage) return { ok: false, error: 'Élément mis en avant inconnu.' };
		bonus = { lineage, points: clampInt(p.bonus.points, L.bonusPoints, 5) };
	}

	let lots: Lot[] | null = null;
	if (Array.isArray(p.lots)) {
		const parsed = parseLots(p.lots);
		if (!parsed.ok) return parsed;
		if (!parsed.value.length) return { ok: false, error: 'Le butin propre à la mission est vide : ajoute un lot, ou reprends la table générale.' };
		lots = parsed.value;
	}

	const plan: MissionPlan = {
		country: isCountry(p.country) ? p.country : null,
		text: cleanText(p.text, L.text),
		image,
		groups,
		objectives,
		randomObjectives: clampInt(p.randomObjectives, L.randomObjectives, 0),
		bonus,
		minMinutes: clampInt(p.minMinutes, L.minutes, d.minMinutes),
		maxMinutes: clampInt(p.maxMinutes, L.minutes, d.maxMinutes),
		drawsMin: clampInt(p.drawsMin, L.draws, d.drawsMin),
		drawsMax: clampInt(p.drawsMax, L.draws, d.drawsMax),
		lots
	};
	if (plan.maxMinutes < plan.minMinutes) [plan.minMinutes, plan.maxMinutes] = [plan.maxMinutes, plan.minMinutes];
	if (plan.drawsMax < plan.drawsMin) [plan.drawsMin, plan.drawsMax] = [plan.drawsMax, plan.drawsMin];

	return { ok: true, value: { name, published: raw.published === true, weight: clampInt(raw.weight, L.frequency, 3), plan } };
}

/** Relit les réglages d'une mission gardés en base (déjà vérifiés à l'enregistrement). */
export function readPlan(raw: unknown): MissionPlan {
	const parsed = parseMission({ name: 'x', plan: raw });
	return parsed.ok ? parsed.value.plan : defaultPlan();
}

// ─── Missions tirées pour un joueur ──────────────────────────────────────

/** Mission telle qu'elle est tirée, puis gardée avec l'expédition (la mission du MJ peut changer ensuite). */
export interface Mission {
	/** Mission du MJ d'où vient celle-ci ; null pour les missions de l'ancien format (lieux au hasard). */
	missionId: number | null;
	name: string;
	text: string;
	image: string | null;
	country: Country | null;
	/** Cartes de l'équipe (somme des emplacements). */
	slots: number;
	groups: SlotGroup[];
	objectives: Objective[];
	/** Élément mis en avant : points par carte de cette lignée. */
	bonus: { lineage: Dragon; points: number } | null;
	minMinutes: number;
	maxMinutes: number;
	drawsMin: number;
	drawsMax: number;
	/** Butin propre ; null : la table générale. */
	lots: Lot[] | null;
}

/** Cartes déjà tirées par les joueurs : les prérequis au hasard ne demandent que ce qui est connu (aucune révélation). */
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
const asksWear = (c: CardCriteria) => c.wearMin != null || c.wearMax != null || c.wear != null;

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
			const options = (Object.keys(catalog.types) as CardType[]).filter((t) => CARD_TYPE_KEYS.includes(t) && !avoid.has(t));
			if (!options.length) return null;
			const type = pick(rng, options);
			avoid.add(type);
			const count = randInt(rng, 1, Math.min(maxCount, catalog.types[type] ?? 1));
			return { criteria: { ...blank(), type }, count, points: 8 * count };
		}
		case 'rarete': {
			if (catalog.maxRarity < 2 || avoid.has('rarete')) return null;
			avoid.add('rarete');
			const rarity = randInt(rng, 2, Math.min(4, catalog.maxRarity));
			const count = rarity >= 4 ? 1 : randInt(rng, 1, Math.min(2, maxCount));
			return { criteria: { ...blank(), rarity, rarityUp: true }, count, points: rarity * 5 * count };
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

/**
 * La mission proposée à un joueur : les réglages du MJ, plus les prérequis et l'élément tirés au
 * hasard (parmi les cartes déjà tirées, sans contredire ce que le MJ a écrit).
 */
export function buildMission(rng: Rng, source: { id: number; name: string; plan: MissionPlan }, catalog: Catalog): Mission {
	const plan = source.plan;
	const slots = totalSlots(plan.groups);
	const objectives: Objective[] = plan.objectives.map((o) => ({ ...o, criteria: { ...o.criteria } }));
	const avoid = new Set<string>();
	for (const o of objectives) {
		if (o.criteria.lineage) avoid.add(o.criteria.lineage);
		if (o.criteria.type) avoid.add(o.criteria.type);
		if (o.criteria.rarity) avoid.add('rarete');
	}

	// L'élément d'abord : les prérequis tirés ensuite évitent sa lignée (une même lignée ne paie pas deux fois).
	let bonus: Mission['bonus'] = null;
	if (plan.bonus) {
		if (plan.bonus.lineage !== 'hasard') bonus = { lineage: plan.bonus.lineage, points: plan.bonus.points };
		else {
			const known = Object.keys(catalog.lineages) as Dragon[];
			const fresh = known.filter((l) => !avoid.has(l));
			const options = fresh.length ? fresh : known;
			if (options.length) bonus = { lineage: pick(rng, options), points: plan.bonus.points };
		}
		if (bonus) avoid.add(bonus.lineage);
	}

	// Une seule exigence d'usure par mission : « usée » et « neuve » se contrediraient.
	let wear = objectives.some((o) => asksWear(o.criteria));
	let added = 0;
	for (const kind of shuffle<ObjectiveKind>(rng, ['lignee', 'type', 'rarete', 'usee', 'neuve', 'lignee', 'type'])) {
		if (added >= plan.randomObjectives) break;
		if ((kind === 'usee' || kind === 'neuve') && wear) continue;
		const o = makeObjective(rng, kind, slots, catalog, avoid);
		if (!o) continue;
		if (kind === 'usee' || kind === 'neuve') wear = true;
		objectives.push(o);
		added++;
	}

	return {
		missionId: source.id,
		name: source.name,
		text: plan.text,
		image: plan.image,
		country: plan.country,
		slots,
		groups: plan.groups.map((g) => ({ count: g.count, criteria: g.criteria ? { ...g.criteria } : null })),
		objectives,
		bonus,
		minMinutes: plan.minMinutes,
		maxMinutes: plan.maxMinutes,
		drawsMin: plan.drawsMin,
		drawsMax: plan.drawsMax,
		lots: plan.lots ? plan.lots.map((l) => ({ ...l })) : null
	};
}

/** Tire `count` missions différentes (tant qu'il y en a assez), selon leur fréquence. Rend leurs rangs. */
export function pickMissions(rng: Rng, weights: readonly number[], count: number, exclude: ReadonlySet<number> = new Set()): number[] {
	const out: number[] = [];
	const taken = new Set(exclude);
	for (let k = 0; k < count; k++) {
		let pool = weights.map((w, i) => i).filter((i) => !taken.has(i) && weights[i] > 0);
		// Plus assez de missions différentes : une mission peut revenir.
		if (!pool.length) pool = weights.map((w, i) => i).filter((i) => weights[i] > 0);
		if (!pool.length) break;
		const total = pool.reduce((s, i) => s + weights[i], 0);
		let x = rng() * total;
		let chosen = pool[pool.length - 1];
		for (const i of pool) {
			x -= weights[i];
			if (x < 0) {
				chosen = i;
				break;
			}
		}
		out.push(chosen);
		taken.add(chosen);
	}
	return out;
}

/** Relit une mission gardée en base (y compris l'ancien format, sans emplacements ni pays) ; null si elle est illisible. */
export function readMission(raw: unknown): Mission | null {
	if (!isRecord(raw) || !Array.isArray(raw.objectives)) return null;
	const n = (v: unknown, min: number, max: number, d: number) => readInt(v, min, max, d) ?? d;
	const bonus = isRecord(raw.bonus) && typeof raw.bonus.lineage === 'string' && (DRAGONS as readonly string[]).includes(raw.bonus.lineage) ? { lineage: raw.bonus.lineage as Dragon, points: n(raw.bonus.points, 0, 100, 0) } : null;
	const groups: SlotGroup[] = Array.isArray(raw.groups)
		? raw.groups.filter(isRecord).map((g) => ({ count: n(g.count, 1, 10, 1), criteria: isRecord(g.criteria) ? ({ ...blank(), ...g.criteria } as CardCriteria) : null }))
		: [];
	if (!groups.length) groups.push({ count: n(raw.slots, 1, 10, 5), criteria: null });
	let lots: Lot[] | null = null;
	if (Array.isArray(raw.lots)) {
		const parsed = parseLots(raw.lots);
		lots = parsed.ok && parsed.value.length ? parsed.value : null;
	}
	return {
		missionId: typeof raw.missionId === 'number' && Number.isInteger(raw.missionId) ? raw.missionId : null,
		name: cleanLine(raw.name, 120) || 'Expédition',
		text: cleanText(raw.text, 2000),
		image: isSitePath(raw.image) ? raw.image : null,
		country: isCountry(raw.country) ? raw.country : null,
		slots: totalSlots(groups),
		groups,
		objectives: raw.objectives.filter(isRecord).map((o) => ({
			criteria: { ...blank(), ...(isRecord(o.criteria) ? o.criteria : {}) } as CardCriteria,
			count: n(o.count, 1, 10, 1),
			points: n(o.points, 0, 1000, 0)
		})),
		bonus,
		minMinutes: n(raw.minMinutes, 1, 60 * 24 * 14, 120),
		maxMinutes: n(raw.maxMinutes, 1, 60 * 24 * 14, 720),
		drawsMin: n(raw.drawsMin, 0, 10, 1),
		drawsMax: n(raw.drawsMax, 0, 10, 3),
		lots
	};
}

// ─── Emplacements de l'équipe ────────────────────────────────────────────

/** Les emplacements un par un : le rang du groupe de chacun. */
export const slotList = (groups: readonly SlotGroup[]): number[] => groups.flatMap((g, i) => Array.from({ length: g.count }, () => i));

/**
 * Place les cartes dans les emplacements : rend, pour chaque carte, le rang de son emplacement (dans
 * `slotList`), ou null si elles ne tiennent pas toutes. Une carte va d'abord dans un emplacement
 * réservé qui lui convient, sinon dans un emplacement libre ; si besoin, les cartes déjà placées
 * changent de place (couplage par chemins augmentants) : l'ordre de sélection ne bloque jamais.
 */
export function assignSlots(groups: readonly SlotGroup[], cards: readonly CopyFacts[]): number[] | null {
	const slots = slotList(groups);
	if (cards.length > slots.length) return null;
	const fits = cards.map((c) => {
		const reserved: number[] = [];
		const free: number[] = [];
		slots.forEach((g, s) => {
			const criteria = groups[g].criteria;
			if (!criteria) free.push(s);
			else if (matchesCriteria(criteria, c)) reserved.push(s);
		});
		return [...reserved, ...free];
	});
	const holder = new Array<number>(slots.length).fill(-1);
	const slotOf = new Array<number>(cards.length).fill(-1);
	const place = (card: number, seen: boolean[]): boolean => {
		for (const s of fits[card]) {
			if (seen[s]) continue;
			seen[s] = true;
			if (holder[s] === -1 || place(holder[s], seen)) {
				holder[s] = card;
				slotOf[card] = s;
				return true;
			}
		}
		return false;
	};
	for (let c = 0; c < cards.length; c++) {
		if (!place(c, new Array<boolean>(slots.length).fill(false))) return null;
	}
	return slotOf;
}

/** Équipe complète, chaque carte à un emplacement qui l'accepte. */
export const teamReady = (groups: readonly SlotGroup[], team: readonly CopyFacts[]) => team.length === totalSlots(groups) && assignSlots(groups, team) !== null;

/**
 * Cartes qui manquent au joueur pour remplir l'équipe, groupe par groupe (0 partout : il peut
 * partir). Chaque exemplaire ne compte qu'une fois.
 */
export function missingCards(groups: readonly SlotGroup[], copies: readonly CopyFacts[]): number[] {
	const slots = slotList(groups);
	const holder = new Array<number>(slots.length).fill(-1);
	const fits = (c: CopyFacts, s: number) => {
		const criteria = groups[slots[s]].criteria;
		return !criteria || matchesCriteria(criteria, c);
	};
	// Emplacements réservés d'abord : une carte passe-partout ne doit pas prendre la place d'une carte rare.
	const order = slots.map((g, s) => s).sort((a, b) => Number(!groups[slots[a]].criteria) - Number(!groups[slots[b]].criteria));
	const place = (card: number, seen: boolean[]): boolean => {
		for (const s of order) {
			if (seen[s] || !fits(copies[card], s)) continue;
			seen[s] = true;
			if (holder[s] === -1 || place(holder[s], seen)) {
				holder[s] = card;
				return true;
			}
		}
		return false;
	};
	let filled = 0;
	for (let c = 0; c < copies.length && filled < slots.length; c++) {
		if (place(c, new Array<boolean>(slots.length).fill(false))) filled++;
	}
	const missing = groups.map(() => 0);
	holder.forEach((h, s) => {
		if (h === -1) missing[slots[s]]++;
	});
	return missing;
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
export function maxPoints(m: Pick<Mission, 'objectives' | 'bonus' | 'slots'>): number {
	return m.objectives.reduce((s, o) => s + o.points, 0) + (m.bonus ? m.bonus.points * m.slots : 0);
}

/** Durée d'une expédition selon son score : la durée maximale à 0 %, la minimale à 100 %. */
export function minutesFor(m: Pick<Mission, 'minMinutes' | 'maxMinutes'>, ratio: number): number {
	const r = Math.min(1, Math.max(0, ratio));
	return Math.round(m.maxMinutes - (m.maxMinutes - m.minMinutes) * r);
}

/** Lots tirés au retour : de `drawsMin` à 0 % à `drawsMax` à 100 %. */
export function drawsFor(m: Pick<Mission, 'drawsMin' | 'drawsMax'>, ratio: number): number {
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
 * parmi celles qui trouvent une place (à égalité, la plus usée, pour garder les belles cartes à l'abri).
 */
export function suggestTeam(m: Mission, copies: CopyFacts[]): number[] {
	const team: CopyFacts[] = [];
	const left = [...copies];
	while (team.length < m.slots && left.length) {
		let best = -1;
		let bestPoints = -1;
		for (let i = 0; i < left.length; i++) {
			if (!assignSlots(m.groups, [...team, left[i]])) continue;
			const p = scoreTeam(m, [...team, left[i]]).points;
			if (p > bestPoints || (p === bestPoints && best >= 0 && left[i].wear > left[best].wear)) {
				best = i;
				bestPoints = p;
			}
		}
		if (best < 0) break;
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

/** Chances de chaque lot d'une table, pour l'afficher au joueur (sans le contenu, qui reste une surprise). */
export function lotChances(lots: readonly Lot[]): { name: string; chance: number }[] {
	const total = lots.reduce((s, l) => s + l.weight, 0);
	return lots.map((l) => ({ name: l.name, chance: total ? l.weight / total : 0 }));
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
