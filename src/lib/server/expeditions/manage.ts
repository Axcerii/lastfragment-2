// Expéditions, côté MJ : réglages, suivi des expéditions en cours, renouvellement des missions.

import { DEFAULT_DESTINATIONS, readMission } from '$lib/expeditions/rules';
import { prisma } from '../prisma';
import { CardError } from '../cards/settings';
import { collectorName } from '../cards/views';
import { catalog, getConfig } from './config';

export async function adminExpeditions() {
	const now = new Date();
	const [config, cat, running, claimed, offers, templates, sets] = await Promise.all([
		getConfig(),
		catalog(),
		prisma.expedition.findMany({
			where: { claimedAt: null },
			orderBy: { endsAt: 'asc' },
			take: 100,
			include: { player: { select: { id: true, character: { select: { name: true } } } }, _count: { select: { cards: true } } }
		}),
		prisma.expedition.count({ where: { claimedAt: { not: null } } }),
		prisma.expeditionOffer.count(),
		prisma.cardTemplate.findMany({
			orderBy: [{ setId: 'asc' }, { number: 'asc' }, { name: 'asc' }],
			select: { id: true, name: true, number: true, rarity: true, status: true, setId: true }
		}),
		prisma.cardSet.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true, name: true, code: true, special: true } })
	]);
	// Sans lieu écrit par le MJ, les lieux par défaut servent : on les montre pour qu'il les modifie.
	const defaultPlaces = config.destinations.length === 0;
	return {
		config: defaultPlaces ? { ...config, destinations: DEFAULT_DESTINATIONS.map((d) => ({ ...d })) } : config,
		defaultPlaces,
		catalog: cat,
		running: running.map((e) => ({
			id: e.id,
			player: collectorName(e.player),
			name: readMission(e.mission)?.name ?? 'Expédition',
			score: e.score,
			cards: e._count.cards,
			endsAt: e.endsAt.toISOString(),
			back: e.endsAt <= now
		})),
		claimed,
		offers,
		templates,
		sets
	};
}

/** Supprime toutes les missions proposées : chaque joueur en reçoit de nouvelles à sa prochaine visite. */
export async function renewOffers(): Promise<number> {
	return (await prisma.expeditionOffer.deleteMany({})).count;
}

/** Fait rentrer une expédition tout de suite (essais, ou geste du MJ). */
export async function finishNow(expeditionId: number) {
	const done = await prisma.expedition.updateMany({ where: { id: expeditionId, claimedAt: null }, data: { endsAt: new Date() } });
	if (done.count !== 1) throw new CardError('Expédition introuvable ou déjà récupérée.', 404);
}
