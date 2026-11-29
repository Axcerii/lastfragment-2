import { error, fail, redirect } from '@sveltejs/kit';
import { requireAdmin } from '$lib/server/auth';
import { CardError } from '$lib/server/cards/settings';
import { addStep, adminStep, deleteStep, duplicateStep, saveStep } from '$lib/server/quests/manage';
import { QUEST_LIMITS } from '$lib/quests/types';
import type { Actions, PageServerLoad } from './$types';

const idOf = (v: string | FormDataEntryValue | null) => {
	const n = Number(v);
	return Number.isInteger(n) && n > 0 ? n : null;
};

function json(value: FormDataEntryValue | null, max: number): unknown {
	const text = String(value ?? '');
	if (text.length > max) throw new CardError('Étape trop chargée : coupe-la en deux étapes.');
	try {
		return JSON.parse(text);
	} catch {
		throw new CardError('Étape illisible : recharge la page.');
	}
}

const failWith = (e: unknown) => {
	if (e instanceof CardError) return fail(e.status, { error: e.message });
	throw e;
};

export const load: PageServerLoad = async ({ params, locals }) => {
	requireAdmin(locals);
	const questId = idOf(params.id);
	const stepId = idOf(params.stepId);
	if (!questId || !stepId) error(404, 'Étape introuvable.');
	try {
		const data = await adminStep(stepId);
		if (data.quest.id !== questId) error(404, 'Étape introuvable.');
		return data;
	} catch (e) {
		if (e instanceof CardError) error(e.status, e.message);
		throw e;
	}
};

export const actions: Actions = {
	save: async ({ request, locals, params }) => {
		requireAdmin(locals);
		const stepId = idOf(params.stepId);
		if (!stepId) return fail(404, { error: 'Étape introuvable.' });
		const form = await request.formData();
		try {
			const step = await saveStep(stepId, {
				title: String(form.get('title') ?? ''),
				blocks: json(form.get('blocks'), QUEST_LIMITS.stepJson),
				gate: json(form.get('gate'), 40_000),
				reward: json(form.get('reward'), 8_000)
			});
			return { saved: true, step, at: new Date().toISOString() };
		} catch (e) {
			return failWith(e);
		}
	},
	addSibling: async ({ request, locals, params }) => {
		requireAdmin(locals);
		const stepId = idOf(params.stepId);
		const form = await request.formData();
		const chapterId = idOf(form.get('chapterId'));
		if (!stepId || !chapterId) return fail(400, { error: 'Chapitre inconnu.' });
		try {
			const id = await addStep(chapterId, form.get('title'));
			return { created: id };
		} catch (e) {
			return failWith(e);
		}
	},
	duplicate: async ({ locals, params }) => {
		requireAdmin(locals);
		const stepId = idOf(params.stepId);
		if (!stepId) return fail(404, { error: 'Étape introuvable.' });
		let id: number;
		try {
			id = await duplicateStep(stepId);
		} catch (e) {
			return failWith(e);
		}
		redirect(303, `/admin/cartes/quetes/${params.id}/etapes/${id}`);
	},
	delete: async ({ locals, params }) => {
		requireAdmin(locals);
		const stepId = idOf(params.stepId);
		if (!stepId) return fail(404, { error: 'Étape introuvable.' });
		try {
			await deleteStep(stepId);
		} catch (e) {
			return failWith(e);
		}
		redirect(303, `/admin/cartes/quetes/${params.id}`);
	}
};
