// Chemins et trajets de la carte d'Arthera.
//
// Le MJ trace des chemins (routes, chemins, voies maritimes et fluviales). Deux chemins qui
// partagent un sommet se rejoignent, et un lieu posé au bout d'un chemin (ou tout près d'un de ses
// sommets) en fait partie : l'ensemble forme un réseau. Un trajet d'un lieu à un autre est le plus
// rapide dans ce réseau pour un mode de transport : la terre se fait au pas du mode choisi (à
// pied, à cheval…), l'eau à celui du bateau. La durée vient de la longueur du chemin, que le MJ
// saisit lui-même (l'échelle de la carte ne sert qu'à la lui suggérer, ou à remplacer une longueur
// pas encore saisie), de la vitesse du mode et de l'allure du chemin (un col de montagne ralentit).
import { isPointKind } from './kinds';
import type { MapPlaceView } from './types';
import { MAP_WIDTH, type Point } from './zones';

// ---------- Chemins ----------

export const ROUTE_KINDS = ['route', 'chemin', 'mer', 'fleuve'] as const;
export type RouteKind = (typeof ROUTE_KINDS)[number];

/** Ce sur quoi l'on voyage : un chemin se parcourt par la terre ou sur l'eau ; les airs ignorent les chemins. */
export type Medium = 'terre' | 'eau' | 'air';

export const ROUTE_LABELS: Record<RouteKind, string> = {
	route: 'Route',
	chemin: 'Chemin',
	mer: 'Voie maritime',
	fleuve: 'Voie fluviale'
};

export const ROUTE_MEDIUM: Record<RouteKind, Exclude<Medium, 'air'>> = {
	route: 'terre',
	chemin: 'terre',
	mer: 'eau',
	fleuve: 'eau'
};

export const MEDIUM_LABELS: Record<Medium, string> = {
	terre: 'Par la terre',
	eau: "Sur l'eau",
	air: 'Dans les airs'
};

export function isRouteKind(kind: string): kind is RouteKind {
	return (ROUTE_KINDS as readonly string[]).includes(kind);
}

/** Allures proposées : la vitesse de tout mode est multipliée par celle du chemin. */
export const PACES = [
	{ value: 1.25, label: 'Facile', hint: 'route pavée, vent portant' },
	{ value: 1, label: 'Normale', hint: '' },
	{ value: 0.7, label: 'Difficile', hint: 'forêt, collines, courants' },
	{ value: 0.5, label: 'Très difficile', hint: 'montagne, marais, tempêtes' }
] as const;

export function isPace(value: number): boolean {
	return PACES.some((p) => Math.abs(p.value - value) < 1e-6);
}

export function paceLabel(value: number): string {
	let best: (typeof PACES)[number] = PACES[1];
	for (const p of PACES) if (Math.abs(p.value - value) < Math.abs(best.value - value)) best = p;
	return best.label;
}

export const MAX_ROUTE_POINTS = 400;
export const MAX_ROUTE_NOTE = 2000;

/** Un chemin, tel que la page le reçoit. */
export interface MapRouteView {
	id: number;
	name: string;
	kind: RouteKind;
	points: Point[];
	pace: number;
	/** Longueur en km saisie par le MJ ; `null` : pas encore saisie (estimée d'après l'échelle). */
	km: number | null;
	description: string;
	/** Zones des pays traversés. */
	countries: string[];
	/** Visible des joueurs (réglé par le MJ). */
	visible: boolean;
}

/**
 * Un joueur voit-il ce chemin ? Il faut qu'il soit montré, qu'il ne traverse aucun pays fermé et
 * qu'il ne mène à aucun lieu caché (sinon le tracé trahirait où il se trouve).
 */
export function routeSeenByPlayers(
	route: { visible: boolean; countries: string[]; points: Point[] },
	open: Set<string>,
	hiddenSpots: Point[]
): boolean {
	if (!route.visible) return false;
	if (route.countries.some((c) => !open.has(c))) return false;
	return !route.points.some(([x, y]) => hiddenSpots.some(([hx, hy]) => Math.abs(hx - x) < 1 && Math.abs(hy - y) < 1));
}

// ---------- Réglages : échelle et modes de transport ----------

