import { describe, expect, it } from 'vitest';
import {
	checkPicks,
	criteriaLineLabel,
	emptyCriteria,
	formatWearBound,
	matchesCriteria,
	readCriteria,
	suggestCards,
	type CardCriteria,
	type CopyFacts
} from './criteria';

const names = { template: (id: number) => ({ 7: 'Lyra' } as Record<number, string>)[id], set: () => 'Arc 1' };

const copy = (over: Partial<CopyFacts> = {}): CopyFacts => ({
	id: 1,
	templateId: 7,
	setId: 1,
	rarity: 4,
	wear: 0.93,
	type: 'personnage',
	lineages: ['Goliath', 'Pura'],
	serial: 12,
	...over
});

const crit = (over: Partial<CardCriteria>): CardCriteria => ({ ...emptyCriteria(), ...over });

describe('critères : lecture', () => {
	it('sans « extended », ignore les critères des quêtes (offres de boutique inchangées)', () => {
		const read = readCriteria({ rarity: 4, type: 'personnage', lineage: 'Goliath', wearMin: 0.9 });
		expect(read).toEqual({ templateId: null, setId: null, rarity: 4, rarityUp: false, wear: null, wearUp: false });
	});

	it('lit les critères des quêtes', () => {
		const read = readCriteria({ rarity: 4, type: 'personnage', lineage: 'Goliath', wearMin: 0.9, serialMax: 10 }, true);
		expect(read).toMatchObject({ rarity: 4, type: 'personnage', lineage: 'Goliath', wearMin: 0.9, serialMax: 10 });
		expect(read).not.toHaveProperty('wearMax');
	});

	it('refuse un type, une lignée ou une usure inconnus', () => {
		expect(readCriteria({ type: 'vaisseau' }, true)).toBeTypeOf('string');
		expect(readCriteria({ lineage: '__proto__' }, true)).toBeTypeOf('string');
		expect(readCriteria({ lineage: 'Inconnu' }, true)).toBeTypeOf('string');
		expect(readCriteria({ wearMin: 1.2 }, true)).toBeTypeOf('string');
		expect(readCriteria({ wearMin: '0.9' }, true)).toBeTypeOf('string');
		expect(readCriteria({ wearMin: 0.8, wearMax: 0.2 }, true)).toBeTypeOf('string');
		expect(readCriteria({ serialMax: 0 }, true)).toBeTypeOf('string');
	});
});

describe('critères : cartes qui conviennent', () => {
	it('« Légendaire Personnage, lignée Goliath, usée à 0,90 ou plus »', () => {
		const c = crit({ rarity: 4, type: 'personnage', lineage: 'Goliath', wearMin: 0.9 });
		expect(matchesCriteria(c, copy())).toBe(true);
		expect(matchesCriteria(c, copy({ wear: 0.899999 }))).toBe(false);
		expect(matchesCriteria(c, copy({ lineages: ['Pura'] }))).toBe(false);
		expect(matchesCriteria(c, copy({ type: 'monstre' }))).toBe(false);
		expect(matchesCriteria(c, copy({ rarity: 3 }))).toBe(false);
	});

	it('les bornes d’usure sont comprises', () => {
		const c = crit({ wearMin: 0.1, wearMax: 0.2 });
		expect(matchesCriteria(c, copy({ wear: 0.1 }))).toBe(true);
		expect(matchesCriteria(c, copy({ wear: 0.2 }))).toBe(true);
		expect(matchesCriteria(c, copy({ wear: 0.2000001 }))).toBe(false);
	});

	it('une carte qui ne dit pas son type, sa lignée ou son numéro ne convient pas à ces critères', () => {
		const bare = { id: 1, templateId: 7, setId: 1, rarity: 4, wear: 0.95 };
		expect(matchesCriteria(crit({ type: 'personnage' }), bare)).toBe(false);
		expect(matchesCriteria(crit({ lineage: 'Goliath' }), bare)).toBe(false);
		expect(matchesCriteria(crit({ serialMax: 50 }), bare)).toBe(false);
		expect(matchesCriteria(crit({ rarity: 4 }), bare)).toBe(true);
	});

	it('numéro d’exemplaire au plus', () => {
		expect(matchesCriteria(crit({ serialMax: 12 }), copy({ serial: 12 }))).toBe(true);
		expect(matchesCriteria(crit({ serialMax: 11 }), copy({ serial: 12 }))).toBe(false);
	});

	it('suggestCards écarte les exemplaires exclus (déjà montrés)', () => {
		const copies = [copy({ id: 1 }), copy({ id: 2, wear: 0.95 })];
		const line = { ...crit({ lineage: 'Goliath' }), count: 1 };
		expect(suggestCards([line], copies, new Set([2]))).toEqual([[1]]);
	});

	it('checkPicks parle de cartes à montrer quand on le lui dit', () => {
		const line = { ...crit({}), count: 1 };
		const result = checkPicks([line], [[]], new Map(), 'montrer');
		expect(result).toEqual({ ok: false, error: 'Il faut exactement 1 carte pour la ligne 1.' });
		expect(checkPicks([line], null, new Map(), 'montrer')).toEqual({ ok: false, error: 'Choisis les cartes à montrer.' });
	});
});

