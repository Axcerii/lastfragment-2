// Carte d'Arthera (/outils/carte) : les actions du MJ et ce que reçoit chaque visiteur. On vérifie
// qu'un joueur ou un visiteur ne peut rien modifier, qu'une requête trafiquée est refusée sans rien
// toucher, et qu'un joueur ne reçoit rien de ce qui lui est caché (lieux, chemins, personnages).

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;

const db = {
	places: [] as Row[],
	links: [] as Row[],
	routes: [] as Row[],
	settings: [] as Row[],
	characters: [] as Row[]
};

// ─── Base factice : seulement les requêtes Prisma de $lib/server/carte ───

function matches(row: Row, where: Row | undefined): boolean {
	if (!where) return true;
	return Object.entries(where).every(([key, cond]) => {
		if (cond !== null && typeof cond === 'object' && 'in' in cond) return (cond.in as unknown[]).includes(row[key]);
		return row[key] === cond;
	});
}

const nextId = (rows: Row[]) => rows.reduce((max, r) => Math.max(max, r.id ?? 0), 0) + 1;

function table(rows: () => Row[], defaults: Row, extend: (row: Row, args: Row) => Row = (row) => row, onDelete?: (row: Row) => void) {
	const read = (row: Row, args: Row = {}) => extend({ ...row }, args);
	return {
		findMany: async (args: Row = {}) => rows().filter((r) => matches(r, args.where)).map((r) => read(r, args)),
		findUnique: async (args: Row) => {
			const row = rows().find((r) => matches(r, args.where));
			return row ? read(row, args) : null;
		},
		count: async (args: Row = {}) => rows().filter((r) => matches(r, args.where)).length,
		create: async ({ data }: Row) => {
			const row = { ...defaults, ...data, id: nextId(rows()) };
			rows().push(row);
			return { ...row };
		},
		createMany: async ({ data, skipDuplicates }: Row) => {
			let count = 0;
			for (const item of data as Row[]) {
				if (skipDuplicates && item.zone && rows().some((r) => r.zone === item.zone)) continue;
				rows().push({ ...defaults, ...item, id: nextId(rows()) });
				count++;
			}
			return { count };
		},
		update: async ({ where, data }: Row) => {
			const row = rows().find((r) => matches(r, where));
			if (!row) throw new Error('Record to update not found.');
			Object.assign(row, data);
			return { ...row };
		},
		updateMany: async ({ where, data }: Row) => {
			const found = rows().filter((r) => matches(r, where));
			for (const row of found) Object.assign(row, data);
			return { count: found.length };
		},
		upsert: async ({ where, create, update }: Row) => {
			const row = rows().find((r) => matches(r, where));
			if (row) Object.assign(row, update);
			else rows().push({ ...defaults, ...create });
			return { ...(row ?? create) };
		},
		delete: async ({ where }: Row) => {
			const index = rows().findIndex((r) => matches(r, where));
			if (index < 0) throw new Error('Record to delete does not exist.');
			const [row] = rows().splice(index, 1);
			onDelete?.(row);
			return row;
		},
		deleteMany: async ({ where }: Row = {}) => {
			const keep = rows().filter((r) => !matches(r, where));
			const count = rows().length - keep.length;
			rows().splice(0, rows().length, ...keep);
			return { count };
		}
	};
}

const fakePrisma: Row = {
	mapPlace: table(
		() => db.places,
		{ zone: null, country: null, signature: null, shape: null, color: null, visible: true, image: null, ink: null, x: 0, y: 0 },
		(row, args) =>
			args.include?.characters
				? {
						...row,
						characters: db.links
							.filter((l) => l.placeId === row.id)
							.map((l) => ({ ...l, character: db.characters.find((c) => c.id === l.characterId) }))
					}
				: row,
		// Supprimer un lieu supprime ses liens (ON DELETE CASCADE).
		(row) => db.links.splice(0, db.links.length, ...db.links.filter((l) => l.placeId !== row.id))
	),
	mapPlaceCharacter: table(
		() => db.links,
		{},
		(row, args) => (args.include?.place ? { ...row, place: db.places.find((p) => p.id === row.placeId) } : row)
	),
	mapRoute: table(() => db.routes, { name: '', pace: 1, description: '', countries: '', visible: true }),
	mapSettings: table(() => db.settings, {}),
	character: table(() => db.characters, {}),
	$transaction: async (run: (tx: Row) => Promise<unknown>) => {
		// Comme MySQL : une transaction qui échoue ne laisse rien derrière elle.
		const before = structuredClone(db);
		try {
			return await run(fakePrisma);
		} catch (e) {
			Object.assign(db, before);
			throw e;
		}
	}
};

