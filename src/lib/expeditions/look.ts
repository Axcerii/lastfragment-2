// Habillage des quêtes et des expéditions : emblème d'un lieu, icône et texte de chaque demande de
// cartes. Seulement de l'affichage, aucune règle ici (voir rules.ts et cards/criteria.ts).

import { criteriaLineLabel, formatWearBound, type CardCriteria, type CriteriaNames } from '$lib/cards/criteria';
import { CARD_TYPES, RARITIES } from '$lib/cards/types';
import type { Objective } from './rules';

const COUNTRIES = ['Augeaime', 'Saxifra', 'Mudan', 'Irisia', 'Edenia', 'Amari', 'Celeste'];
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Pays cité par un texte (« Les terres d'Augeaime », « Augeaime (Nord) »), s'il y en a un. */
function countryIn(text: string): string | null {
	const n = plain(text);
	return COUNTRIES.find((c) => n.includes(c.toLowerCase())) ?? null;
}

/** Emblème du pays cité par le nom du lieu, sinon l'emblème inconnu. */
export function emblemFor(name: string): string {
	return `/icones/pays/${countryIn(name) ?? 'Inconnu'}.svg`;
}

/** Couleur d'une lignée lisible sur fond sombre (Shizari est noir sur le site). */
export const lineageInk = (lineage: string) => (lineage === 'Shizari' ? '#9b9ba8' : `var(--${lineage})`);

export interface ObjectiveLook {
	icon: string;
	/** Couleur de l'icône. */
	ink: string;
	text: string;
}

const isWorn = (c: CardCriteria) => c.wearMin != null && c.wearMax == null && c.wearMin >= 0.45;
const isMint = (c: CardCriteria) => c.wearMax != null && c.wearMin == null && c.wearMax <= 0.15;

/** Nombre de critères posés : un seul se dit avec une phrase soignée, plusieurs avec la liste complète. */
function criteriaCount(c: CardCriteria): number {
	return [
		c.templateId,
		c.setId,
		c.rarity,
		c.wear,
		c.type,
		c.lineage,
		c.wearMin != null || c.wearMax != null ? 1 : null,
		c.serialMax,
		c.fact
	].filter((v) => v !== null && v !== undefined).length;
}

/** Icône de la demande : le critère le plus parlant l'emporte. */
function iconOf(c: CardCriteria): { icon: string; ink: string } {
	if (c.fact) {
		const country = countryIn(`${c.fact.label} ${c.fact.value}`);
		if (country) return { icon: `/icones/pays/${country}.svg`, ink: 'var(--primary)' };
		return { icon: '/objets/categories/Important.svg', ink: 'var(--primary)' };
	}
	if (c.lineage) return { icon: `/dragons/normal/${c.lineage}.svg`, ink: lineageInk(c.lineage) };
	if (c.type) return { icon: CARD_TYPES[c.type].icon, ink: CARD_TYPES[c.type].accent };
	if (c.rarity) return { icon: '/objets/categories/Important.svg', ink: `var(--rarity-${c.rarity})` };
	if (isWorn(c)) return { icon: '/objets/categories/Arme.svg', ink: '#d85a5a' };
	if (isMint(c)) return { icon: '/objets/categories/Fiole.svg', ink: 'var(--qx-gold, #d2b674)' };
	return { icon: '/objets/categories/Autre.svg', ink: 'var(--primary)' };
}

const NO_NAMES: CriteriaNames = { template: () => undefined, set: () => undefined };

/**
 * Icône et texte d'une demande de cartes. `names` donne le nom des cartes et des séries citées
 * (sans lui, « Carte n°12 »).
 */
export function objectiveLook(o: Objective, names: CriteriaNames = NO_NAMES): ObjectiveLook {
	const c = o.criteria;
	const n = o.count;
	const s = n > 1 ? 's' : '';
	const look = iconOf(c);
	if (criteriaCount(c) !== 1) return { ...look, text: criteriaLineLabel({ ...c, count: n }, names) };
	if (c.lineage) return { ...look, text: `${n} carte${s} de la lignée ${c.lineage}` };
	if (c.type) return { ...look, text: `${n} carte${s} ${CARD_TYPES[c.type].label}` };
	if (c.rarity) {
		const label = RARITIES[c.rarity - 1] ?? 'Rare';
		return { ...look, text: `${n} carte${s} ${label}${c.rarityUp && c.rarity < RARITIES.length ? ' ou plus' : ''}` };
	}
	if (isWorn(c)) return { ...look, text: `${n} carte${s} marquée${s} par le combat (usure ≥ ${formatWearBound(c.wearMin as number)})` };
	if (isMint(c)) return { ...look, text: `${n} carte${s} presque neuve${s} (usure ≤ ${formatWearBound(c.wearMax as number)})` };
	if (c.fact) return { ...look, text: `${n} carte${s} avec « ${c.fact.label} : ${c.fact.value} » au verso` };
	return { ...look, text: criteriaLineLabel({ ...c, count: n }, names) };
}
