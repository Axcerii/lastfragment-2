import type { CreatableKind, PlaceKind } from './kinds';

/** Outil du MJ sur la carte : choisir, poser un jeton, tracer un territoire ou un chemin. */
export type MapTool = 'select' | CreatableKind | 'chemin';

/** Ce que trace un brouillon : un lieu, ou un chemin (`"chemin"`, tracé ouvert). */
export type DraftKind = PlaceKind | 'chemin';

/** Lieu (ou chemin) en cours de création ou de modification par le MJ : sa forme, avant enregistrement. */
export interface PlaceDraft {
	/** `null` : lieu nouveau. Pour un chemin, l'identifiant du chemin. */
	id: number | null;
	kind: DraftKind;
	x: number;
	y: number;
	/** Sommets d'un territoire ou d'un chemin. */
	points: Point[];
	/** Tracé en cours (le polygone n'est pas encore fermé, le chemin pas terminé). */
	drawing: boolean;
	/** Couleur du symbole choisie dans la fiche, montrée sur la carte avant l'enregistrement. */
	ink?: string | null;
}
import type { Point, ZoneLabel } from './zones';

/** Forme d'un territoire : ses sommets et la place de son nom. */
export interface TerritoryShape extends ZoneLabel {
	points: Point[];
}

/** Personnage lié à un lieu, tel qu'il s'affiche dans la fiche du lieu (comme une relation). */
export interface PlaceLink {
	/** Identifiant du personnage (lien vers sa fiche). */
	id: number;
	name: string;
	signature: string | null;
	title: string | null;
	image: string | null;
	country: string;
	dead: boolean;
	/** Rôle du personnage dans ce lieu (« Maire », « Habitant »…). */
	info: string;
	/** Mentions réservées au MJ : pourquoi les joueurs ne voient pas ce lien. */
	flags: string[];
}

/** Un lieu de la carte, tel que la page le reçoit. */
export interface MapPlaceView {
	id: number;
	kind: PlaceKind;
	/** Pays : sa zone du dessin. */
	zone: string | null;
	/** Zone du pays où se trouve le lieu. */
	country: string | null;
	name: string;
	signature: string | null;
	description: string;
	x: number;
	y: number;
	shape: TerritoryShape | null;
	color: string | null;
	/** Lieu visible des joueurs ; pays : ouvert aux joueurs. */
	visible: boolean;
	/** Pays fermé vu par un joueur : voilé, sans description ni personnages. */
	locked: boolean;
	/** Illustration facultative (montrée petite, sous le texte). */
	image: string | null;
	/** Couleur du symbole (une couleur de dragon) ; `null` : celle par défaut. */
	ink: string | null;
	links: PlaceLink[];
}

/** Trajet demandé dans le panneau Trajet : départ, arrivée et modes choisis. */
export interface TripState {
	from: number | null;
	to: number | null;
	/** Mode choisi pour la terre (identifiant d'un TravelMode) ; `null` : le premier qui passe. */
	mode: string | null;
	/** Mode choisi pour l'eau, s'il y en a plusieurs. */
	water: string | null;
}
