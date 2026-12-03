// Missions d'expédition écrites par le MJ : liste, création, enregistrement, copie, suppression,
// missions d'exemple. Les joueurs reçoivent des missions tirées parmi celles qui sont publiées
// (voir refreshOffers dans play.ts) ; chaque mission tirée garde une copie figée de ses réglages.

import { Prisma } from '@prisma/client';
import { EXAMPLE_MISSIONS, EXPEDITION_LIMITS, defaultPlan, parseMission, readMission, readPlan, type MissionInput, type MissionPlan } from '$lib/expeditions/rules';
import { prisma } from '../prisma';
import { CardError } from '../cards/settings';

export interface MissionRecord {
	id: number;
	name: string;
	published: boolean;
	weight: number;
	plan: MissionPlan;
	updatedAt: string;
}

type Row = { id: number; name: string; status: string; weight: number; data: unknown; updatedAt: Date };

const recordOf = (r: Row): MissionRecord => ({
	id: r.id,
	name: r.name,
	published: r.status === 'publiee',
	weight: r.weight,
	plan: readPlan(r.data),
	updatedAt: r.updatedAt.toISOString()
});

const json = (plan: MissionPlan) => plan as unknown as Prisma.InputJsonValue;

export async function listMissions(): Promise<MissionRecord[]> {
	const rows = await prisma.expeditionMission.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] });
	return rows.map(recordOf);
}

export async function getMission(id: number): Promise<MissionRecord> {
	const row = await prisma.expeditionMission.findUnique({ where: { id } });
	if (!row) throw new CardError('Mission introuvable.', 404);
	return recordOf(row);
}

/** Missions publiées, pour le tirage des missions proposées aux joueurs. */
export async function publishedMissions(): Promise<{ id: number; name: string; weight: number; plan: MissionPlan }[]> {
	const rows = await prisma.expeditionMission.findMany({ where: { status: 'publiee' }, orderBy: { id: 'asc' } });
	return rows.map((r) => ({ id: r.id, name: r.name, weight: r.weight, plan: readPlan(r.data) }));
}

async function nextOrder(): Promise<number> {
	const last = await prisma.expeditionMission.aggregate({ _max: { sortOrder: true } });
	return (last._max.sortOrder ?? 0) + 1;
}

async function ensureRoom(add = 1) {
	if ((await prisma.expeditionMission.count()) + add > EXPEDITION_LIMITS.missions) {
		throw new CardError(`${EXPEDITION_LIMITS.missions} missions au plus : supprime celles qui ne servent plus.`);
	}
}

/** Nouvelle mission en brouillon, avec des réglages de départ raisonnables. */
export async function createMission(name = 'Nouvelle mission'): Promise<number> {
	await ensureRoom();
	const row = await prisma.expeditionMission.create({ data: { name, status: 'brouillon', weight: 3, sortOrder: await nextOrder(), data: json(defaultPlan()) } });
	return row.id;
}

/** Une mission par pays, en brouillon, pour démarrer. */
export async function createExamples(): Promise<number> {
	await ensureRoom(EXAMPLE_MISSIONS.length);
	let order = await nextOrder();
	await prisma.expeditionMission.createMany({
		data: EXAMPLE_MISSIONS.map((m) => ({ name: m.name, status: 'brouillon', weight: 3, sortOrder: order++, data: json({ ...defaultPlan(), country: m.country, text: m.text }) }))
	});
	return EXAMPLE_MISSIONS.length;
}

/** Missions encore proposées aux joueurs qui viennent de cette mission (ou de l'ancien format, si `missionId` est null). */
async function pendingOffersOf(missionId: number | null): Promise<number[]> {
	const offers = await prisma.expeditionOffer.findMany({ select: { id: true, mission: true } });
	return offers.filter((o) => (readMission(o.mission)?.missionId ?? null) === missionId).map((o) => o.id);
}

/** Nombre de joueurs à qui cette mission est proposée en ce moment. */
export async function offeredCount(missionId: number): Promise<number> {
	return (await pendingOffersOf(missionId)).length;
}

/**
 * Enregistre une mission. Retirée des joueurs (brouillon), elle disparaît aussi des missions qui
 * leur sont proposées ; sinon, ces missions gardent l'ancienne version jusqu'à leur renouvellement.
 */
export async function saveMission(id: number, raw: unknown): Promise<MissionRecord> {
	const parsed = parseMission(raw);
	if (!parsed.ok) throw new CardError(parsed.error);
	const input: MissionInput = parsed.value;
	const row = await prisma.expeditionMission.update({
		where: { id },
		data: { name: input.name, status: input.published ? 'publiee' : 'brouillon', weight: input.weight, data: json(input.plan) }
	}).catch((e: unknown) => {
		if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw new CardError('Mission introuvable : elle a peut-être été supprimée.', 404);
		throw e;
	});
	if (!input.published) await withdrawOffers(id);
	return recordOf(row);
}

/** Copie d'une mission, en brouillon. */
export async function duplicateMission(id: number): Promise<number> {
	const source = await getMission(id);
	await ensureRoom();
	const row = await prisma.expeditionMission.create({
		data: { name: `${source.name} (copie)`.slice(0, EXPEDITION_LIMITS.name), status: 'brouillon', weight: source.weight, sortOrder: await nextOrder(), data: json(source.plan) }
	});
	return row.id;
}

/** Supprime une mission. Les expéditions déjà parties la gardent (copie figée) et rentrent normalement. */
export async function deleteMission(id: number) {
	const done = await prisma.expeditionMission.deleteMany({ where: { id } });
	if (done.count !== 1) throw new CardError('Mission introuvable.', 404);
	await withdrawOffers(id);
}

/** Retire des joueurs les missions proposées qui viennent de cette mission ; ils en recevront d'autres. */
async function withdrawOffers(missionId: number) {
	const ids = await pendingOffersOf(missionId);
	if (ids.length) await prisma.expeditionOffer.deleteMany({ where: { id: { in: ids } } });
}
