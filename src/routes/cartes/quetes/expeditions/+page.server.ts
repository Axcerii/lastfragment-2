import { error, fail } from '@sveltejs/kit';
import { requireUser } from '$lib/server/auth';
import { collectionOf } from '$lib/server/cards/collection';
import { CardError, questsVisibleTo } from '$lib/server/cards/settings';
import { claimExpedition, expeditionsFor, startExpedition } from '$lib/server/expeditions/play';
import { RateLimiter } from '$lib/server/ratelimit';
import type { Actions, PageServerLoad } from './$types';

const moves = new RateLimiter(15, 30_000);

export const load: PageServerLoad = async ({ locals }) => {
	const user = requireUser(locals);
	// Vérifié ici aussi : la page tire des missions dès la visite, même si le layout refuse ensuite.
	if (!(await questsVisibleTo(user))) error(404, 'Page introuvable.');
	const [page, collection] = await Promise.all([expeditionsFor(user), collectionOf(user.id, user)]);
	return { ...page, mine: { templates: collection.templates, copies: collection.copies } };
};

async function act(locals: App.Locals, run: (user: { id: number; isAdmin: boolean }) => Promise<unknown>) {
	const user = requireUser(locals);
	if (!(await questsVisibleTo(user))) return fail(404, { error: 'Page introuvable.' });
	if (!moves.take(`expedition:${user.id}`)) return fail(429, { error: 'Doucement : attends quelques secondes.' });
	try {
		return { result: await run(user) };
	} catch (e) {
		if (e instanceof CardError) return fail(e.status, { error: e.message });
		throw e;
	}
}

export const actions: Actions = {
	start: async ({ request, locals }) => {
		const form = await request.formData();
		const offerId = Number(form.get('offerId'));
		const text = String(form.get('cards') ?? '[]');
		if (!Number.isInteger(offerId) || offerId < 1) return fail(400, { error: 'Mission inconnue.' });
		if (text.length > 2000) return fail(400, { error: 'Trop de cartes choisies.' });
		let cards: unknown;
		try {
			cards = JSON.parse(text);
		} catch {
			return fail(400, { error: 'Équipe illisible.' });
		}
		return act(locals, (user) => startExpedition(user, offerId, cards));
	},
	claim: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (!Number.isInteger(id) || id < 1) return fail(400, { error: 'Expédition inconnue.' });
		return act(locals, (user) => claimExpedition(user, id));
	}
};