vi.mock('$lib/server/prisma', () => ({ prisma: fakePrisma }));
vi.mock('$lib/server/uploads', () => {
	class UploadError extends Error {}
	return { UploadError, removeUpload: vi.fn(async () => {}), uploadDir: () => 'uploads' };
});
// L'image n'est pas réencodée ici (sharp n'est pas chargé) : on garde la vérification du format.
vi.mock('$lib/server/cards/images', async () => {
	const { UploadError } = await import('$lib/server/uploads');
	return {
		saveWebpImage: vi.fn(async (file: File) => {
			if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'].includes(file.type))
				throw new UploadError('Format non pris en charge (jpg, png, webp, gif, svg).');
			return `/uploads/carte/${file.name}.webp`;
		})
	};
});

const page = await import('../../routes/outils/carte/+page.server');
const { placesOfCharacter } = await import('./carte');
const { removeUpload } = await import('./uploads');
const { saveWebpImage } = await import('./cards/images');
const { ZONES } = await import('$lib/carte/zones');

// ─── Aides ───

const mj = { id: 1, login: 'mj', role: 10, characterId: null, isAdmin: true };
const player = { id: 2, login: 'joueur', role: 0, characterId: null, isAdmin: false };

type Action = keyof typeof page.actions;

function call(action: Action, fields: Record<string, string | File>, user: Row | null = mj) {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.append(key, value);
	const request = new Request(`http://localhost/outils/carte?/${action}`, { method: 'POST', body });
	return page.actions[action]({ request, locals: { user }, params: {} } as never) as Promise<Row>;
}

const load = (user: Row | null) => page.load({ locals: { user } } as never) as Promise<Row>;

const zone = (id: string) => ZONES.find((z) => z.id === id)!;
/** Un point bien à l'intérieur d'un pays du dessin. */
const inside = (id: string) => ({ x: String(zone(id).label.x), y: String(zone(id).label.y) });

const place = (fields: Row) => {
	const row = {
		zone: null,
		signature: null,
		description: '',
		shape: null,
		color: null,
		visible: true,
		image: null,
		ink: null,
		...fields,
		id: nextId(db.places)
	};
	db.places.push(row);
	return row;
};

const snapshot = () => JSON.stringify(db);

beforeEach(async () => {
	for (const list of Object.values(db)) list.length = 0;
	vi.mocked(removeUpload).mockClear();
	vi.mocked(saveWebpImage).mockClear();
	db.characters.push(
		{ id: 1, name: 'Adam', signature: null, title: null, image: null, country: 'Augeaime', dead: false, visibility: true, censored: false },
		{ id: 2, name: 'Secrète', signature: null, title: null, image: null, country: 'Augeaime', dead: false, visibility: false, censored: false },
		{ id: 3, name: 'Censuré', signature: null, title: null, image: null, country: 'Augeaime', dead: false, visibility: true, censored: true }
	);
	// Les pays : créés par la première lecture de la carte (Augeaime et Saxifra ouverts).
	await load(mj);
});

// ─── Accès ───

describe('actions de la carte : réservées au MJ', () => {
	const actions = Object.keys(page.actions) as Action[];

	it('couvre toutes les actions de la page', () => {
		expect(actions.sort()).toEqual(['move', 'remove', 'route', 'routeRemove', 'routeVisible', 'save', 'travel', 'visible']);
	});

	it.each(actions)('« %s » renvoie un visiteur vers la connexion sans rien toucher', async (action) => {
		const before = snapshot();
		await expect(call(action, { id: '1', kind: 'ville', name: 'X', x: '10', y: '10' }, null)).rejects.toMatchObject({
			status: 303,
			location: '/auth/login'
		});
		expect(snapshot()).toBe(before);
	});

	it.each(actions)('« %s » est refusée à un joueur sans rien toucher', async (action) => {
		const before = snapshot();
		await expect(call(action, { id: '1', kind: 'ville', name: 'X', x: '10', y: '10', visible: 'on' }, player)).rejects.toMatchObject({
			status: 403
		});
		expect(snapshot()).toBe(before);
	});
});

