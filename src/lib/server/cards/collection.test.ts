// Albums d'une collection : l'album Hors-Séries réunit les cartes sans série du joueur, et elles
// seules, sans numéro ni case vide ; les albums des séries ne changent pas.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultFace } from '$lib/cards/types';
import { db, resetDb } from './testing/fake-db';

vi.mock('$lib/server/prisma', async () => ({ prisma: (await import('./testing/fake-db')).fakePrisma }));

const { collectionOf, HORS_SERIE_ALBUM } = await import('./collection');

const SERENA = { id: 1, isAdmin: false };
const LYRA = { id: 2, isAdmin: false };

function template(id: number, name: string, rarity: number, setId: number | null) {
	const face = { ...defaultFace('personnage', rarity), text: `VERSO ${name}` };
	return { id, setId, number: setId ? id : null, type: 'personnage', rarity, name, status: 'retiree', maxPrints: null, printed: 1, face };
}

function card(id: number, templateId: number, ownerId: number) {
	return { id, templateId, ownerId, serial: id, wear: 0.1, origin: 'mj', pinned: false, obtainedAt: new Date(0) };
}

beforeEach(() => {
	resetDb();
	db.players.push(
		{ id: 1, login: 'serena_login', character: { name: 'Serena', image: null } },
		{ id: 2, login: 'lyra_login', character: { name: 'Lyra', image: null } }
	);
	db.sets.push({ id: 1, name: 'Arc I', code: 'ARC1', color: '#e5b8cc', logo: null, sortOrder: 0 });
	db.templates.push(
		template(1, 'Adam', 2, 1),
		template(2, 'Kanna', 3, 1),
		template(20, 'Aube', 1, null),
		template(21, 'Zéphyr', 4, null),
		template(22, 'Éclat', 4, null),
		template(23, 'Gâteau d’anniversaire', 5, null),
		template(24, 'Jamais donnée', 3, null)
	);
	db.cards.push(card(100, 1, 1), card(101, 20, 1), card(102, 21, 1), card(103, 21, 1), card(104, 22, 1), card(105, 23, 1), card(200, 2, 2));
});

describe('album Hors-Séries', () => {
	it('vient en dernier, avec toutes les cartes sans série du joueur et elles seules', async () => {
		const { album } = await collectionOf(1, SERENA);
		expect(album.map((a) => a.name)).toEqual(['Arc I', 'Hors-Séries']);
		const outside = album[1];
		expect(outside).toMatchObject({ id: HORS_SERIE_ALBUM, code: 'HS', horsSerie: true });
		// Plus rares d'abord, puis par nom (accents compris) ; ni numéro, ni carte jamais obtenue.
		expect(outside.slots).toEqual([
			{ number: null, rarity: 5, templateId: 23, owned: 1 },
			{ number: null, rarity: 4, templateId: 22, owned: 1 },
			{ number: null, rarity: 4, templateId: 21, owned: 2 },
			{ number: null, rarity: 1, templateId: 20, owned: 1 }
		]);
	});

	it('ne change pas l’album d’une série', async () => {
		const { album } = await collectionOf(1, SERENA);
		expect(album[0]).toMatchObject({ id: 1, slots: [{ number: 1, templateId: 1, owned: 1 }, { number: 2, templateId: 2, owned: 0 }] });
		expect(album[0].horsSerie).toBeUndefined();
	});

	it('n’existe pas pour un joueur sans carte hors série', async () => {
		const { album } = await collectionOf(2, LYRA);
		expect(album.map((a) => a.name)).toEqual(['Arc I']);
	});

	it('garde scellé le verso des cartes qu’un autre joueur n’a jamais eues', async () => {
		const collection = await collectionOf(1, LYRA);
		expect(collection.album.at(-1)!.slots.map((s) => s.templateId)).toContain(23);
		expect(collection.templates[23].sealed).toBe(true);
		expect(JSON.stringify(collection)).not.toContain('VERSO Gâteau');
	});
});
