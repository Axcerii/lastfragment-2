import { describe, expect, it } from 'vitest';
import { emptyCriteria, type CardCriteria, type CopyFacts } from '$lib/cards/criteria';
import {
	assignSlots,
	buildMission,
	defaultConfig,
	defaultPlan,
	drawLots,
	drawsFor,
	formatMinutes,
	lotChances,
	maxPoints,
	mergeRewards,
	minutesFor,
	missingCards,
	parseConfig,
	parseMission,
	pickMissions,
	readMission,
	scoreTeam,
	suggestTeam,
	teamReady,
	type Catalog,
	type Mission,
	type MissionPlan,
	type SlotGroup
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

const crit = (over: Partial<CardCriteria>): CardCriteria => ({ ...emptyCriteria(), ...over });
const hunter = crit({ fact: { label: 'Métier', value: 'Chasseur' } });
const isHunter = { facts: [{ label: 'Métier', value: 'Chasseur' }] };
const reward = (points: number) => ({ points, boosters: 0, held: [], cards: [] });

const mission: Mission = {
	missionId: 1,
	name: 'Le col',
	text: '',
	image: null,
	country: 'Augeaime',
	slots: 5,
	groups: [{ count: 5, criteria: null }],
	objectives: [
		{ criteria: crit({ lineage: 'Goliath' }), count: 2, points: 20 },
		{ criteria: crit({ rarity: 3, rarityUp: true }), count: 1, points: 15 }
	],
	bonus: { lineage: 'Pura', points: 5 },
	minMinutes: 60,
	maxMinutes: 600,
	drawsMin: 1,
	drawsMax: 3,
	lots: null
};

const plan = (over: Partial<MissionPlan> = {}): MissionPlan => ({ ...defaultPlan(), ...over });

describe('expéditions : réglages généraux', () => {
	it('ramène les nombres dans les limites et ignore les anciens réglages', () => {
		const c = parseConfig({ offers: 50, simultaneous: 0, slots: 7, destinations: [{ name: 'Ailleurs' }], lots: [] });
		expect(c.ok && c.value).toEqual({ enabled: false, offers: 6, refreshHours: 24, simultaneous: 1, lots: [] });
	});

	it('refuse un lot qui ne donne rien', () => {
		expect(parseConfig({ lots: [{ name: 'Rien', weight: 5, reward: reward(0) }] }).ok).toBe(false);
	});

	it('sans réglages : les valeurs par défaut', () => {
		expect(parseConfig(null)).toEqual({ ok: true, value: defaultConfig() });
	});
});

describe('expéditions : missions écrites par le MJ', () => {
	const valid = {
		name: 'Chasse aux ours',
		published: true,
		weight: 6,
		plan: {
			country: 'Augeaime',
			text: 'Un ours rôde.',
			groups: [
				{ count: 3, criteria: hunter },
				{ count: 2, criteria: null }
			],
			objectives: [{ criteria: crit({ lineage: 'Goliath' }), count: 9, points: 20 }],
			randomObjectives: 1,
			bonus: { lineage: 'hasard', points: 5 },
			minMinutes: 600,
			maxMinutes: 60,
			drawsMin: 4,
			drawsMax: 2,
			lots: [{ name: 'Peau d’ours', weight: 3, reward: reward(25) }]
		}
	};

	it('relit une mission complète, bornes remises dans l’ordre', () => {
		const m = parseMission(valid);
		expect(m.ok).toBe(true);
		if (!m.ok) return;
		expect(m.value).toMatchObject({ name: 'Chasse aux ours', published: true, weight: 6 });
		expect(m.value.plan.groups).toEqual([
			{ count: 3, criteria: expect.objectContaining({ fact: { label: 'Métier', value: 'Chasseur' } }) },
			{ count: 2, criteria: null }
		]);
		// Un prérequis ne peut pas demander plus de cartes que l'équipe n'en compte.
		expect(m.value.plan.objectives[0].count).toBe(5);
		expect(m.value.plan).toMatchObject({ country: 'Augeaime', minMinutes: 60, maxMinutes: 600, drawsMin: 2, drawsMax: 4, randomObjectives: 1 });
		expect(m.value.plan.lots).toEqual([{ name: 'Peau d’ours', weight: 3, reward: reward(25) }]);
	});

	it('refuse ce qui ne peut pas être corrigé', () => {
		const withPlan = (p: Record<string, unknown>) => parseMission({ ...valid, plan: { ...valid.plan, ...p } });
		expect(parseMission({ ...valid, name: '  ' }).ok).toBe(false);
		expect(withPlan({ groups: [{ count: 8, criteria: null }, { count: 5, criteria: null }] }).ok).toBe(false);
		expect(withPlan({ groups: [] }).ok).toBe(false);
		expect(withPlan({ lots: [] }).ok).toBe(false);
		expect(withPlan({ image: 'https://x.io/a.png' }).ok).toBe(false);
		expect(withPlan({ bonus: { lineage: 'Licorne', points: 5 } }).ok).toBe(false);
		expect(withPlan({ groups: [{ count: 2, criteria: { rarity: 9 } }] }).ok).toBe(false);
	});

	it('un pays inconnu devient « contrée inconnue », un butin absent la table générale', () => {
		const m = parseMission({ ...valid, plan: { ...valid.plan, country: 'Atlantide', lots: null } });
		expect(m.ok && m.value.plan.country).toBeNull();
		expect(m.ok && m.value.plan.lots).toBeNull();
	});
});

describe('expéditions : missions tirées', () => {
	it('garde les prérequis du MJ et en ajoute au hasard, sans redite ni usure contradictoire', () => {
		const p = plan({
			groups: [{ count: 3, criteria: hunter }, { count: 2, criteria: null }],
			objectives: [{ criteria: crit({ lineage: 'Goliath' }), count: 2, points: 20 }, { criteria: crit({ wearMin: 0.5 }), count: 1, points: 10 }],
			randomObjectives: 2,
			bonus: { lineage: 'hasard', points: 4 }
		});
		for (let s = 1; s <= 200; s++) {
			const m = buildMission(seeded(s), { id: 9, name: 'Chasse', plan: p }, catalog);
			expect(m).toMatchObject({ missionId: 9, name: 'Chasse', slots: 5 });
			expect(m.objectives.slice(0, 2)).toEqual(p.objectives);
			expect(m.objectives.length).toBeLessThanOrEqual(4);
			expect(m.objectives.filter((o) => o.criteria.wearMin != null || o.criteria.wearMax != null)).toHaveLength(1);
			expect(m.objectives.filter((o) => o.criteria.lineage === 'Goliath')).toHaveLength(1);
			for (const o of m.objectives.slice(2)) {
				if (o.criteria.lineage) expect(Object.keys(catalog.lineages)).toContain(o.criteria.lineage);
				if (o.criteria.type) expect(Object.keys(catalog.types)).toContain(o.criteria.type);
			}
			expect(m.bonus?.lineage).not.toBe('Goliath');
			expect(Object.keys(catalog.lineages)).toContain(m.bonus?.lineage);
		}
	});

	it('un élément choisi par le MJ reste le sien ; sans carte tirée, pas d’élément au hasard', () => {
		const fixed = buildMission(seeded(1), { id: 1, name: 'x', plan: plan({ bonus: { lineage: 'Aqua', points: 7 } }) }, catalog);
		expect(fixed.bonus).toEqual({ lineage: 'Aqua', points: 7 });
		const empty = buildMission(seeded(1), { id: 1, name: 'x', plan: plan() }, { lineages: {}, types: {}, maxRarity: 0 });
		expect(empty.bonus).toBeNull();
	});

	it('tire des missions différentes selon leur fréquence', () => {
		expect(new Set(pickMissions(seeded(4), [1, 1, 1], 3))).toEqual(new Set([0, 1, 2]));
		expect(pickMissions(seeded(4), [1, 1], 3, new Set([0]))).toHaveLength(3);
		expect(pickMissions(seeded(4), [], 3)).toEqual([]);
		let rare = 0;
		for (let s = 0; s < 2000; s++) if (pickMissions(seeded(s), [1, 9], 1)[0] === 0) rare++;
		expect(rare / 2000).toBeGreaterThan(0.06);
		expect(rare / 2000).toBeLessThan(0.14);
	});

	it('se relit à l’identique, et relit l’ancien format (sans emplacements ni pays)', () => {
		const m = buildMission(seeded(7), { id: 3, name: 'Chasse', plan: plan({ groups: [{ count: 2, criteria: hunter }, { count: 1, criteria: null }], lots: [{ name: 'Peau', weight: 2, reward: reward(5) }] }) }, catalog);
		expect(readMission(JSON.parse(JSON.stringify(m)))).toEqual(m);
		const old = readMission({ name: 'Les terres d’Augeaime', text: '', image: null, slots: 4, objectives: [], bonus: null, minMinutes: 60, maxMinutes: 120, drawsMin: 1, drawsMax: 2 });
		expect(old).toMatchObject({ missionId: null, country: null, slots: 4, groups: [{ count: 4, criteria: null }], lots: null });
		expect(readMission('nimporte')).toBeNull();
	});
});

describe('expéditions : emplacements réservés', () => {
	const groups: SlotGroup[] = [
		{ count: 1, criteria: hunter },
		{ count: 1, criteria: crit({ lineage: 'Goliath' }) }
	];

	it('déplace les cartes déjà placées plutôt que de bloquer', () => {
		const both = card(1, { ...isHunter, lineages: ['Goliath'] });
		const onlyHunter = card(2, isHunter);
		expect(assignSlots(groups, [both, onlyHunter])).toEqual([1, 0]);
		expect(assignSlots(groups, [onlyHunter, both])).toEqual([0, 1]);
		expect(teamReady(groups, [both, onlyHunter])).toBe(true);
	});

	it('refuse une carte qui ne trouve aucune place', () => {
		const mixed: SlotGroup[] = [{ count: 1, criteria: hunter }, { count: 1, criteria: null }];
		expect(assignSlots(mixed, [card(1), card(2)])).toBeNull();
		expect(assignSlots(mixed, [card(1)])).toEqual([1]);
		expect(assignSlots(mixed, [card(1), card(2, isHunter), card(3)])).toBeNull();
		expect(teamReady(mixed, [card(1)])).toBe(false);
	});

	it('compte les cartes qui manquent pour partir, groupe par groupe', () => {
		const bears: SlotGroup[] = [{ count: 3, criteria: hunter }, { count: 2, criteria: null }];
		const others = Array.from({ length: 10 }, (_, i) => card(10 + i));
		expect(missingCards(bears, [card(1, isHunter), ...others])).toEqual([2, 0]);
		expect(missingCards(bears, [card(1, isHunter), card(2, isHunter), card(3, isHunter), card(4)])).toEqual([0, 1]);
		expect(missingCards(bears, [...others.slice(0, 2), card(1, isHunter), card(2, isHunter), card(3, isHunter)])).toEqual([0, 0]);
	});
});

describe('expéditions : score, durée, lots', () => {
	it('chaque prérequis compte toute l’équipe ; l’élément rapporte par carte', () => {
		const team = [card(1, { lineages: ['Goliath'] }), card(2, { lineages: ['Goliath', 'Pura'], rarity: 3 }), card(3, { lineages: ['Pura'] }), card(4), card(5)];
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

	it('équipe proposée : prend ce qui rapporte le plus, là où il reste de la place', () => {
		const copies = [card(1), card(2, { lineages: ['Goliath'] }), card(3, { lineages: ['Goliath'] }), card(4, { rarity: 4 }), card(5, { lineages: ['Pura'] }), card(6), card(7)];
		const team = suggestTeam(mission, copies);
		expect(team).toHaveLength(5);
		expect(team).toEqual(expect.arrayContaining([2, 3, 4, 5]));
		const reserved = { ...mission, groups: [{ count: 2, criteria: hunter }, { count: 3, criteria: null }] };
		const picked = suggestTeam(reserved, [...copies, card(8, isHunter), card(9, isHunter)]);
		expect(picked).toEqual(expect.arrayContaining([8, 9]));
	});

	it('tire les lots selon leur poids, et montre leurs chances', () => {
		const lots = [
			{ name: 'Commun', weight: 9, reward: reward(1) },
			{ name: 'Rare', weight: 1, reward: reward(50) }
		];
		const draws = drawLots(seeded(3), lots, 5000);
		const rare = draws.filter((i) => i === 1).length / draws.length;
		expect(rare).toBeGreaterThan(0.07);
		expect(rare).toBeLessThan(0.13);
		expect(drawLots(seeded(1), [], 3)).toEqual([]);
		expect(lotChances(lots)).toEqual([
			{ name: 'Commun', chance: 0.9 },
			{ name: 'Rare', chance: 0.1 }
		]);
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