// ─── Saisies trafiquées ───

describe('saisies trafiquées : refusées (400), rien n’est modifié', () => {
	const refused = async (action: Action, fields: Record<string, string | File>) => {
		const before = snapshot();
		const result = await call(action, fields);
		expect(result).toMatchObject({ status: 400 });
		expect(typeof result.data.error).toBe('string');
		expect(snapshot()).toBe(before);
	};

	it('identifiants : seulement des entiers positifs, d’un lieu qui existe', async () => {
		for (const id of ['', '0', '-3', '1.5', '1e3', '1 OR 1=1', '99999999999', 'abc']) await refused('visible', { id, visible: 'on' });
		await refused('visible', { id: '999', visible: 'on' });
		await refused('routeVisible', { id: '999', visible: 'on' });
		await refused('save', { id: '999', kind: 'ville', name: 'X', ...inside('augeaime') });
	});

	it('lieux : type, nom, couleurs et position vérifiés', async () => {
		await refused('save', { kind: 'dragon', name: 'X', ...inside('augeaime') });
		await refused('save', { kind: 'pays', name: 'Nouveau pays', ...inside('augeaime') });
		const town = place({ kind: 'ville', name: 'Rosebourg', country: 'augeaime', x: 1, y: 1 });
		await refused('save', { id: String(town.id), kind: 'pays', name: 'Rosebourg', ...inside('augeaime') });
		await refused('save', { id: String(town.id), kind: 'territoire', name: 'Rosebourg', shape: '[[0,0],[10,0],[0,10]]' });
		await refused('save', { kind: 'ville', name: '   ', ...inside('augeaime') });
		await refused('save', { kind: 'ville', name: 'x'.repeat(256), ...inside('augeaime') });
		await refused('save', { kind: 'ville', name: 'X' });
		await refused('save', { kind: 'ville', name: 'X', ink: 'red; background: url(//evil)', ...inside('augeaime') });
		await refused('save', { kind: 'ville', name: 'X', ink: '#123456', ...inside('augeaime') });
		await refused('save', { kind: 'territoire', name: 'X', color: 'url(javascript:alert(1))', shape: '[[0,0],[10,0],[0,10]]' });
		await refused('save', { kind: 'territoire', name: 'X', shape: '[[0,0],[10,0]]' });
		await refused('save', { kind: 'ville', name: 'X', links_other: '1', ...inside('augeaime') });
		await refused('save', { kind: 'ville', name: 'X', links_other: '42', links_info: 'Maire', ...inside('augeaime') });
	});

	it('déplacements : un nombre fini, et seulement pour un jeton', async () => {
		const town = place({ kind: 'ville', name: 'Rosebourg', country: 'augeaime', x: 100, y: 100 });
		const land = db.places.find((p) => p.kind === 'pays')!;
		for (const x of ['', 'NaN', 'Infinity', 'abc']) await refused('move', { id: String(town.id), x, y: '10' });
		await refused('move', { id: String(land.id), x: '10', y: '10' });
	});

	it('un pays ne se supprime pas', async () => {
		await refused('remove', { id: String(db.places.find((p) => p.kind === 'pays')!.id) });
	});

	it('chemins : type, allure, tracé et note vérifiés', async () => {
		const points = '[[10,10],[20,20]]';
		await refused('route', { kind: 'route', pace: '1', points });
		for (const km of ['', 'abc', '0', '-5', '100001', 'Infinity', '1e9']) await refused('route', { kind: 'route', pace: '1', points, km });
		await refused('route', { kind: 'tunnel', pace: '1', points, km: '10' });
		await refused('route', { kind: 'route', km: '10', pace: '2', points });
		await refused('route', { kind: 'route', km: '10', pace: '1', points: '[[10,10]]' });
		await refused('route', { kind: 'route', km: '10', pace: '1', points: JSON.stringify(Array.from({ length: 401 }, (_, i) => [i, i])) });
		await refused('route', { kind: 'route', km: '10', pace: '1', points: '{"x":1}' });
		await refused('route', { kind: 'route', km: '10', pace: '1', points, description: 'x'.repeat(2001) });
	});

	it('réglages des trajets vérifiés', async () => {
		const mode = { mode_id: 'pied', mode_name: 'À pied', mode_speed: '30', mode_on: 'terre' };
		await refused('travel', { widthKm: '0', ...mode });
		await refused('travel', { widthKm: '3200', ...mode, mode_on: 'lune' });
		await refused('travel', { widthKm: '3200', ...mode, mode_speed: '-5' });
		await refused('travel', { widthKm: '3200' });
	});

	it('illustration : un fichier qui n’est pas une image est refusé', async () => {
		const html = new File(['<script>alert(1)</script>'], 'piege.html', { type: 'text/html' });
		await refused('save', { kind: 'ville', name: 'X', image: html, ...inside('augeaime') });
	});
});

