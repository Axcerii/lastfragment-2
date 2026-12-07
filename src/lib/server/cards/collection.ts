// Collection d'un joueur : ses exemplaires, et l'album de chaque série (cases manquantes comprises).
// Les modèles ne sont envoyés qu'une fois chacun, même avec dix exemplaires du même.

import { UNIQUE_RARITY, type CopyView, type OwnedCard, type TemplateView } from '$lib/cards/types';
import { prisma } from '../prisma';
import { CardError } from './settings';
import { backReader, forReader, ownedForReader, READ_ALL, type Viewer } from './secrets';
import {
	COLLECTOR_SELECT,
	collectorView,
	copyView,
	COPY_INCLUDE,
	ownedView,
	setTotals,
	templateView,
	type CollectorView
} from './views';

export const MAX_PINNED = 6;

/** Dernier album ouvert, retenu par le navigateur (voir CollectionView) : rouvert d'emblée. */
export function albumCookie(cookies: { get(name: string): string | undefined }): number | null {
	const value = cookies.get('cartes_album');
	return value && /^\d{1,9}$/.test(value) ? Number(value) : null;
}

export interface AlbumSlot {
	/** Numéro dans la série ; null dans l'album Hors-Séries, qui ne numérote pas ses cartes. */
	number: number | null;
	rarity: number;
	templateId: number;
	/** Exemplaires possédés de cette carte. */
	owned: number;
}

export interface AlbumSet {
	id: number;
	name: string;
	code: string;
	color: string;
	logo: string | null;
	slots: AlbumSlot[];
	/**
	 * Album Hors-Séries : les cartes sans série que le joueur possède, et elles seules (ni case vide
	 * ni pourcentage : il ne se complète pas). Toujours le dernier.
	 */
	horsSerie?: true;
}

/** Id de l'album Hors-Séries : aucune série n'a l'id 0 (auto-incrément à partir de 1). */
export const HORS_SERIE_ALBUM = 0;

/** Album Hors-Séries, ou null si le joueur n'a aucune carte sans série. Plus rares d'abord, puis par nom. */
function horsSerieAlbum(
	cards: { templateId: number; template: { setId: number | null; rarity: number; name: string } }[],
	counts: Map<number, number>
): AlbumSet | null {
	const outside = new Map<number, { rarity: number; name: string }>();
	for (const card of cards) if (card.template.setId === null) outside.set(card.templateId, card.template);
	if (outside.size === 0) return null;
	const slots = [...outside]
		.sort(([, a], [, b]) => b.rarity - a.rarity || a.name.localeCompare(b.name, 'fr'))
		.map(([templateId, t]) => ({ number: null, rarity: t.rarity, templateId, owned: counts.get(templateId) ?? 0 }));
	return { id: HORS_SERIE_ALBUM, name: 'Hors-Séries', code: 'HS', color: '#cfdfc4', logo: null, slots, horsSerie: true };
}

export interface Collection {
	owner: CollectorView;
	templates: Record<number, TemplateView>;
	copies: (CopyView & { templateId: number })[];
	album: AlbumSet[];
}

/**
 * Collection de `playerId` vue par `viewer` : le verso des cartes que `viewer` n'a jamais eues
 * est scellé (voir secrets.ts). Sa propre collection se lit entièrement.
 */
export async function collectionOf(playerId: number, viewer: Viewer | null): Promise<Collection> {
	const owner = await prisma.player.findUnique({ where: { id: playerId }, select: COLLECTOR_SELECT });
	if (!owner) throw new CardError('Ce joueur n’existe pas.', 404);
	const canRead = viewer?.id === playerId ? READ_ALL : await backReader(viewer);

	const [cards, totals, sets] = await Promise.all([
		prisma.card.findMany({
			where: { ownerId: playerId },
			orderBy: { id: 'desc' },
			include: COPY_INCLUDE
		}),
		setTotals(),
		prisma.cardSet.findMany({
			orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
			include: {
				templates: {
					where: { status: { not: 'brouillon' }, number: { not: null } },
					select: { id: true, number: true, rarity: true },
					orderBy: { number: 'asc' }
				}
			}
		})
	]);

	const templates: Record<number, TemplateView> = {};
	const counts = new Map<number, number>();
	for (const card of cards) {
		templates[card.templateId] ??= forReader(templateView(card.template, totals), canRead);
		counts.set(card.templateId, (counts.get(card.templateId) ?? 0) + 1);
	}

	const album: AlbumSet[] = sets
		.filter((s) => s.templates.some((t) => t.rarity < UNIQUE_RARITY || counts.has(t.id)))
		.map((s) => ({
			id: s.id,
			name: s.name,
			code: s.code,
			color: s.color,
			logo: s.logo,
			// Une Unique pas encore obtenue reste secrète : ni sa case, ni son numéro.
			slots: s.templates
				.filter((t) => t.rarity < UNIQUE_RARITY || counts.has(t.id))
				.map((t) => ({
					number: t.number,
					rarity: t.rarity,
					templateId: t.id,
					owned: counts.get(t.id) ?? 0
				}))
		}));
	const outside = horsSerieAlbum(cards, counts);
	if (outside) album.push(outside);

	return {
		owner: collectorView(owner),
		templates,
		copies: cards.map((c) => ({ ...copyView(c), templateId: c.templateId })),
		album
	};
}

