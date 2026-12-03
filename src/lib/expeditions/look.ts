// Habillage des quêtes et des expéditions : emblème d'un lieu, icône et texte de chaque demande de
// cartes. Seulement de l'affichage, aucune règle ici (voir rules.ts et cards/criteria.ts).

import { criteriaLineLabel, criteriaParts, formatWearBound, type CardCriteria, type CriteriaNames } from '$lib/cards/criteria';
import { CARD_TYPES, RARITIES } from '$lib/cards/types';
import { COUNTRIES, type Country, type Objective, type SlotGroup } from './rules';

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Pays cité par un texte (« Les terres d'Augeaime », « Augeaime (Nord) »), s'il y en a un. */
function countryIn(text: string): Country | null {
	const n = plain(text);
	return COUNTRIES.find((c) => n.includes(c.toLowerCase())) ?? null;
}

/** Emblème d'un pays (contrée inconnue sans pays). */
export const countryEmblem = (country: Country | null) => `/icones/pays/${country ?? 'Inconnu'}.svg`;

/** Emblème du pays cité par un nom de lieu, sinon l'emblème inconnu. */
export function emblemFor(name: string): string {
	return countryEmblem(countryIn(name));
}

/**
 * Emblème d'une mission : le pays choisi par le MJ. Les missions de l'ancien format (lieux tirés au
 * hasard, sans pays) le devinent encore d'après leur nom.
 */
export function missionEmblem(m: { country: Country | null; missionId: number | null; name: string }): string {
	if (m.country || m.missionId !== null) return countryEmblem(m.country);
	return emblemFor(m.name);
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

// ─── Emplacements réservés ───────────────────────────────────────────────

/** Nom court d'un emplacement, pour son étiquette (« Chasseur », « Légendaire · Personnage », « Libre »). */
export function slotLabel(criteria: CardCriteria | null, names: CriteriaNames = NO_NAMES): string {
	if (!criteria) return 'Libre';
	if (criteria.fact && criteriaCount(criteria) === 1) return criteria.fact.value;
	const parts = criteriaParts(criteria, names);
	return parts.length ? parts.join(' · ') : 'Libre';
}

/** Icône d'un groupe d'emplacements réservés (le critère le plus parlant), ou null s'il est libre. */
export function slotIcon(criteria: CardCriteria | null): { icon: string; ink: string } | null {
	return criteria ? iconOf(criteria) : null;
}

/** Phrase d'un groupe : « 3 places réservées : « Métier : Chasseur » au verso », « 2 places libres ». */
export function slotGroupText(g: SlotGroup, names: CriteriaNames = NO_NAMES): string {
	const s = g.count > 1 ? 's' : '';
	if (!g.criteria) return `${g.count} place${s} libre${s}`;
	const parts = criteriaParts(g.criteria, names, g.count > 1);
	return `${g.count} place${s} réservée${s} : ${parts.join(' · ') || 'au choix'}`;
}
