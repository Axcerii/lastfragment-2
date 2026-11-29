import { describe, expect, it } from 'vitest';
import { emptyCriteria } from '$lib/cards/criteria';
import { emblemFor, objectiveLook } from './look';

const o = (criteria: Partial<ReturnType<typeof emptyCriteria>>, count = 1) => ({ criteria: { ...emptyCriteria(), ...criteria }, count, points: 0 });

describe('habillage des demandes de cartes', () => {
	it('un seul critère : une phrase soignée', () => {
		expect(objectiveLook(o({ lineage: 'Goliath' }, 2)).text).toBe('2 cartes de la lignée Goliath');
		expect(objectiveLook(o({ fact: { label: 'Pays', value: 'Augeaime' } })).text).toBe('1 carte avec « Pays : Augeaime » au verso');
	});

	it('plusieurs critères : rien n’est perdu', () => {
		const look = objectiveLook(o({ rarity: 4, type: 'personnage', lineage: 'Goliath', wearMin: 0.9 }));
		expect(look.text).toBe('1 carte Légendaire · Personnage · lignée Goliath · usure ≥ 0,90');
		expect(look.icon).toBe('/dragons/normal/Goliath.svg');
	});

	it('un pays au verso prend son emblème', () => {
		expect(objectiveLook(o({ fact: { label: 'Pays', value: 'Céleste' } })).icon).toBe('/icones/pays/Celeste.svg');
		expect(emblemFor('Les hauteurs de Céleste')).toBe('/icones/pays/Celeste.svg');
		expect(emblemFor('Un endroit perdu')).toBe('/icones/pays/Inconnu.svg');
	});
});
