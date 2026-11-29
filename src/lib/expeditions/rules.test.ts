import { describe, expect, it } from 'vitest';
import type { CopyFacts } from '$lib/cards/criteria';
import {
	defaultConfig,
	drawLots,
	drawsFor,
	formatMinutes,
	generateMission,
	maxPoints,
	mergeRewards,
	minutesFor,
	parseConfig,
	readMission,
	scoreTeam,
	suggestTeam,
	type Catalog,
	type Mission
} from './rules';

/** Hasard reproductible pour les tests. */
function seeded(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const catalog: Catalog = { lineages: { Goliath: 12, Pura: 8, Aqua: 3 }, types: { personnage: 20, monstre: 6 }, maxRarity: 4 };

const card = (id: number, over: Partial<CopyFacts> = {}): CopyFacts => ({
	id,
	templateId: id,
	setId: 1,
	rarity: 1,
	wear: 0.2,
	type: 'personnage',
	lineages: [],
	serial: 1,
	...over
});

const blank = { templateId: null, setId: null, rarity: null, rarityUp: false, wear: null, wearUp: false };

const mission: Mission = {
	name: 'Le col',
	text: '',
	image: null,
	slots: 5,
	objectives: [
		{ criteria: { ...blank, lineage: 'Goliath' }, count: 2, points: 20 },
		{ criteria: { ...blank, rarity: 3, rarityUp: true }, count: 1, points: 15 }
	],
	bonus: { lineage: 'Pura', points: 5 },
	minMinutes: 60,
	maxMinutes: 600,
	drawsMin: 1,
	drawsMax: 3
};

describe('expéditions : réglages', () => {
	it('ramène les nombres dans les limites et remet les bornes dans l’ordre', () => {
		const c = parseConfig({ slots: 50, minMinutes: 900, maxMinutes: 30, drawsMin: 4, drawsMax: 2, lots: [] });
		expect(c.ok && c.value).toMatchObject({ slots: 10, minMinutes: 30, maxMinutes: 900, drawsMin: 2, drawsMax: 4 });
	});

	it('refuse un lot vide ou une image externe', () => {
		expect(parseConfig({ lots: [{ name: 'Rien', weight: 5, reward: { points: 0, boosters: 0, held: [], cards: [] } }] }).ok).toBe(false);
		expect(parseConfig({ destinations: [{ name: 'Ailleurs', image: 'https://x.io/a.png' }] }).ok).toBe(false);
	});

	it('sans réglages : les valeurs par défaut', () => {
		expect(parseConfig(null)).toEqual({ ok: true, value: defaultConfig() });
	});
});

describe('expéditions : missions', () => {
	it('tire des prérequis qui existent dans le catalogue, sans exigences d’usure contradictoires', () => {
		const config = { ...defaultConfig(), objectivesMin: 3, objectivesMax: 3 };
		for (let s = 1; s <= 200; s++) {
			const m = generateMission(seeded(s), config, catalog);
			expect(m.objectives).toHaveLength(3);
			const wear = m.objectives.filter((o) => o.criteria.wearMin != null || o.criteria.wearMax != null);
			expect(wear.length).toBeLessThanOrEqual(1);
			for (const o of m.objectives) {
				if (o.criteria.lineage) expect(Object.keys(catalog.lineages)).toContain(o.criteria.lineage);
				if (o.criteria.type) expect(Object.keys(catalog.types)).toContain(o.criteria.type);
				expect(o.count).toBeLessThanOrEqual(m.slots);
			}
			if (m.bonus) expect(Object.keys(catalog.lineages)).toContain(m.bonus.lineage);
		}
	});

	it('se relit à l’identique depuis la base', () => {
		const m = generateMission(seeded(7), defaultConfig(), catalog);
		expect(readMission(JSON.parse(JSON.stringify(m)))).toEqual(m);
		expect(readMission('nimporte')).toBeNull();
	});
});

describe('expéditions : score, durée, lots', () => {
	it('chaque prérequis compte toute l’équipe ; l’élément rapporte par carte', () => {
		const team = [
			card(1, { lineages: ['Goliath'] }),
			card(2, { lineages: ['Goliath', 'Pura'], rarity: 3 }),
			card(3, { lineages: ['Pura'] }),
			card(4),
			card(5)
		];
		const s = scoreTeam(mission, team);
		expect(s.objectives.map((o) => o.met)).toEqual([true, true]);
		expect(s.bonusCards).toBe(2);
		expect(s.points).toBe(20 + 15 + 10);
		expect(s.max).toBe(maxPoints(mission));
		expect(s.max).toBe(60);
		expect(s.ratio).toBeCloseTo(45 / 60);
	});

	it('plus le score est haut, plus l’expédition est courte et rapporte', () => {
		expect(minutesFor(mission, 0)).toBe(600);
		expect(minutesFor(mission, 1)).toBe(60);
		expect(minutesFor(mission, 0.5)).toBe(330);
		expect([0, 0.49, 0.5, 0.99, 1].map((r) => drawsFor(mission, r))).toEqual([1, 1, 2, 2, 3]);
	});

	it('équipe proposée : prend ce qui rapporte le plus', () => {
		const copies = [card(1), card(2, { lineages: ['Goliath'] }), card(3, { lineages: ['Goliath'] }), card(4, { rarity: 4 }), card(5, { lineages: ['Pura'] }), card(6), card(7)];
		const team = suggestTeam(mission, copies);
		expect(team).toHaveLength(5);
		expect(team).toEqual(expect.arrayContaining([2, 3, 4, 5]));
		expect(scoreTeam(mission, copies.filter((c) => team.includes(c.id))).ratio).toBeCloseTo(40 / 60);
	});

	it('tire les lots selon leur poids', () => {
		const lots = [
			{ name: 'Commun', weight: 9, reward: { points: 1, boosters: 0, held: [], cards: [] } },
			{ name: 'Rare', weight: 1, reward: { points: 50, boosters: 0, held: [], cards: [] } }
		];
		const draws = drawLots(seeded(3), lots, 5000);
		const rare = draws.filter((i) => i === 1).length / draws.length;
		expect(rare).toBeGreaterThan(0.07);
		expect(rare).toBeLessThan(0.13);
		expect(drawLots(seeded(1), [], 3)).toEqual([]);
	});

	it('réunit les récompenses', () => {
		const r = mergeRewards([
			{ points: 5, boosters: 1, held: [{ setId: 2, count: 1 }], cards: [] },
			{ points: 3, boosters: 0, held: [{ setId: 2, count: 2 }], cards: [{ count: 1, templateId: 7, setId: null, rarity: null, wear: null }] }
		]);
		expect(r).toEqual({ points: 8, boosters: 1, held: [{ setId: 2, count: 3 }], cards: [{ count: 1, templateId: 7, setId: null, rarity: null, wear: null }] });
	});

	it('durées lisibles', () => {
		expect(formatMinutes(45)).toBe('45 min');
		expect(formatMinutes(150)).toBe('2 h 30');
		expect(formatMinutes(120)).toBe('2 h');
		expect(formatMinutes(1440 * 3 + 240)).toBe('3 j 4 h');
	});
});
