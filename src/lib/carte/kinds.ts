// Sortes de lieux de la carte d'Arthera, et couleurs de leurs symboles.
import { DRAGON_HEX } from '$lib/cards/prefill';

/** Jetons posés en un point. */
export const POINT_KINDS = ['capitale', 'ville', 'village', 'interet'] as const;
export type PointKind = (typeof POINT_KINDS)[number];

/** Zones : les pays viennent du dessin, les territoires sont tracés par le MJ. */
export type ZoneKind = 'pays' | 'territoire';
export type PlaceKind = ZoneKind | PointKind;

/** Ce que le MJ peut créer sur la carte. */
export const CREATABLE_KINDS = [...POINT_KINDS, 'territoire'] as const;
export type CreatableKind = (typeof CREATABLE_KINDS)[number];

export const KIND_LABELS: Record<PlaceKind, string> = {
	pays: 'Pays',
	territoire: 'Territoire',
	capitale: 'Capitale',
	ville: 'Ville',
	village: 'Village',
	interet: "Point d'intérêt"
};

/** Pluriels, pour la légende et les listes de lieux. */
export const KIND_PLURALS: Record<PlaceKind, string> = {
	pays: 'Pays',
	territoire: 'Territoires',
	capitale: 'Capitales',
	ville: 'Villes',
	village: 'Villages',
	interet: "Points d'intérêt"
};

export function isPointKind(kind: string): kind is PointKind {
	return (POINT_KINDS as readonly string[]).includes(kind);
}

export function isCreatableKind(kind: string): kind is CreatableKind {
	return (CREATABLE_KINDS as readonly string[]).includes(kind);
}

/** Taille d'un jeton à l'écran (px), quel que soit le zoom. */
export const MARKER_SIZE: Record<PointKind, number> = {
	capitale: 40,
	ville: 32,
	village: 25,
	interet: 27
};

/**
 * Zoom (px d'écran par px du dessin) à partir duquel un jeton paraît, puis son nom. Les capitales
 * se voient toujours ; les villages et les points d'intérêt attendent qu'on s'approche.
 */
export const MARKER_ZOOM: Record<PointKind, { show: number; name: number }> = {
	capitale: { show: 0, name: 0.2 },
	ville: { show: 0.2, name: 0.34 },
	village: { show: 0.38, name: 0.62 },
	interet: { show: 0.38, name: 0.62 }
};

/** Ordre d'affichage des lieux d'une zone, du plus grand au plus petit. */
export const KIND_ORDER: PlaceKind[] = ['pays', 'territoire', 'capitale', 'ville', 'village', 'interet'];

/** Teintes proposées pour une zone : les couleurs des dragons. */
export const ZONE_SWATCHES = [
	'#e5b8cc',
	'#cfdfc4',
	'#d2b674',
	'#9fb8cc',
	'#8f8ee6',
	'#615dd3',
	'#ca4444',
	'#d29a5a',
	'#84583c',
	'#803084',
	'#f3f09e',
	'#a6a6a6'
];

export const MAX_PLACE_NAME = 255;
export const MAX_PLACE_DESCRIPTION = 20_000;
export const MAX_TERRITORY_POINTS = 400;
export const MAX_PLACE_LINKS = 100;

// ---------- Couleur des symboles ----------

/** Couleurs proposées pour le symbole d'un lieu : celles des dragons (mêmes valeurs que --Yinva, --Pura… du site). */
export const SYMBOL_COLORS = Object.entries(DRAGON_HEX).map(([name, hex]) => ({ name, hex: hex.toLowerCase() }));

/** Couleur d'un jeton ou d'un nom en Artrish quand le MJ n'en a pas choisi : Pura (l'or). */
export const DEFAULT_INK = DRAGON_HEX.Pura.toLowerCase();

export function isSymbolColor(value: string): boolean {
	return SYMBOL_COLORS.some((c) => c.hex === value.toLowerCase());
}

/** Nom du dragon d'une couleur (« Yinva »), pour l'afficher au MJ. */
export function symbolColorName(hex: string | null): string | null {
	return SYMBOL_COLORS.find((c) => c.hex === hex?.toLowerCase())?.name ?? null;
}

/** Couleur sombre (Shizari) : elle ne se lit que sur un fond clair. */
export function isDark(hex: string): boolean {
	const n = parseInt(hex.slice(1), 16);
	const channel = (v: number) => {
		const c = v / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	const luminance = 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
	return luminance < 0.1;
}

const SEAL_DARK = '#1b1b1b';
const SEAL_LIGHT = '#e8ecdf';

/**
 * Couleurs d'un jeton : `ink` pour le trait, `fill` pour le fond du sceau. Une capitale est un sceau
 * plein de sa couleur au trait sombre ; les autres, un sceau sombre au trait de leur couleur. Une
 * couleur sombre passe sur un fond clair pour rester lisible.
 */
export function markerColors(kind: PlaceKind, ink: string | null): { ink: string; fill: string } {
	const color = ink ?? DEFAULT_INK;
	const dark = isDark(color);
	if (kind === 'capitale') return { fill: color, ink: dark ? SEAL_LIGHT : SEAL_DARK };
	return { fill: dark ? SEAL_LIGHT : SEAL_DARK, ink: color };
}

/** Variables CSS d'un jeton (MarkerIcon), à poser dans un attribut `style`. */
export function markerStyle(kind: PlaceKind, ink: string | null): string {
	const c = markerColors(kind, ink);
	return `--marker-ink: ${c.ink}; --marker-fill: ${c.fill}`;
}

