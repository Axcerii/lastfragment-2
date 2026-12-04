import { isAddress, type Address } from './address';
import type { FluxResult } from './quiz';
import type { RaceId } from './races';
import charades from '$lib/data/charades-fleurs.json';

// Données publiques des énigmes de /flux. L'ordre de la constellation, les indices et les noms
// des pays à deviner restent côté serveur ($lib/server/flux/discovery).

export const DRAGONS = [
	'Aqua',
	'Artrish',
	'Chronos',
	'Drii',
	'Goliath',
	'Guizamark',
	'Lada',
	'Pestia',
	'Pura',
	'Shizari',
	'Yinva'
] as const;

export type DragonName = (typeof DRAGONS)[number];

/**
 * Constellation « Le Tout », dans le repère de son dessin d'origine (925,2 × 820,2).
 * Chaque dragon est posé sur un point du tracé, liste par ordre alphabétique pour ne rien
 * dévoiler de l'ordre attendu.
 */
export const CONSTELLATION = {
	width: 925.2,
	height: 820.2,
	nodes: {
		Aqua: { x: 297.1, y: 108.2 },
		Artrish: { x: 462.6, y: 10.3 },
		Chronos: { x: 299.4, y: 482.1 },
		Drii: { x: 68.3, y: 388.4 },
		Goliath: { x: 628.5, y: 667 },
		Guizamark: { x: 299.4, y: 293.3 },
		Lada: { x: 856.9, y: 388.4 },
		Pestia: { x: 626.5, y: 293.3 },
		Pura: { x: 856.9, y: 757.5 },
		Shizari: { x: 626.5, y: 482.1 },
		Yinva: { x: 462.6, y: 765.2 }
	} satisfies Record<DragonName, { x: number; y: number }>
};

/** Symboles des dragons imprimés sur la carte du monde, en % de sa largeur et de sa hauteur. */
export const MAP_DRAGONS: Record<DragonName, { x: number; y: number }> = {
	Artrish: { x: 33.1, y: 11.6 },
	Yinva: { x: 38.6, y: 11.6 },
	Guizamark: { x: 23.1, y: 46.2 },
	Shizari: { x: 14.3, y: 55.6 },
	Pura: { x: 16.4, y: 64.1 },
	Aqua: { x: 33.1, y: 61.9 },
	Goliath: { x: 51.9, y: 42.7 },
	Drii: { x: 58.3, y: 51.9 },
	Chronos: { x: 43, y: 65.5 },
	Pestia: { x: 92.6, y: 52.6 },
	Lada: { x: 89.8, y: 61.9 }
};

/** Diamètre d'un symbole de dragon sur la carte, en % de sa largeur. */
export const MAP_SYMBOL_SIZE = 4.3;

export type Country = {
	id: string;
	name: string;
	/** Position du point sur la carte, en % */
	x: number;
	y: number;
	/** Icône dans /icones/pays ; null pour un territoire sans nation */
	icon: string | null;
	/** Terre connue dès le départ : sa description est publique. */
	description?: string;
	/** Terre à deviner : l'énigme qui décrit la fleur dont elle tient son nom. */
	riddle?: string;
};

// Les terres à deviner portent chacune le nom d'une fleur. Celles qui sont données servent de
// repère et expliquent la règle.
export const COUNTRIES: Country[] = [
	{
		id: 'augeaime',
		name: 'Augeaime',
		x: 51,
		y: 62,
		icon: 'Augeaime',
		description:
			"Augeaime, pays de la Rose. Son nom mêle l'auge et l'amour : une auge est un objet sale, qui peut pourtant s'avérer magnifique si l'on y fait pousser diverses plantes. Pays au centre d'Arthera, trouverez-vous les fleurs qui l'entourent ?"
	},
	{
		id: 'vulcain',
		name: 'Vulcain',
		x: 72,
		y: 54,
		icon: null,
		description:
			"Vulcain, une région innocente de tous les vices de la civilisation. Terre qu'aucun pays ne revendique, ce désert de sable abrite la faune la plus hostile d'Arthera : quiconque y entre n'en ressort jamais indemne."
	},
	{
		id: 'saxifra',
		name: 'Saxifra',
		// Sur la même terre que le symbole de Goliath (le nord-ouest du continent central).
		x: 59,
		y: 36,
		icon: 'Saxifra',
		riddle: 'La fleur du Nord, une petite plante poussant dans les fissures des rochers, symbole de la force des géants peuplant majoritairement le pays. Son nom veut dire « qui brise la pierre » et rime avec « Naufrage ».'
	},
	{
		id: 'irisia',
		name: 'Irisia',
		x: 74,
		y: 71,
		icon: 'Irisia',
		riddle: 'La fleur du Sud, une longue fleur à bulbe. Ce pays abrite la plus grande bibliothèque d\'Arthera, son nom se trouve alors dans l\'œil qui lit le monde à la recherche de sa vérité.'
	},
	{
		id: 'mudan',
		name: 'Mudan',
		x: 94,
		y: 42,
		icon: 'Mudan',
		riddle: 'La fleur de l\'Impératrice. Une grande fleur synonyme de beauté, surnommée Reine des Fleurs en Orient. Une fleur noble et cyclopéenne pour le plus grand de tous les pays.'
	},
	{
		id: 'edenia',
		name: 'Edenia',
		x: 11,
		y: 44,
		icon: 'Edenia',
		riddle: "La fleur de la Renaissance. Une fleur similaire à un colibri qui prend son envol. Ce royaume porte le nom du premier des jardins, ou bien celui d'après la vie."
	},
	{
		id: 'amari',
		name: 'Amari',
		x: 21,
		y: 74,
		icon: 'Amari',
		riddle: "La fleur de la fierté. Une grande fleur à bulbe qui crie son nom. Plante des conquérants, elle survit dans son environnement et s'y adapte."
	}
];

/**
 * Charade de chaque terre à deviner, par id de pays : un second indice, plus direct que l'énigme,
 * que la fiche ne dévoile qu'à la demande. Le texte s'édite dans src/lib/data/charades-fleurs.json.
 */
export const CHARADES: Record<string, string> = charades;

/** Territoire neutre de Vulcain, rempli du motif des pages personnages (masque tiré de la carte). */
export const NEUTRAL_MASK = '/flux/vulcain-masque.webp';

/**
 * Progression d'un visiteur, gardée dans son navigateur : comment s'adresser à son personnage,
 * constellation réussie, descriptions des pays trouvés, puis race choisie et résultat du test.
 */
export type DiscoveryProgress = {
	/** Choisi à l'entrée ; absent des progressions d'avant ce choix (le masculin s'applique). */
	address?: Address;
	constellation: boolean;
	found: Record<string, string>;
	race?: RaceId;
	result?: FluxResult;
};

export const STORAGE_KEY = 'flux_decouverte';

/** Comment le don de flux s'adresse au personnage, d'après la progression gardée (masculin sinon). */
export function savedAddress(): Address {
	try {
		const address = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')?.address;
		return isAddress(address) ? address : 'il';
	} catch {
		return 'il';
	}
}
