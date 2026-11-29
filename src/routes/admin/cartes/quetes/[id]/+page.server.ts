import { error, fail, redirect } from '@sveltejs/kit';
import { requireAdmin } from '$lib/server/auth';
import { CardError } from '$lib/server/cards/settings';
import {
	addChapter,
	addStep,
	adminQuest,
	deleteChapter,
	deleteQuest,
	deleteStep,
	duplicateStep,
	moveChapter,
	moveStep,
	resetProgress,
	saveChapter,
	saveQuest,
	setLockFilled
} from '$lib/server/quests/manage';
import type { Actions, PageServerLoad } from './$types';

const idOf = (v: string | FormDataEntryValue | null) => {
	const n = Number(v);
	return Number.isInteger(n) && n > 0 ? n : null;
};

function dateOrNull(value: FormDataEntryValue | null): Date | null {
	const text = String(value ?? '').trim();
	if (!text) return null;
	const date = new Date(text);
	return Number.isNaN(date.getTime()) ? null : date;
}

function json(value: FormDataEntryValue | null, max: number): unknown {
	const text = String(value ?? 'null');
	if (text.length > max) throw new CardError('Verrou trop chargé.');
	try {
		return JSON.parse(text);
	} catch {
		throw new CardError('Verrou illisible : recharge la page.');
	}
}

const failWith = (e: unknown) => {
	if (e instanceof CardError) return fail(e.status, { error: e.message });
	throw e;
};

const direction = (form: FormData) => (form.get('dir') === 'up' ? -1 : 1) as -1 | 1;

export const load: PageServerLoad = async ({ params, locals }) => {
	requireAdmin(locals);
	const id = idOf(params.id);
	if (!id) error(404, 'Aventure introuvable.');
	try {
		return await adminQuest(id);
	} catch (e) {
		if (e instanceof CardError) error(e.status, e.message);
		throw e;
	}
};

/** Une action qui ne fait que modifier : relit le formulaire, appelle `run`, renvoie l'erreur s'il y en a une. */
function act(run: (form: FormData, questId: number, userId: number) => Promise<unknown>) {
	return async ({ request, locals, params }: { request: Request; locals: App.Locals; params: { id: string } }) => {
		const user = requireAdmin(locals);
		const questId = idOf(params.id);
		if (!questId) return fail(404, { error: 'Aventure introuvable.' });
		const form = await request.formData();
		try {
			const result = await run(form, questId, user.id);
			return { done: true, ...(result && typeof result === 'object' ? result : {}) };
		} catch (e) {
			return failWith(e);
		}
	};
}

export const actions: Actions = {
	saveQuest: act(async (form, questId) => {
		const slug = await saveQuest(questId, {
			title: String(form.get('title') ?? ''),
			slug: String(form.get('slug') ?? ''),
			summary: String(form.get('summary') ?? ''),
			cover: String(form.get('cover') ?? '') || null,
			status: String(form.get('status') ?? ''),
			sortOrder: Number(form.get('sortOrder') ?? 0)
		});
		return { slug };
	}),
	deleteQuest: async ({ locals, params }) => {
		requireAdmin(locals);
		const id = idOf(params.id);
		if (!id) return fail(404, { error: 'Aventure introuvable.' });
		try {
			await deleteQuest(id);
		} catch (e) {
			return failWith(e);
		}
		redirect(303, '/admin/cartes/quetes');
	},
	reset: act(async (_form, questId, userId) => resetProgress(questId, userId)),
	addChapter: act(async (_form, questId) => ({ chapterId: await addChapter(questId) })),
	saveChapter: act(async (form) => {
		const chapterId = idOf(form.get('chapterId'));
		if (!chapterId) throw new CardError('Chapitre inconnu.');
		await saveChapter(chapterId, {
			title: String(form.get('title') ?? ''),
			opensAt: dateOrNull(form.get('opensAt')),
			lock: json(form.get('lock'), 40_000),
			startStepId: idOf(form.get('startStepId'))
		});
	}),
	moveChapter: act(async (form) => {
		const chapterId = idOf(form.get('chapterId'));
		if (chapterId) await moveChapter(chapterId, direction(form));
	}),
	deleteChapter: act(async (form) => {
		const chapterId = idOf(form.get('chapterId'));
		if (chapterId) await deleteChapter(chapterId);
	}),
	lock: act(async (form) => {
		const chapterId = idOf(form.get('chapterId'));
		if (chapterId) await setLockFilled(chapterId, form.get('filled') === '1');
	}),
	addStep: async ({ request, locals, params }) => {
		requireAdmin(locals);
		const form = await request.formData();
		const chapterId = idOf(form.get('chapterId'));
		if (!chapterId) return fail(400, { error: 'Chapitre inconnu.' });
		let id: number;
		try {
			id = await addStep(chapterId, form.get('title'));
		} catch (e) {
			return failWith(e);
		}
		redirect(303, `/admin/cartes/quetes/${params.id}/etapes/${id}`);
	},
	moveStep: act(async (form) => {
		const stepId = idOf(form.get('stepId'));
		if (stepId) await moveStep(stepId, direction(form));
	}),
	duplicateStep: act(async (form) => {
		const stepId = idOf(form.get('stepId'));
		if (stepId) await duplicateStep(stepId);
	}),
	deleteStep: act(async (form) => {
		const stepId = idOf(form.get('stepId'));
		if (stepId) await deleteStep(stepId);
	})
};
