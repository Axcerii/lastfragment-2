// Réglages des expéditions (ligne unique) et les cartes déjà tirées par les joueurs, pour tirer des
// missions qui ne demandent que des cartes connues : une carte publiée mais encore jamais sortie d'un
// booster ne doit pas se trahir par une lignée ou un type qu'on ne lui connaît pas encore.

import { Prisma } from '@prisma/client';
import { defaultConfig, parseConfig, type Catalog, type ExpeditionConfig } from '$lib/expeditions/rules';
import { isCardType, readFace, UNIQUE_RARITY, type CardType } from '$lib/cards/types';
import { parseDragons, type Dragon } from '$lib/game/labels';
import { prisma } from '../prisma';
import { CardError } from '../cards/settings';

export async function getConfig(): Promise<ExpeditionConfig> {
	const row = await prisma.expeditionSettings.findUnique({ where: { id: 1 } });
	if (!row) return defaultConfig();
	const parsed = parseConfig(row.config);
	return parsed.ok ? parsed.value : defaultConfig();
}

export async function saveConfig(raw: unknown): Promise<ExpeditionConfig> {
	const parsed = parseConfig(raw);
	if (!parsed.ok) throw new CardError(parsed.error);
	const config = parsed.value as unknown as Prisma.InputJsonValue;
	await prisma.expeditionSettings.upsert({ where: { id: 1 }, create: { id: 1, config }, update: { config } });
	return parsed.value;
}

/**
 * Lignées, types et raretés des cartes déjà tirées (hors Unique) : au moins un exemplaire est dans la
 * collection d'un joueur. Les brouillons n'y sont jamais, même donnés par le MJ.
 */
export async function catalog(): Promise<Catalog> {
	const rows = await prisma.cardTemplate.findMany({
		where: { status: { not: 'brouillon' }, rarity: { lt: UNIQUE_RARITY }, copies: { some: { ownerId: { not: null } } } },
		select: { type: true, rarity: true, face: true }
	});
	const out: Catalog = { lineages: {}, types: {}, maxRarity: 0 };
	for (const t of rows) {
		const type: CardType = isCardType(t.type) ? t.type : 'objet';
		out.types[type] = (out.types[type] ?? 0) + 1;
		out.maxRarity = Math.max(out.maxRarity, t.rarity);
		for (const l of parseDragons(readFace(t.face, type, t.rarity).dragons) as Dragon[]) out.lineages[l] = (out.lineages[l] ?? 0) + 1;
	}
	return out;
}