describe('critères : ligne du verso', () => {
	const facts = [
		{ label: 'Pays', value: 'Augeaime (Nord)' },
		{ label: 'Race :', value: 'Humaine' }
	];

	it('libellé identique, valeur contenue, sans majuscules ni accents', () => {
		expect(matchesCriteria(crit({ fact: { label: 'pays', value: 'augeaime' } }), copy({ facts }))).toBe(true);
		expect(matchesCriteria(crit({ fact: { label: 'Race', value: 'humaine' } }), copy({ facts }))).toBe(true);
		expect(matchesCriteria(crit({ fact: { label: 'Pays', value: 'Saxifra' } }), copy({ facts }))).toBe(false);
		expect(matchesCriteria(crit({ fact: { label: 'Paysage', value: 'Augeaime' } }), copy({ facts }))).toBe(false);
		expect(matchesCriteria(crit({ fact: { label: 'Pays', value: 'Augeaime' } }), copy())).toBe(false);
	});

	it('se lit avec les autres critères des quêtes, libellé et valeur requis', () => {
		expect(readCriteria({ type: 'personnage', fact: { label: ' Pays ', value: 'Augeaime' } }, true)).toMatchObject({ type: 'personnage', fact: { label: 'Pays', value: 'Augeaime' } });
		expect(readCriteria({ fact: { label: 'Pays', value: '' } }, true)).toBeTypeOf('string');
		expect(readCriteria({ fact: { label: '', value: '' } }, true)).not.toHaveProperty('fact');
		expect(readCriteria({ fact: { label: 'Pays', value: 'Augeaime' } })).not.toHaveProperty('fact');
	});

	it('se décrit en clair', () => {
		expect(criteriaLineLabel({ ...crit({ rarity: 3, fact: { label: 'Pays', value: 'Augeaime' } }), count: 2 }, names)).toBe('2 cartes Rares · « Pays : Augeaime » au verso');
	});
});

describe('critères : libellés', () => {
	it('formate les bornes d’usure', () => {
		expect(formatWearBound(0.9)).toBe('0,90');
		expect(formatWearBound(0.123456)).toBe('0,123456');
		expect(formatWearBound(1)).toBe('1,00');
	});

	it('décrit une demande précise', () => {
		const label = criteriaLineLabel({ ...crit({ rarity: 4, type: 'personnage', lineage: 'Goliath', wearMin: 0.9 }), count: 1 }, names);
		expect(label).toBe('1 carte Légendaire · Personnage · lignée Goliath · usure ≥ 0,90');
		const many = criteriaLineLabel({ ...crit({ type: 'monstre', wearMax: 0.05, serialMax: 10 }), count: 3 }, names);
		expect(many).toBe('3 cartes Monstres · usure ≤ 0,05 · exemplaire n°10 ou moins');
	});
});