export interface TravelMode {
	/** Identifiant stable (garde le choix d'un joueur quand le MJ renomme un mode). */
	id: string;
	name: string;
	/** Kilomètres par journée de voyage. */
	speed: number;
	on: Medium;
}

export interface TravelSettings {
	/** Kilomètres d'un bord à l'autre du dessin (d'ouest en est). */
	widthKm: number;
	modes: TravelMode[];
}

export const MIN_WIDTH_KM = 10;
export const MAX_WIDTH_KM = 100_000;
export const MAX_SPEED = 5000;
export const MAX_MODES = 12;
export const MAX_MODE_NAME = 40;

export const DEFAULT_TRAVEL: TravelSettings = {
	widthKm: 3200,
	modes: [
		{ id: 'pied', name: 'À pied', speed: 30, on: 'terre' },
		{ id: 'cheval', name: 'À cheval', speed: 50, on: 'terre' },
		{ id: 'chariot', name: 'En chariot', speed: 25, on: 'terre' },
		{ id: 'bateau', name: 'En bateau', speed: 120, on: 'eau' }
	]
};

const MEDIUMS: Medium[] = ['terre', 'eau', 'air'];

/** Réglages lus en base, avec ceux par défaut pour tout ce qui manque ou ne va pas. */
export function readTravelSettings(value: unknown): TravelSettings {
	const raw = (value && typeof value === 'object' ? value : {}) as Partial<TravelSettings>;
	const widthKm =
		typeof raw.widthKm === 'number' && raw.widthKm >= MIN_WIDTH_KM && raw.widthKm <= MAX_WIDTH_KM ? raw.widthKm : DEFAULT_TRAVEL.widthKm;
	const seen = new Set<string>();
	const modes = (Array.isArray(raw.modes) ? raw.modes : [])
		.filter((m): m is TravelMode => {
			if (!m || typeof m !== 'object') return false;
			const ok =
				typeof m.id === 'string' &&
				m.id !== '' &&
				!seen.has(m.id) &&
				typeof m.name === 'string' &&
				m.name.trim() !== '' &&
				typeof m.speed === 'number' &&
				m.speed > 0 &&
				m.speed <= MAX_SPEED &&
				MEDIUMS.includes(m.on);
			if (ok) seen.add(m.id);
			return ok;
		})
		.slice(0, MAX_MODES)
		.map((m) => ({ id: m.id, name: m.name.trim(), speed: m.speed, on: m.on }));
	return { widthKm, modes: modes.length ? modes : DEFAULT_TRAVEL.modes.map((m) => ({ ...m })) };
}

/** Identifiant tiré d'un nom (« À cheval » → « a-cheval »). */
export function modeId(name: string): string {
	return (
		name
			.normalize('NFD')
			.replace(/\p{Diacritic}/gu, '')
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, 24) || 'mode'
	);
}

export const kmPerPx = (settings: TravelSettings) => settings.widthKm / MAP_WIDTH;

/** Bornes de la longueur d'un chemin saisie par le MJ (km). */
export const MIN_ROUTE_KM = 0.1;
export const MAX_ROUTE_KM = 100_000;

/** Longueur d'un tracé d'après l'échelle de la carte : le conseil proposé au MJ, pas une règle. */
export function estimateKm(points: Point[], settings: TravelSettings): number {
	return polylineLength(points) * kmPerPx(settings);
}

/** Longueur d'un chemin : celle saisie par le MJ, sinon l'estimation. */
export function routeKm(route: MapRouteView, settings: TravelSettings): number {
	return route.km ?? estimateKm(route.points, settings);
}

// ---------- Réseau ----------

/** Distance (px du dessin) sous laquelle un lieu est relié au sommet de chemin le plus proche. */
export const ATTACH = 10;

const keyOf = (p: Point) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

interface Edge {
	to: string;
	/** Part de la longueur du chemin qui revient à ce tronçon (au prorata de son tracé). */
	km: number;
	route: MapRouteView;
	/** Tronçon parcouru, dans le sens du trajet. */
	from: Point;
	end: Point;
}

export interface Network {
	nodes: Map<string, Point>;
	edges: Map<string, Edge[]>;
	/** Sommet du réseau où se trouve chaque lieu relié. */
	placeNodes: Map<number, string>;
}

