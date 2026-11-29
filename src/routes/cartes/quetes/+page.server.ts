import { requireUser } from '$lib/server/auth';
import { questsFor } from '$lib/server/quests/play';
import { expeditionSummary } from '$lib/server/expeditions/play';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const user = requireUser(locals);
	const [quests, expeditions] = await Promise.all([questsFor(user), expeditionSummary(user)]);
	return { quests, isAdmin: user.isAdmin, expeditions };
};
