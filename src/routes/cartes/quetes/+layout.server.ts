import { error } from '@sveltejs/kit';
import { questsVisibleTo } from '$lib/server/cards/settings';
import type { LayoutServerLoad } from './$types';

// Quêtes cachées par le MJ (Espace MJ → Quêtes et expéditions) : rien n'existe pour les joueurs.
export const load: LayoutServerLoad = async ({ locals }) => {
	if (!(await questsVisibleTo(locals.user))) error(404, 'Page introuvable.');
	return {};
};