// ─── Enregistrements du MJ ───

describe('enregistrements du MJ', () => {
	it('garde la couleur de dragon choisie, en minuscules', async () => {
		const result = await call('save', { kind: 'ville', name: 'Rosebourg', ink: '#E5B8CC', visible: 'on', ...inside('augeaime') });
		const saved = db.places.find((p) => p.id === result.id)!;
		expect(saved).toMatchObject({ ink: '#e5b8cc', country: 'augeaime', visible: true });
	});

	it('remplace l’illustration et supprime l’ancienne, ou la retire', async () => {
		const png = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
		const { id } = await call('save', { kind: 'ville', name: 'Rosebourg', image: png('a'), ...inside('augeaime') });
		expect(db.places.find((p) => p.id === id)!.image).toBe('/uploads/carte/a.webp');

		await call('save', { id: String(id), kind: 'ville', name: 'Rosebourg', image: png('b'), ...inside('augeaime') });
		expect(db.places.find((p) => p.id === id)!.image).toBe('/uploads/carte/b.webp');
		expect(removeUpload).toHaveBeenCalledWith('/uploads/carte/a.webp');

		await call('save', { id: String(id), kind: 'ville', name: 'Rosebourg', image_remove: 'on', ...inside('augeaime') });
		expect(db.places.find((p) => p.id === id)!.image).toBeNull();
		expect(removeUpload).toHaveBeenCalledWith('/uploads/carte/b.webp');
	});

	it('un jeton déplacé emmène les bouts de chemin posés sur lui', async () => {
		const town = place({ kind: 'ville', name: 'Rosebourg', country: 'augeaime', x: 1650, y: 1100 });
		await call('route', { kind: 'route', km: '25', pace: '1', visible: 'on', points: '[[1650,1100],[1700,1150]]' });
		await call('move', { id: String(town.id), x: '1660.04', y: '1104.96' });
		expect(db.routes[0].points[0]).toEqual([1660, 1105]);
		expect(db.routes[0].points[1]).toEqual([1700, 1150]);
		// La longueur saisie ne bouge pas avec le tracé : c'est le MJ qui la choisit.
		expect(db.routes[0].km).toBe(25);
	});

	it('garde la longueur saisie (virgule acceptée), au dixième de km', async () => {
		await call('route', { kind: 'route', km: ' 42,57 ', pace: '1', points: '[[10,10],[20,20]]' });
		expect(db.routes[0].km).toBe(42.6);
	});

	it('supprimer un lieu supprime ses liens et son illustration', async () => {
		const town = place({ kind: 'ville', name: 'Rosebourg', country: 'augeaime', x: 1, y: 1, image: '/uploads/carte/r.webp' });
		db.links.push({ id: 1, placeId: town.id, characterId: 1, info: 'Maire' });
		await call('remove', { id: String(town.id) });
		expect(db.places.some((p) => p.id === town.id)).toBe(false);
		expect(db.links).toHaveLength(0);
		expect(removeUpload).toHaveBeenCalledWith('/uploads/carte/r.webp');
	});
});

// ─── Ce que reçoit chaque visiteur ───

