import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/server/prisma', () => ({ prisma: {} }));

const { byTypeThenName } = await import('./relations');

const rel = (id: number, name: string, info: string) => ({ id, name, info });
const order = (rows: ReturnType<typeof rel>[]) => [...rows].sort(byTypeThenName).map((r) => r.name);

describe('byTypeThenName', () => {
	it('regroupe par type de relation, puis trie les noms', () => {
		const rows = [
			rel(1, 'Hada', 'Sœur'),
			rel(2, 'Zéphyr', 'Mentor'),
			rel(3, 'Ayla', 'Sœur'),
			rel(4, 'Brenn', 'Ami'),
			rel(5, 'Corvin', 'Mentor')
		];
		expect(order(rows)).toEqual(['Brenn', 'Corvin', 'Zéphyr', 'Ayla', 'Hada']);
	});

	it('ne sépare pas deux types qui ne diffèrent que par la casse ou les accents', () => {
		const rows = [rel(1, 'Milo', 'rivale'), rel(2, 'Elsa', 'Rivale '), rel(3, 'Anya', 'Élève')];
		expect(order(rows)).toEqual(['Anya', 'Elsa', 'Milo']);
	});

	it("trie les noms à la française, accents compris", () => {
		const rows = [rel(1, 'Zoé', 'Ami'), rel(2, 'Émile', 'Ami'), rel(3, 'eden', 'Ami')];
		expect(order(rows)).toEqual(['eden', 'Émile', 'Zoé']);
	});
});