export function polylineLength(points: Point[]): number {
	let n = 0;
	for (let i = 1; i < points.length; i++) n += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
	return n;
}

export function buildNetwork(routes: MapRouteView[], places: MapPlaceView[], settings: TravelSettings): Network {
	const nodes = new Map<string, Point>();
	const edges = new Map<string, Edge[]>();
	const add = (a: string, edge: Edge) => {
		const list = edges.get(a);
		if (list) list.push(edge);
		else edges.set(a, [edge]);
	};
	for (const route of routes) {
		// La longueur du chemin se répartit entre ses tronçons au prorata de leur tracé : un trajet
		// qui n'en prend qu'une partie (un carrefour au milieu) n'en compte que sa part.
		const total = polylineLength(route.points);
		const km = routeKm(route, settings);
		const segments = route.points.length - 1;
		for (let i = 1; i < route.points.length; i++) {
			const p = route.points[i - 1];
			const q = route.points[i];
			const a = keyOf(p);
			const b = keyOf(q);
			if (a === b) continue;
			nodes.set(a, p);
			nodes.set(b, q);
			const share = total > 0 ? (km * Math.hypot(q[0] - p[0], q[1] - p[1])) / total : km / segments;
			add(a, { to: b, km: share, route, from: p, end: q });
			add(b, { to: a, km: share, route, from: q, end: p });
		}
	}

	const placeNodes = new Map<number, string>();
	const all = [...nodes.entries()];
	for (const place of places) {
		if (!isPointKind(place.kind)) continue;
		let best: string | null = null;
		let bestD = ATTACH * ATTACH;
		for (const [key, [x, y]] of all) {
			const d = (x - place.x) ** 2 + (y - place.y) ** 2;
			if (d <= bestD) {
				bestD = d;
				best = key;
			}
		}
		if (best) placeNodes.set(place.id, best);
	}
	return { nodes, edges, placeNodes };
}

/** Lieux reliés aux deux bouts d'un chemin (pour sa fiche). */
export function routeEnds(network: Network, route: MapRouteView): { start: number[]; end: number[] } {
	const first = route.points[0];
	const last = route.points[route.points.length - 1];
	const at = (p: Point | undefined) => {
		if (!p) return [];
		const key = keyOf(p);
		return [...network.placeNodes.entries()].filter(([, k]) => k === key).map(([id]) => id);
	};
	return { start: at(first), end: at(last) };
}

// ---------- Trajet ----------

/** Une étape : un morceau de trajet sur un même chemin. */
export interface Leg {
	route: MapRouteView;
	medium: Exclude<Medium, 'air'>;
	km: number;
	days: number;
	points: Point[];
	/** Longueur pas encore saisie par le MJ : estimée d'après l'échelle. */
	estimated: boolean;
}

export interface Trip {
	km: number;
	days: number;
	/** Kilomètres et jours passés par la terre et sur l'eau. */
	split: Record<'terre' | 'eau', { km: number; days: number }>;
	legs: Leg[];
	/** Une étape au moins suit un chemin dont la longueur n'est pas encore saisie. */
	estimated: boolean;
}

/** File de priorité minimale (tas binaire), pour Dijkstra. */
class Heap {
	private items: { key: string; cost: number }[] = [];
	get size() {
		return this.items.length;
	}
	push(key: string, cost: number) {
		const items = this.items;
		items.push({ key, cost });
		let i = items.length - 1;
		while (i > 0) {
			const parent = (i - 1) >> 1;
			if (items[parent].cost <= items[i].cost) break;
			[items[parent], items[i]] = [items[i], items[parent]];
			i = parent;
		}
	}
	pop() {
		const items = this.items;
		const top = items[0];
		const last = items.pop()!;
		if (items.length) {
			items[0] = last;
			let i = 0;
			for (;;) {
				const l = 2 * i + 1;
				const r = l + 1;
				let m = i;
				if (l < items.length && items[l].cost < items[m].cost) m = l;
				if (r < items.length && items[r].cost < items[m].cost) m = r;
				if (m === i) break;
				[items[m], items[i]] = [items[i], items[m]];
				i = m;
			}
		}
		return top;
	}
}

/**
 * Trajet le plus rapide entre deux lieux, `land` pour la terre et `water` pour l'eau (sans l'un,
 * les chemins de ce genre sont fermés). `null` si aucun chemin ne les relie.
 */
