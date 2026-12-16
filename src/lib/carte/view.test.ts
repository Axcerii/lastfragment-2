import { describe, expect, it } from 'vitest';
import { between, clampView, fitBox, MAX_ZOOM, minZoom, toMap, toScreen, zoomAt } from './view';

const map = { width: 3200, height: 1800 };
const viewport = { width: 800, height: 600 };

describe('cadrage', () => {
	it('écran et dessin sont réciproques', () => {
		const view = { x: 100, y: 200, k: 0.5 };
		const [mx, my] = toMap(view, 40, 60);
		expect(toScreen(view, mx, my)).toEqual([40, 60]);
	});

	it('le zoom garde le point sous le curseur', () => {
		const view = { x: 1000, y: 500, k: 0.5 };
		const before = toMap(view, 300, 200);
		const after = zoomAt(view, 300, 200, 2, viewport, map);
		expect(after.k).toBe(1);
		const [x, y] = toMap(after, 300, 200);
		expect(x).toBeCloseTo(before[0]);
		expect(y).toBeCloseTo(before[1]);
	});

	it('le zoom reste dans ses bornes', () => {
		const view = { x: 1000, y: 500, k: 1 };
		expect(zoomAt(view, 0, 0, 100, viewport, map).k).toBe(MAX_ZOOM);
		expect(zoomAt(view, 0, 0, 0.0001, viewport, map).k).toBe(minZoom(viewport, map));
	});

	it("le centre de l'écran ne quitte pas le dessin", () => {
		const view = clampView({ x: -5000, y: -5000, k: 1 }, viewport, map);
		expect(view.x + viewport.width / 2).toBe(0);
		expect(view.y + viewport.height / 2).toBe(0);
	});

	it('une boîte cadrée tient dans la partie libre, centrée', () => {
		const box: [number, number, number, number] = [1000, 600, 1400, 900];
		const view = fitBox(box, viewport, map, { padding: 20, inset: { right: 200 } });
		const [left, top] = toScreen(view, box[0], box[1]);
		const [right, bottom] = toScreen(view, box[2], box[3]);
		expect(left).toBeGreaterThanOrEqual(19.9);
		expect(right).toBeLessThanOrEqual(600 - 19.9);
		expect(top).toBeGreaterThanOrEqual(19.9);
		expect(bottom).toBeLessThanOrEqual(600 - 19.9);
		expect((left + right) / 2).toBeCloseTo(300);
	});

	it('un vol commence au départ et finit à l’arrivée', () => {
		const from = { x: 0, y: 0, k: 0.3 };
		const to = { x: 1200, y: 700, k: 1.2 };
		const start = between(from, to, 0, viewport);
		expect(start.x).toBeCloseTo(from.x);
		expect(start.y).toBeCloseTo(from.y);
		expect(start.k).toBeCloseTo(from.k);
		const end = between(from, to, 1, viewport);
		expect(end.x).toBeCloseTo(to.x);
		expect(end.y).toBeCloseTo(to.y);
		expect(end.k).toBeCloseTo(to.k);
	});
});
