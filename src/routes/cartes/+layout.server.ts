import { error } from '@sveltejs/kit';
import { cardsVisibleTo, questsVisibleTo } from '$lib/server/cards/settings';
import { pendingTradesFor } from '$lib/server/cards/trades';
import { questsWaiting } from '$lib/server/quests/play';
import { expeditionsBack } from '$lib/server/expeditions/play';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!(await cardsVisibleTo(locals.user))) error(404, 'Page introuvable.');
	const questsVisible = await questsVisibleTo(locals.user);
	if (!locals.user) return { pendingTrades: 0, questsWaiting: 0, questsVisible };
	const [pendingTrades, waiting, back] = await Promise.all([
		pendingTradesFor(locals.user.id),
		questsVisible ? questsWaiting(locals.user) : 0,
		questsVisible ? expeditionsBack(locals.user) : 0
	]);
	// Le repère de l'onglet Quêtes compte les étapes qui attendent et les expéditions rentrées.
	return { pendingTrades, questsWaiting: waiting + back, questsVisible };
};