export function planTrip(
	network: Network,
	fromPlace: number,
	toPlace: number,
	land: TravelMode | null,
	water: TravelMode | null
): Trip | null {
	const start = network.placeNodes.get(fromPlace);
	const goal = network.placeNodes.get(toPlace);
	if (!start || !goal) return null;
	const speedOf = (edge: Edge) => {
		const mode = ROUTE_MEDIUM[edge.route.kind] === 'terre' ? land : water;
		return mode ? mode.speed * edge.route.pace : 0;
	};

	const best = new Map<string, number>([[start, 0]]);
	const via = new Map<string, Edge>();
	const heap = new Heap();
	heap.push(start, 0);
	const done = new Set<string>();
	while (heap.size) {
		const { key, cost } = heap.pop();
		if (done.has(key)) continue;
		done.add(key);
		if (key === goal) break;
		for (const edge of network.edges.get(key) ?? []) {
			const speed = speedOf(edge);
			if (speed <= 0) continue;
			const next = cost + edge.km / speed;
			if (next < (best.get(edge.to) ?? Infinity)) {
				best.set(edge.to, next);
				via.set(edge.to, edge);
				heap.push(edge.to, next);
			}
		}
	}
	if (!best.has(goal)) return null;

	// Remonte le trajet, puis le découpe en étapes (un même chemin d'affilée).
	const path: Edge[] = [];
	for (let key = goal; key !== start; ) {
		const edge = via.get(key)!;
		path.unshift(edge);
		key = keyOf(edge.from);
	}
	const legs: Leg[] = [];
	const split = { terre: { km: 0, days: 0 }, eau: { km: 0, days: 0 } };
	for (const edge of path) {
		const km = edge.km;
		const days = km / speedOf(edge);
		const medium = ROUTE_MEDIUM[edge.route.kind];
		split[medium].km += km;
		split[medium].days += days;
		const last = legs[legs.length - 1];
		if (last && last.route.id === edge.route.id) {
			last.km += km;
			last.days += days;
			last.points.push(edge.end);
		} else legs.push({ route: edge.route, medium, km, days, points: [edge.from, edge.end], estimated: edge.route.km === null });
	}
	return {
		km: split.terre.km + split.eau.km,
		days: split.terre.days + split.eau.days,
		split,
		legs,
		estimated: legs.some((l) => l.estimated)
	};
}

/** Distance à vol d'oiseau entre deux points du dessin, en km. */
export function crowKm(a: Point, b: Point, settings: TravelSettings): number {
	return Math.hypot(a[0] - b[0], a[1] - b[1]) * kmPerPx(settings);
}

// ---------- Affichage ----------

/** Durée d'un voyage, à la demi-journée près (« 2 jours et demi »). */
export function formatDays(days: number): string {
	if (!Number.isFinite(days) || days < 0) return '—';
	if (days < 0.3) return 'quelques heures';
	if (days < 0.75) return 'une demi-journée';
	if (days < 10) {
		const halves = Math.round(days * 2);
		const whole = Math.floor(halves / 2);
		return `${whole} jour${whole > 1 ? 's' : ''}${halves % 2 ? ' et demi' : ''}`;
	}
	const n = Math.round(days);
	return n >= 21 ? `${n} jours (≈ ${Math.round(n / 7)} semaines)` : `${n} jours`;
}

const NUMBER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** Distance arrondie selon sa grandeur (« 3,5 km », « 85 km », « 1 240 km »). */
export function formatKm(km: number): string {
	if (!Number.isFinite(km)) return '—';
	const rounded = km < 10 ? Math.round(km * 2) / 2 : km < 100 ? Math.round(km) : km < 1000 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10;
	return `${NUMBER.format(rounded)} km`;
}

/** Longueur d'une barre d'échelle « ronde » (1, 2, 5, 10, 20, 50… km) qui tient dans `maxPx` à l'écran. */
export function scaleBar(kmPerScreenPx: number, maxPx = 120): { km: number; px: number } {
	const target = kmPerScreenPx * maxPx;
	const power = 10 ** Math.floor(Math.log10(target));
	const km = [5, 2, 1].map((f) => f * power).find((v) => v <= target) ?? power;
	return { km, px: km / kmPerScreenPx };
}
