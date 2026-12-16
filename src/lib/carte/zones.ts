// Pays de la carte d'Arthera, tirés du dessin de la carte du monde par scripts/carte-zones.mjs
// (à relancer si le dessin change). Coordonnées en pixels du dessin.
import data from './zones.json';

export type Point = [number, number];

export interface ZoneLabel {
	/** Nom latin, au point le plus éloigné des bords. */
	label: { x: number; y: number; radius: number };
	/** Colonne du nom en Artrish, sur la gauche de la zone : son milieu et sa hauteur. */
	column: { x: number; y: number; height: number };
}

export interface Zone extends ZoneLabel {
	id: string;
	/** Nom par défaut (le MJ le change sur la carte). */
	name: string;
	/** Icône du pays dans /icones/pays, `null` pour une terre sans nation. */
	icon: string | null;
	/** Ouvert aux joueurs à la création de sa ligne en base. */
	open: boolean;
	/** [xmin, ymin, xmax, ymax] */
	bbox: [number, number, number, number];
	/** Contours (îles comprises), chacun en liste plate x0, y0, x1, y1… */
	rings: number[][];
}

export const MAP_WIDTH: number = data.width;
export const MAP_HEIGHT: number = data.height;
export const ZONES = data.zones as Zone[];

const byId = new Map(ZONES.map((z) => [z.id, z]));

export function zoneById(id: string | null | undefined): Zone | undefined {
	return id ? byId.get(id) : undefined;
}

/** Teinte par défaut de chaque pays (le MJ peut la changer). */
export const ZONE_COLORS: Record<string, string> = {
	augeaime: '#e5b8cc',
	saxifra: '#9fb8cc',
	vulcain: '#d29a5a',
	irisia: '#8f8ee6',
	mudan: '#f3f09e',
	edenia: '#cfdfc4',
	amari: '#d2b674',
	sud: '#a6a6a6'
};

/** Dessin de la carte, traits recolorés (même cadre que les zones). */
export const LINES_IMAGE = '/carte/traits.webp';
