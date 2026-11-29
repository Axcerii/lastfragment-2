// Listes de choix des éditeurs du MJ (boutique, quêtes) : cartes groupées par série, libellés.

import { padNumber, RARITIES } from './types';

export type TemplateOption = { id: number; name: string; number: number | null; rarity: number; status: string; setId: number | null };
export type SetOption = { id: number; name: string; code: string; special: boolean };

/** « 012 · Lyra (Rare) — brouillon » */
export const templateText = (t: TemplateOption) =>
	`${t.number ? `${padNumber(t.number)} · ` : ''}${t.name} (${RARITIES[t.rarity - 1]})${t.status === 'brouillon' ? ' — brouillon' : t.status === 'retiree' ? ' — retirée' : ''}`;

/** Cartes groupées par série, dans l'ordre reçu. */
export function groupTemplates(templates: TemplateOption[], sets: SetOption[]) {
	const setName = new Map(sets.map((s) => [s.id, s.name]));
	const bySet = new Map<number | null, TemplateOption[]>();
	for (const t of templates) bySet.set(t.setId, [...(bySet.get(t.setId) ?? []), t]);
	return [...bySet.entries()].map(([setId, list]) => ({
		label: setId === null ? 'Hors série' : (setName.get(setId) ?? 'Série supprimée'),
		list
	}));
}
