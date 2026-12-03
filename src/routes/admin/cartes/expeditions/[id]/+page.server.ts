import { error, fail, redirect } from '@sveltejs/kit';
import { requireAdmin } from '$lib/server/auth';
import { CardError } from '$lib/server/cards/settings';
import { adminMission } from '$lib/server/expeditions/manage';
import { deleteMission, duplicateMission, saveMission } from '$lib/server/expeditions/missions';
import type { Actions, PageServerLoad } from './$types';

const idOf = (v: string | undefined) => {
	const n = Number(v);
	return Number.isInteger(n) && n > 0 ? n : null;
};

const failWith = (e: unknown) => {
	if (e instanceof CardError) return fail(e.status, { error: e.message });
	throw e;
};

export const load: PageServerLoad = async ({ params, locals }) => {
	requireAdmin(locals);
	const id = idOf(params.id);
	if (!id) error(404, 'Mission introuvable.');
	try {
		return await adminMission(id);
	} catch (e) {
		if (e instanceof CardError) error(e.status, e.message);
		throw e;
	}
};

export const actions: Actions = {
	save: async ({ request, locals, params }) => {
		requireAdmin(locals);
		const id = idOf(params.id);
		if (!id) return fail(404, { error: 'Mission introuvable.' });
		const text = String((await request.formData()).get('mission') ?? '');
		if (text.length > 120_000) return fail(400, { error: 'Mission trop chargée.' });
		try {
			const mission = await saveMission(id, JSON.parse(text));
			return { saved: true, mission, at: new Date().toISOString() };
		} catch (e) {
			if (e instanceof SyntaxError) return fail(400, { error: 'Mission illisible : recharge la page.' });
			return failWith(e);
		}
	},
	duplicate: async ({ locals, params }) => {
		requireAdmin(locals);
		const id = idOf(params.id);
		if (!id) return fail(404, { error: 'Mission introuvable.' });
		let copy: number;
		try {
			copy = await duplicateMission(id);
		} catch (e) {
			return failWith(e);
		}
		redirect(303, `/admin/cartes/expeditions/${copy}`);
	},
	delete: async ({ locals, params }) => {
		requireAdmin(locals);
		const id = idOf(params.id);
		if (!id) return fail(404, { error: 'Mission introuvable.' });
		try {
			await deleteMission(id);
		} catch (e) {
			return failWith(e);
		}
		redirect(303, '/admin/cartes/expeditions');
	}
};
