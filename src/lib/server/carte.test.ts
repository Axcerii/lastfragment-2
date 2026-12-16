import { describe, expect, it } from 'vitest';
import { zoneById } from '$lib/carte/zones';
import { PlaceError, readCoordinate, readId, readLinks, readPoints, readRoutePoints, readTravelForm, routeCountries } from './carte';

describe('readPoints', () => {
	it('lit un tracé et arrondit ses sommets', () => {
		expect(readPoints('[[10.123,20],[30,40],[50,60.06]]')).toEqual([
			[10.1, 20],
			[30, 40],
			[50, 60.1]
		]);
	});

	it('borne les sommets autour du dessin', () => {
		const [p] = readPoints('[[-9999,99999],[1,1],[2,2]]');
		expect(p).toEqual([-200, 2000]);
	});

	it('refuse un tracé trop court ou illisible', () => {
		expect(() => readPoints('[[1,1],[2,2]]')).toThrow(PlaceError);
		expect(() => readPoints('pas du json')).toThrow(PlaceError);
		expect(() => readPoints('[[1,1],[2,"x"],[3,3]]')).toThrow(PlaceError);
		expect(() => readPoints('{"a":1}')).toThrow(PlaceError);
	});
});

describe('readLinks', () => {
	const form = (rows: [string, string][]) => {
		const f = new FormData();
		for (const [other, info] of rows) {
			f.append('links_other', other);
			f.append('links_info', info);
		}
		return f;
	};

	it('lit les personnages et leur rôle', () => {
		expect(readLinks(form([['3', ' Maire '], ['7', 'Habitante']]))).toEqual([
			{ characterId: 3, info: 'Maire' },
			{ characterId: 7, info: 'Habitante' }
		]);
	});

	it('refuse un personnage en double, sans rôle ou absent', () => {
		expect(() => readLinks(form([['3', 'Maire'], ['3', 'Habitant']]))).toThrow(/déjà lié/);
		expect(() => readLinks(form([['3', '  ']]))).toThrow(/rôle/);
		expect(() => readLinks(form([['', 'Maire']]))).toThrow(/choisissez/);
	});
});

describe('readRoutePoints', () => {
	it('accepte un chemin de deux points', () => {
		expect(readRoutePoints('[[1,2],[3.04,4]]')).toEqual([
			[1, 2],
			[3, 4]
		]);
		expect(() => readRoutePoints('[[1,2]]')).toThrow(PlaceError);
	});
});

describe('routeCountries', () => {
	it('relève les pays traversés, même entre deux sommets', () => {
		const a = zoneById('augeaime')!.label;
		const s = zoneById('saxifra')!.label;
		expect(routeCountries([[a.x, a.y], [s.x, s.y]])).toEqual(expect.arrayContaining(['augeaime', 'saxifra']));
		expect(routeCountries([[5, 5], [40, 5]])).toEqual([]);
	});
});

describe('readTravelForm', () => {
	const form = (width: string, modes: [string, string, string, string][]) => {
		const f = new FormData();
		f.set('widthKm', width);
		for (const [id, name, speed, on] of modes) {
			f.append('mode_id', id);
			f.append('mode_name', name);
			f.append('mode_speed', speed);
			f.append('mode_on', on);
		}
		return f;
	};

	it('lit la largeur et les modes, avec des identifiants uniques', () => {
		expect(
			readTravelForm(
				form('2 400,5'.replace(' ', ''), [
					['pied', 'À pied', '30', 'terre'],
					['', 'À dos de griffon', '150,5', 'air'],
					['pied', 'Pied bis', '20', 'terre']
				])
			)
		).toEqual({
			widthKm: 2400.5,
			modes: [
				{ id: 'pied', name: 'À pied', speed: 30, on: 'terre' },
				{ id: 'a-dos-de-griffon', name: 'À dos de griffon', speed: 150.5, on: 'air' },
				{ id: 'pied-bis', name: 'Pied bis', speed: 20, on: 'terre' }
			]
		});
	});

	it('refuse ce qui ne va pas', () => {
		expect(() => readTravelForm(form('5', [['a', 'A', '1', 'terre']]))).toThrow(PlaceError);
		expect(() => readTravelForm(form('3200', []))).toThrow(PlaceError);
		expect(() => readTravelForm(form('3200', [['a', ' ', '1', 'terre']]))).toThrow(PlaceError);
		expect(() => readTravelForm(form('3200', [['a', 'A', '0', 'terre']]))).toThrow(PlaceError);
		expect(() => readTravelForm(form('3200', [['a', 'A', '10', 'lune']]))).toThrow(PlaceError);
	});
});

describe('readId et readCoordinate', () => {
	it('un identifiant est un entier positif écrit en chiffres', () => {
		expect(readId('12')).toBe(12);
		expect(readId(' 7 ')).toBe(7);
		for (const raw of ['', '0', '-1', '1.5', '1e3', '0x10', '12abc', '1 OR 1=1', '99999999999', null])
			expect(() => readId(raw)).toThrow(PlaceError);
		expect(() => readId(new File(['1'], 'x'))).toThrow(PlaceError);
	});

	it('une coordonnée est un nombre fini', () => {
		expect(readCoordinate('12.5')).toBe(12.5);
		for (const raw of ['', 'NaN', 'Infinity', 'abc', null]) expect(() => readCoordinate(raw)).toThrow(PlaceError);
	});
});
