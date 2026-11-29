import { error, fail } from '@sveltejs/kit';
import { requireUser } from '$lib/server/auth';
import { collectionOf } from '$lib/server/cards/collection';
import { CardError, questsVisibleTo } from '$lib/server/cards/settings';
import { advance, contribute, journalFor, journalNames, nextChapter, startQuest } from '$lib/server/quests/play';
import { RateLimiter } from '$lib/server/ratelimit';
import type { Actions, PageServerLoad } from './$types';

// Gestes rapprochés : au-delà, c'est un script, pas un joueur.
const moves = new RateLimiter(20, 30_000);

export const load: PageServerLoad = async ({ locals, params }) => {
	const user = requireUser(locals);
	try {
		const journal = await journalFor(user, params.slug);
		const [names, collection] = await Promise.all([journalNames(journal), collectionOf(user.id, user)]);
		return { journal, names, mine: { templates: collection.templates, copies: collection.copies } };
	} catch (e) {
		if (e instanceof CardError) error(e.status, e.message);
		throw e;
	}
};

function picksOf(form: FormData): unknown {
	const text = String(form.get('picks') ?? '[]');
	if (text.length > 6000) throw new CardError('Trop de cartes choisies.');
	try {
		return JSON.parse(text);
	} catch {
		throw new CardError('Choix des cartes illisible.');
	}
}

/** Lance un geste du joueur et rend son résultat (ou l'erreur à afficher). */
async function play(locals: App.Locals, run: (user: { id: number; isAdmin: boolean }) => Promise<unknown>) {
	const user = requireUser(locals);
	if (!(await questsVisibleTo(user))) return fail(404, { error: 'Page introuvable.' });
	if (!moves.take(`quete:${user.id}`)) return fail(429, { error: 'Doucement : attends quelques secondes.' });
	try {
		return { result: await run(user) };
	} catch (e) {
		if (e instanceof CardError) return fail(e.status, { error: e.message });
		throw e;
	}
}

export const actions: Actions = {
	start: ({ locals, params }) => play(locals, (user) => startQuest(user, params.slug)),
	next: ({ locals, params }) => play(locals, (user) => nextChapter(user, params.slug)),
	advance: async ({ locals, params, request }) => {
		const form = await request.formData();
		const stepId = Number(form.get('stepId'));
		if (!Number.isInteger(stepId) || stepId < 1) return fail(400, { error: 'Étape inconnue.' });
		const option = form.get('option');
		return play(locals, async (user) =>
			advance(user, params.slug, {
				stepId,
				option: option === null ? undefined : Number(option),
				answer: form.get('answer') === null ? undefined : String(form.get('answer')),
				picks: form.has('picks') ? picksOf(form) : undefined
			})
		);
	},
	contribute: async ({ locals, params, request }) => {
		const form = await request.formData();
		const chapterId = Number(form.get('chapterId'));
		if (!Number.isInteger(chapterId) || chapterId < 1) return fail(400, { error: 'Événement inconnu.' });
		return play(locals, async (user) => contribute(user, params.slug, chapterId, picksOf(form)));
	}
};