/** Exemplaires par page dans les listes paginées côté serveur (échanges). */
export const COPIES_PAGE = 24;

export interface CopiesPage {
	templates: Record<number, TemplateView>;
	copies: (CopyView & { templateId: number })[];
	total: number;
	/** Page renvoyée, à partir de 0 (ramenée dans les bornes). */
	page: number;
	pages: number;
}

/**
 * Une page des exemplaires de `playerId`, filtrés par nom de carte, les plus rares d'abord puis
 * les mieux conservés. Pour les écrans qui n'ont pas besoin de toute la collection d'un coup :
 * un joueur à plusieurs milliers de cartes ne doit pas tout faire charger. Mêmes règles de
 * secret que `collectionOf`. Sert aux échanges : les cartes parties en expédition n'y sont pas.
 */
export async function copiesPage(
	playerId: number,
	viewer: Viewer | null,
	{ query = '', page = 0, size = COPIES_PAGE }: { query?: string; page?: number; size?: number } = {}
): Promise<CopiesPage> {
	const name = query.trim().slice(0, 60);
	// Interclassement MySQL par défaut : « contains » ignore déjà la casse et les accents.
	const where = { ownerId: playerId, away: { is: null }, ...(name ? { template: { name: { contains: name } } } : {}) };
	const [total, canRead, totals] = await Promise.all([
		prisma.card.count({ where }),
		viewer?.id === playerId ? READ_ALL : backReader(viewer),
		setTotals()
	]);
	const pages = Math.max(1, Math.ceil(total / size));
	const current = Math.min(pages - 1, Math.max(0, Math.floor(page)));
	const cards = await prisma.card.findMany({
		where,
		orderBy: [{ template: { rarity: 'desc' } }, { wear: 'asc' }, { id: 'asc' }],
		skip: current * size,
		take: size,
		include: COPY_INCLUDE
	});
	const templates: Record<number, TemplateView> = {};
	for (const card of cards) templates[card.templateId] ??= forReader(templateView(card.template, totals), canRead);
	return {
		templates,
		copies: cards.map((c) => ({ ...copyView(c), templateId: c.templateId })),
		total,
		page: current,
		pages
	};
}

/** Met en vitrine (ou retire) un exemplaire ; six au plus. */
export async function togglePin(cardId: number, playerId: number) {
	const card = await prisma.card.findUnique({ where: { id: cardId }, select: { ownerId: true, pinned: true } });
	if (!card || card.ownerId !== playerId) throw new CardError('Cette carte ne t’appartient pas.', 403);
	if (!card.pinned) {
		const pinned = await prisma.card.count({ where: { ownerId: playerId, pinned: true } });
		if (pinned >= MAX_PINNED) throw new CardError(`${MAX_PINNED} cartes au plus en vitrine.`);
	}
	await prisma.card.updateMany({ where: { id: cardId, ownerId: playerId }, data: { pinned: !card.pinned } });
}

/**
 * Vitrines de joueurs : leurs cartes épinglées (six au plus chacun), pour leur profil et la fiche
 * publique de leur personnage. Aux pages appelantes de vérifier que le jeu est visible du visiteur.
 * Le verso des cartes que `viewer` n'a jamais eues est scellé.
 */
export async function showcaseOf(playerIds: number[], viewer: Viewer | null): Promise<Map<number, OwnedCard[]>> {
	const result = new Map<number, OwnedCard[]>();
	if (playerIds.length === 0) return result;
	const [cards, totals, canRead] = await Promise.all([
		prisma.card.findMany({
			where: { ownerId: { in: playerIds }, pinned: true },
			orderBy: { id: 'asc' },
			include: COPY_INCLUDE
		}),
		setTotals(),
		backReader(viewer)
	]);
	for (const card of cards) {
		const list = result.get(card.ownerId!) ?? [];
		if (list.length < MAX_PINNED) list.push(ownedForReader(ownedView(card, totals), canRead));
		result.set(card.ownerId!, list);
	}
	return result;
}
