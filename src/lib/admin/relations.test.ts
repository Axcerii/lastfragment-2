import { describe, expect, it } from 'vitest';
import { parseRows, planRows, toRows, type RelationRecord } from './relations';

const A = 1;
const rec = (id: number, characterId: number, relatedId: number, info: string): RelationRecord => ({
	id,
	characterId,
	relatedId,
	info
});

describe('toRows', () => {
	it('une ligne dans un sens ou dans l’autre : un seul texte', () => {
		expect(toRows(A, [rec(1, A, 2, 'Sœurs'), rec(2, 3, A, 'Rivale')])).toEqual([
			{ other: 2, info: 'Sœurs', back: '' },
			{ other: 3, info: 'Rivale', back: '' }
		]);
	});

	it('deux lignes : le texte de cette fiche, puis celui de l’autre', () => {
		expect(toRows(A, [rec(5, 2, A, 'Élève'), rec(4, A, 2, 'Mentor')])).toEqual([{ other: 2, info: 'Mentor', back: 'Élève' }]);
	});

	it('ignore une ligne d’un personnage vers lui-même', () => {
		expect(toRows(A, [rec(1, A, A, 'Moi')])).toEqual([]);
	});
});

describe('parseRows', () => {
	it('lit les lignes', () => {
		expect(parseRows(['2', '3'], [' Sœurs ', 'Mentor'], ['', 'Élève'], A)).toEqual({
			ok: true,
			rows: [
				{ other: 2, info: 'Sœurs', back: '' },
				{ other: 3, info: 'Mentor', back: 'Élève' }
			]
		});
	});

	it('un second texte identique au premier est oublié', () => {
		expect(parseRows(['2'], ['Sœurs'], ['Sœurs'], A)).toEqual({ ok: true, rows: [{ other: 2, info: 'Sœurs', back: '' }] });
	});

	it('refuse les saisies invalides', () => {
		expect(parseRows([''], ['x'], [''], A).ok).toBe(false); // personnage non choisi
		expect(parseRows(['1'], ['x'], [''], A).ok).toBe(false); // lui-même
		expect(parseRows(['2', '2'], ['x', 'y'], ['', ''], A).ok).toBe(false); // doublon
		expect(parseRows(['2'], ['  '], [''], A).ok).toBe(false); // texte vide
		expect(parseRows(['2'], ['x'.repeat(256)], [''], A).ok).toBe(false); // trop long
		expect(parseRows(['2'], ['x'], [], A).ok).toBe(false); // formulaire incomplet
	});

	it('à la création, aucun personnage n’est « lui-même »', () => {
		expect(parseRows(['1'], ['x'], [''], null).ok).toBe(true);
	});
});

describe('planRows', () => {
	it('crée ce qui manque, dans le bon sens', () => {
		expect(planRows(A, [], [{ other: 2, info: 'Sœurs', back: '' }, { other: 3, info: 'Mentor', back: 'Élève' }])).toEqual({
			create: [
				{ characterId: A, relatedId: 2, info: 'Sœurs' },
				{ characterId: A, relatedId: 3, info: 'Mentor' },
				{ characterId: 3, relatedId: A, info: 'Élève' }
			],
			update: [],
			remove: []
		});
	});

	it('rien ne change : rien à écrire', () => {
		const existing = [rec(1, A, 2, 'Sœurs'), rec(2, 3, A, 'Rivale'), rec(3, A, 4, 'Mentor'), rec(4, 4, A, 'Élève')];
		expect(planRows(A, existing, toRows(A, existing))).toEqual({ create: [], update: [], remove: [] });
	});

	it('garde une ligne écrite depuis l’autre fiche, et la retouche sur place', () => {
		expect(planRows(A, [rec(7, 3, A, 'Rivale')], [{ other: 3, info: 'Ennemie', back: '' }])).toEqual({
			create: [],
			update: [{ id: 7, info: 'Ennemie' }],
			remove: []
		});
	});

	it('un seul texte pour deux lignes : la ligne inverse part', () => {
		expect(planRows(A, [rec(1, A, 2, 'Mentor'), rec(2, 2, A, 'Élève')], [{ other: 2, info: 'Amis', back: '' }])).toEqual({
			create: [],
			update: [{ id: 1, info: 'Amis' }],
			remove: [2]
		});
	});

	it('un second texte ajouté sur une ligne venue de l’autre fiche', () => {
		expect(planRows(A, [rec(7, 3, A, 'Rivale')], [{ other: 3, info: 'Rivale', back: 'Proie' }])).toEqual({
			create: [{ characterId: A, relatedId: 3, info: 'Rivale' }],
			update: [{ id: 7, info: 'Proie' }],
			remove: []
		});
	});

	it('un personnage retiré de la liste : ses lignes partent dans les deux sens', () => {
		expect(planRows(A, [rec(1, A, 2, 'Mentor'), rec(2, 2, A, 'Élève'), rec(3, 5, A, 'Sœurs')], [])).toEqual({
			create: [],
			update: [],
			remove: [1, 2, 3]
		});
	});
});