describe('ce que reçoit un joueur', () => {
	let town: Row, hiddenVillage: Row, closedTown: Row;

	beforeEach(() => {
		const vulcain = db.places.find((p) => p.zone === 'vulcain')!;
		Object.assign(vulcain, { description: 'Secret du MJ', signature: 'Secret', image: '/uploads/carte/v.webp' });
		const a = zone('augeaime').label;
		town = place({ kind: 'ville', name: 'Rosebourg', country: 'augeaime', x: a.x, y: a.y });
		hiddenVillage = place({ kind: 'village', name: 'Caché', country: 'augeaime', x: a.x + 40, y: a.y, visible: false });
		closedTown = place({ kind: 'ville', name: 'Fournaise', country: 'vulcain', x: 2313, y: 974 });
		db.links.push(
			{ id: 1, placeId: town.id, characterId: 1, info: 'Maire' },
			{ id: 2, placeId: town.id, characterId: 2, info: 'Espionne' },
			{ id: 3, placeId: town.id, characterId: 3, info: 'Habitant' },
			{ id: 4, placeId: hiddenVillage.id, characterId: 1, info: 'Protecteur' }
		);
		const route = (id: number, fields: Row) =>
			db.routes.push({ id, name: '', kind: 'route', pace: 1, description: '', countries: 'augeaime', visible: true, ...fields });
		route(1, { points: [[a.x, a.y], [a.x + 10, a.y + 10]] });
		route(2, { points: [[a.x, a.y], [a.x - 10, a.y]], visible: false });
		route(3, { points: [[a.x, a.y], [2313, 974]], countries: 'augeaime,vulcain' });
		route(4, { points: [[a.x, a.y], [a.x + 40, a.y]] });
		// Frôle la frontière d'un pays fermé, mais ses lieux sont tous montrés.
		route(5, { points: [[a.x, a.y], [a.x + 20, a.y + 20]], countries: 'augeaime,vulcain' });
	});

	for (const [who, user] of [
		['un joueur', player],
		['un visiteur', null]
	] as const)
		it(`${who} ne reçoit ni lieu caché, ni lieu d’un pays fermé, ni personnage caché`, async () => {
			const data = await load(user);
			const ids = data.places.map((p: Row) => p.id);
			expect(ids).toContain(town.id);
			expect(ids).not.toContain(hiddenVillage.id);
			expect(ids).not.toContain(closedTown.id);
			expect(data.places.find((p: Row) => p.id === town.id).links.map((l: Row) => l.name)).toEqual(['Adam']);
			expect(data.characters).toEqual([]);

			const vulcain = data.places.find((p: Row) => p.zone === 'vulcain');
			expect(vulcain).toMatchObject({ locked: true, description: '', signature: null, image: null, links: [] });
			expect(JSON.stringify(data)).not.toContain('Secret');

			// Chemins : ni caché, ni vers un lieu caché ou d'un pays fermé ; frôler un pays fermé ne cache pas.
			expect(data.routes.map((r: Row) => r.id)).toEqual([1, 5]);
		});

	it('le MJ reçoit tout, avec la raison de ce qui est caché', async () => {
		const data = await load(mj);
		expect(data.places.map((p: Row) => p.id)).toEqual(expect.arrayContaining([town.id, hiddenVillage.id, closedTown.id]));
		// Rangés par rôle (Espionne, Habitant, Maire), comme les relations d'une fiche.
		expect(data.places.find((p: Row) => p.id === town.id).links.map((l: Row) => [l.name, l.flags])).toEqual([
			['Secrète', ['Caché']],
			['Censuré', ['Censuré']],
			['Adam', []]
		]);
		expect(data.routes.map((r: Row) => r.id)).toEqual([1, 2, 3, 4, 5]);
		expect(data.characters.length).toBe(3);
	});

	it('la fiche d’un personnage ne montre aux joueurs que les lieux qu’ils voient', async () => {
		expect((await placesOfCharacter(1, false)).map((p) => p.id)).toEqual([town.id]);
		const forMj = await placesOfCharacter(1, true);
		expect(forMj.map((p) => [p.id, p.hidden])).toEqual([
			[town.id, false],
			[hiddenVillage.id, true]
		]);
	});
});
