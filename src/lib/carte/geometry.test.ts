import { describe, expect, it } from 'vitest';
import { countryAt, countryOfPolygon, pointInRing, pointsPath, ringsPath, territoryLabel } from './geometry';
import { ZONES, zoneById, type Point } from './zones';

const square: Point[] = [
	[0, 0],
	[100, 0],
	[100, 100],
	[0, 100]
];

describe('pointInRing', () => {
	it('distingue le dedans du dehors', () => {
		expect(pointInRing(50, 50, square.flat())).toBe(true);
		expect(pointInRing(150, 50, square.flat())).toBe(false);
		expect(pointInRing(-1, -1, square.flat())).toBe(false);
	});
});

describe('chemins', () => {
	it('écrit un contour fermé', () => {
		expect(pointsPath(square)).toBe('M0 0L100 0L100 100L0 100Z');
		expect(pointsPath(square, false)).toBe('M0 0L100 0L100 100L0 100');
		expect(ringsPath([[0, 0, 10, 0, 10, 10]])).toBe('M0 0L10 0L10 10Z');
	});
});

describe('zones du dessin', () => {
	it('chaque pays contient son nom et sa colonne en Artrish', () => {
		for (const zone of ZONES) {
			expect(countryAt(zone.label.x, zone.label.y), zone.id).toBe(zone.id);
			expect(countryAt(zone.column.x, zone.column.y), zone.id).toBe(zone.id);
		}
	});

	it('les pays connus sont à leur place, la mer à personne', () => {
		expect(countryAt(1632, 1116)).toBe('augeaime');
		expect(countryAt(1888, 648)).toBe('saxifra');
		expect(countryAt(2304, 972)).toBe('vulcain');
		expect(countryAt(1700, 1420)).toBe('sud');
		expect(countryAt(1059, 1114)).toBeNull(); // symbole d'Aqua, en mer
		expect(countryAt(100, 100)).toBeNull();
	});

	it("Augeaime et Saxifra s'ouvrent aux joueurs au départ, pas les autres", () => {
		expect(ZONES.filter((z) => z.open).map((z) => z.id).sort()).toEqual(['augeaime', 'saxifra']);
	});
});

describe('territoryLabel', () => {
	it('pose le nom au centre et la colonne à sa gauche', () => {
		const big: Point[] = [
			[0, 0],
			[1000, 0],
			[1000, 600],
			[0, 600]
		];
		const { label, column } = territoryLabel(big, null, 'Lunebourg');
		expect(Math.abs(label.x - 500)).toBeLessThan(40);
		expect(Math.abs(label.y - 300)).toBeLessThan(40);
		expect(column.x).toBeLessThan(label.x - 100);
		expect(column.x).toBeGreaterThan(0);
		expect(column.height).toBeGreaterThan(100);
	});

	it('reste dans le pays quand le tracé déborde en mer', () => {
		const zone = zoneById('augeaime')!;
		const [x0, y0, x1, y1] = zone.bbox;
		// Un rectangle plus grand que le pays : seule la terre compte.
		const around: Point[] = [
			[x0 - 100, y0 - 100],
			[x1 + 100, y0 - 100],
			[x1 + 100, y1 + 100],
			[x0 - 100, y1 + 100]
		];
		const { label, column } = territoryLabel(around, zone.rings, 'Tout Augeaime');
		expect(countryAt(label.x, label.y)).toBe('augeaime');
		expect(countryAt(column.x, column.y)).toBe('augeaime');
	});
});

describe('countryOfPolygon', () => {
	it("prend le pays qui contient l'essentiel du territoire", () => {
		const inAugeaime: Point[] = [
			[1500, 1000],
			[1750, 1000],
			[1750, 1200],
			[1500, 1200]
		];
		expect(countryOfPolygon(inAugeaime)).toBe('augeaime');
	});

	it('ignore les sommets posés en mer', () => {
		// Un territoire côtier de Saxifra dont deux sommets débordent au nord, en mer.
		const coastal: Point[] = [
			[1800, 380],
			[2000, 380],
			[2000, 700],
			[1800, 700]
		];
		expect(countryOfPolygon(coastal)).toBe('saxifra');
	});
});
