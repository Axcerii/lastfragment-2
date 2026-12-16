import { describe, expect, it } from 'vitest';
import {
	buildNetwork,
	DEFAULT_TRAVEL,
	formatDays,
	formatKm,
	modeId,
	planTrip,
	readTravelSettings,
	routeEnds,
	routeSeenByPlayers,
	scaleBar,
	type MapRouteView,
	type TravelSettings
} from './trajets';
import type { MapPlaceView } from './types';
import { MAP_WIDTH, type Point } from './zones';

const place = (id: number, x: number, y: number): MapPlaceView => ({
	id,
	kind: 'ville',
	zone: null,
	country: 'augeaime',
	name: `Lieu ${id}`,
	signature: null,
	description: '',
	x,
	y,
	shape: null,
	color: null,
	visible: true,
	locked: false,
	image: null,
	ink: null,
	links: []
});

const route = (id: number, kind: MapRouteView['kind'], points: Point[], pace = 1): MapRouteView => ({
	id,
	name: '',
	kind,
	points,
	pace,
	description: '',
	countries: [],
	visible: true
});

// 1 px du dessin = 1 km.
const settings: TravelSettings = {
	widthKm: MAP_WIDTH,
	modes: [
		{ id: 'pied', name: 'À pied', speed: 30, on: 'terre' },
		{ id: 'cheval', name: 'À cheval', speed: 60, on: 'terre' },
		{ id: 'bateau', name: 'En bateau', speed: 100, on: 'eau' }
	]
};
const [pied, cheval, bateau] = settings.modes;

// A (0,0) — route → B (100,0) — mer → C (100,100) ; et un chemin difficile direct de A à C par (0,100).
const places = [place(1, 0, 0), place(2, 100, 0), place(3, 100, 100), place(4, 3, 4), place(5, 500, 500)];
const routes = [
	route(10, 'route', [
		[0, 0],
		[100, 0]
	]),
	route(11, 'mer', [
		[100, 0],
		[100, 100]
	]),
	route(
		12,
		'chemin',
		[
			[0, 0],
			[0, 100],
			[100, 100]
		],
		0.5
	)
];
const network = buildNetwork(routes, places);

describe('buildNetwork', () => {
	it('relie chaque lieu au sommet de chemin tout proche', () => {
		expect(network.placeNodes.get(1)).toBe('0.0,0.0');
		expect(network.placeNodes.get(4)).toBe('0.0,0.0');
		expect(network.placeNodes.has(5)).toBe(false);
	});

	it('trouve les lieux aux deux bouts d’un chemin', () => {
		expect(routeEnds(network, routes[0])).toEqual({ start: [1, 4], end: [2] });
	});
});

describe('planTrip', () => {
	it('prend le plus rapide, la terre au pas du mode choisi et l’eau en bateau', () => {
		const trip = planTrip(network, settings, 1, 3, pied, bateau)!;
		expect(trip.legs.map((l) => l.route.id)).toEqual([10, 11]);
		expect(trip.km).toBeCloseTo(200);
		expect(trip.split.terre.days).toBeCloseTo(100 / 30);
		expect(trip.split.eau.days).toBeCloseTo(1);
		expect(trip.days).toBeCloseTo(100 / 30 + 1);
	});

	it('sans bateau, reste à terre et tient compte de l’allure', () => {
		const trip = planTrip(network, settings, 1, 3, cheval, null)!;
		expect(trip.legs).toHaveLength(1);
		expect(trip.legs[0].route.id).toBe(12);
		expect(trip.legs[0].points).toEqual([
			[0, 0],
			[0, 100],
			[100, 100]
		]);
		expect(trip.days).toBeCloseTo(200 / (60 * 0.5));
	});

	it('suit l’échelle de la carte', () => {
		const twice = { ...settings, widthKm: MAP_WIDTH * 2 };
		expect(planTrip(network, twice, 1, 2, pied, null)!.km).toBeCloseTo(200);
	});

	it('renvoie null sans chemin', () => {
		expect(planTrip(network, settings, 1, 5, pied, bateau)).toBeNull();
		expect(planTrip(network, settings, 2, 3, pied, null)).not.toBeNull(); // par le chemin, à rebours
		expect(planTrip(buildNetwork([routes[1]], places), settings, 2, 3, pied, null)).toBeNull();
	});
});

describe('routeSeenByPlayers', () => {
	const open = new Set(['augeaime']);
	it('cache un chemin caché, qui traverse un pays fermé ou qui mène à un lieu caché', () => {
		expect(routeSeenByPlayers({ ...routes[0], countries: ['augeaime'] }, open, [])).toBe(true);
		expect(routeSeenByPlayers({ ...routes[0], visible: false }, open, [])).toBe(false);
		expect(routeSeenByPlayers({ ...routes[0], countries: ['augeaime', 'vulcain'] }, open, [])).toBe(false);
		expect(routeSeenByPlayers(routes[0], open, [[100.4, 0]])).toBe(false);
	});
});

describe('readTravelSettings', () => {
	it('prend les réglages par défaut quand il n’y a rien', () => {
		expect(readTravelSettings(null)).toEqual(DEFAULT_TRAVEL);
		expect(readTravelSettings({ widthKm: -3, modes: 'non' })).toEqual(DEFAULT_TRAVEL);
	});

	it('garde les modes valides, une fois chacun', () => {
		const read = readTravelSettings({
			widthKm: 1500,
			modes: [
				{ id: 'griffon', name: ' Griffon ', speed: 200, on: 'air' },
				{ id: 'griffon', name: 'Doublon', speed: 10, on: 'terre' },
				{ id: 'x', name: 'Rapide', speed: 0, on: 'terre' },
				{ id: 'y', name: 'Ailleurs', speed: 10, on: 'lune' }
			]
		});
		expect(read).toEqual({ widthKm: 1500, modes: [{ id: 'griffon', name: 'Griffon', speed: 200, on: 'air' }] });
	});
});

describe('affichage', () => {
	it('arrondit les durées à la demi-journée', () => {
		expect(formatDays(0.1)).toBe('quelques heures');
		expect(formatDays(0.5)).toBe('une demi-journée');
		expect(formatDays(1)).toBe('1 jour');
		expect(formatDays(1.5)).toBe('1 jour et demi');
		expect(formatDays(2.2)).toBe('2 jours');
		expect(formatDays(2.3)).toBe('2 jours et demi');
		expect(formatDays(12.4)).toBe('12 jours');
		expect(formatDays(30)).toBe('30 jours (≈ 4 semaines)');
	});

	it('arrondit les distances selon leur grandeur', () => {
		const km = (n: number) => formatKm(n).replace(/\s/g, ' ');
		expect(km(3.3)).toBe('3,5 km');
		expect(km(85.4)).toBe('85 km');
		expect(km(243)).toBe('245 km');
		expect(km(1236)).toBe('1 240 km');
	});

	it('donne une échelle ronde', () => {
		expect(scaleBar(1, 120)).toEqual({ km: 100, px: 100 });
		const bar = scaleBar(0.37, 120);
		expect(bar.km).toBe(20);
		expect(bar.px).toBeCloseTo(20 / 0.37);
	});

	it('tire un identifiant d’un nom', () => {
		expect(modeId('À dos de griffon')).toBe('a-dos-de-griffon');
		expect(modeId('!!!')).toBe('mode');
	});
});
