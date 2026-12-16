import { fail } from '@sveltejs/kit';
import { requireAdmin } from '$lib/server/auth';
import {
	characterOptions,
	deletePlace,
	deleteRoute,
	mapPlacesFor,
	mapRoutesFor,
	movePlace,
	PlaceError,
	readCoordinate,
	readId,
	savePlace,
	saveRoute,
	saveTravelSettings,
	setRouteVisible,
	setVisible,
	travelSettings
} from '$lib/server/carte';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const isAdmin = locals.user?.isAdmin ?? false;
	// Les lieux d'abord : leur lecture crée les pays manquants, dont dépend ce que voit un joueur des chemins.
	const places = await mapPlacesFor(isAdmin);
	return {
		places,
		routes: await mapRoutesFor(isAdmin),
		travel: await travelSettings(),
		characters: isAdmin ? await characterOptions() : []
	};
};

// Chaque action est réservée au MJ (requireAdmin : un visiteur est renvoyé vers la connexion, un
// joueur reçoit une erreur 403) et relit tout ce qu'elle reçoit : identifiants, coordonnées, textes,
// couleurs et images sont vérifiés dans $lib/server/carte avant d'arriver en base. La protection
// CSRF de SvelteKit (même origine) s'applique aux formulaires comme aux appels de la page.

/** Exécute une action du MJ ; une erreur de saisie revient au formulaire au lieu de tout casser. */
async function attempt<T>(run: () => Promise<T>) {
	try {
		return await run();
	} catch (e) {
		if (e instanceof PlaceError) return fail(400, { error: e.message });
		throw e;
	}
}

const idOf = (form: FormData) => readId(form.get('id'));

export const actions: Actions = {
	save: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		return attempt(async () => ({ id: await savePlace(form) }));
	},

	move: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		return attempt(async () => {
			await movePlace(idOf(form), readCoordinate(form.get('x')), readCoordinate(form.get('y')));
			return { id: idOf(form) };
		});
	},

	visible: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		return attempt(async () => {
			await setVisible(idOf(form), form.get('visible') === 'on');
			return { id: idOf(form) };
		});
	},

	remove: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		return attempt(async () => {
			await deletePlace(idOf(form));
			return { id: null };
		});
	},

	route: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		return attempt(async () => ({ id: await saveRoute(form) }));
	},

	routeVisible: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		return attempt(async () => {
			await setRouteVisible(idOf(form), form.get('visible') === 'on');
			return { id: idOf(form) };
		});
	},

	routeRemove: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		return attempt(async () => {
			await deleteRoute(idOf(form));
			return { id: null };
		});
	},

	travel: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		return attempt(async () => {
			await saveTravelSettings(form);
			return { id: null };
		});
	}
};
