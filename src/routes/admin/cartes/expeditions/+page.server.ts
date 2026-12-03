import { fail, redirect } from '@sveltejs/kit';
import { requireAdmin } from '$lib/server/auth';
import { CardError } from '$lib/server/cards/settings';
import { saveConfig } from '$lib/server/expeditions/config';
import { adminExpeditions, finishNow, renewOffers } from '$lib/server/expeditions/manage';
import { createExamples, createMission } from '$lib/server/expeditions/missions';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);
	return adminExpeditions();
};

const failWith = (e: unknown) => {
	if (e instanceof CardError) return fail(e.status, { error: e.message });
	throw e;
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		requireAdmin(locals);
		const text = String((await request.formData()).get('config') ?? '');
		if (text.length > 200_000) return fail(400, { error: 'Réglages trop chargés.' });
		try {
			await saveConfig(JSON.parse(text));
			return { saved: true };
		} catch (e) {
			if (e instanceof SyntaxError) return fail(400, { error: 'Réglages illisibles : recharge la page.' });
			return failWith(e);
		}
	},
	create: async ({ locals }) => {
		requireAdmin(locals);
		let id: number;
		try {
			id = await createMission();
		} catch (e) {
			return failWith(e);
		}
		redirect(303, `/admin/cartes/expeditions/${id}`);
	},
	examples: async ({ locals }) => {
		requireAdmin(locals);
		try {
			return { examples: await createExamples() };
		} catch (e) {
			return failWith(e);
		}
	},
	renew: async ({ locals }) => {
		requireAdmin(locals);
		return { renewed: await renewOffers() };
	},
	finish: async ({ request, locals }) => {
		requireAdmin(locals);
		const id = Number((await request.formData()).get('id'));
		if (!Number.isInteger(id) || id < 1) return fail(400, { error: 'Expédition inconnue.' });
		try {
			await finishNow(id);
			return { finished: id };
		} catch (e) {
			return failWith(e);
		}
	}
};
