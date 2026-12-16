// Géométrie de la carte d'Arthera : appartenance d'un point à un pays, contours en chemins SVG,
// place du nom d'un territoire. Coordonnées en pixels du dessin de la carte.
import { ZONES, type Point, type ZoneLabel } from './zones';

/** Point dans un contour (liste plate x0, y0, x1, y1…), par la règle pair-impair. */
export function pointInRing(x: number, y: number, ring: number[]): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
		const xi = ring[i];
		const yi = ring[i + 1];
		const xj = ring[j];
		const yj = ring[j + 1];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

/** Point dans une zone faite de plusieurs contours (îles, trous), règle pair-impair. */
export function pointInRings(x: number, y: number, rings: number[][]): boolean {
	let inside = false;
	for (const ring of rings) if (pointInRing(x, y, ring)) inside = !inside;
	return inside;
}

export function flatten(points: Point[]): number[] {
	return points.flat();
}

/** Chemin SVG d'une liste de contours plats. */
export function ringsPath(rings: number[][]): string {
	let d = '';
	for (const ring of rings) {
		if (ring.length < 6) continue;
		d += `M${ring[0]} ${ring[1]}`;
		for (let i = 2; i < ring.length; i += 2) d += `L${ring[i]} ${ring[i + 1]}`;
		d += 'Z';
	}
	return d;
}

export function pointsPath(points: Point[], closed = true): string {
	if (!points.length) return '';
	const [first, ...rest] = points;
	return `M${first[0]} ${first[1]}${rest.map(([x, y]) => `L${x} ${y}`).join('')}${closed ? 'Z' : ''}`;
}

export function boundsOf(points: Point[]): [number, number, number, number] {
	let minx = Infinity;
	let miny = Infinity;
	let maxx = -Infinity;
	let maxy = -Infinity;
	for (const [x, y] of points) {
		if (x < minx) minx = x;
		if (y < miny) miny = y;
		if (x > maxx) maxx = x;
		if (y > maxy) maxy = y;
	}
	return [minx, miny, maxx, maxy];
}

/** Pays (identifiant de zone) qui contient ce point, ou `null` en mer. */
export function countryAt(x: number, y: number): string | null {
	for (const zone of ZONES) {
		const [x0, y0, x1, y1] = zone.bbox;
		if (x < x0 || y < y0 || x > x1 || y > y1) continue;
		if (pointInRings(x, y, zone.rings)) return zone.id;
	}
	return null;
}

/** Pays d'un territoire : celui qui contient la plus grande part de ses sommets et de son centre. */
export function countryOfPolygon(points: Point[]): string | null {
	const votes = new Map<string, number>();
	const [x0, y0, x1, y1] = boundsOf(points);
	const samples: Point[] = [...points, [(x0 + x1) / 2, (y0 + y1) / 2]];
	// Une grille à l'intérieur du polygone pèse plus que ses sommets, souvent posés en mer.
	const step = Math.max(x1 - x0, y1 - y0) / 12 || 1;
	for (let x = x0 + step / 2; x < x1; x += step)
		for (let y = y0 + step / 2; y < y1; y += step) if (pointInRing(x, y, flatten(points))) samples.push([x, y], [x, y]);
	for (const [x, y] of samples) {
		const id = countryAt(x, y);
		if (id) votes.set(id, (votes.get(id) ?? 0) + 1);
	}
	let best: string | null = null;
	for (const [id, n] of votes) if (!best || n > votes.get(best)!) best = id;
	return best;
}

/** Taille du nom latin d'un territoire et largeur de sa colonne en Artrish (px du dessin), comme sur la page. */
export const TERRITORY_NAME_SIZE = 30;
export const TERRITORY_COLUMN_WIDTH = 36;

/**
 * Place du nom d'un territoire, rogné par la côte de son pays (`clip`) : le nom latin au point le
 * plus éloigné des bords, la colonne en Artrish sur sa gauche, à la même hauteur (comme pour les
 * pays, voir scripts/carte-zones.mjs). Calculée sur une grille d'environ 64 cases de côté.
 */
export function territoryLabel(points: Point[], clip: number[][] | null, name: string): ZoneLabel {
	const flat = flatten(points);
	const [bx0, by0, bx1, by1] = boundsOf(points);
	const step = Math.max(2, Math.max(bx1 - bx0, by1 - by0) / 64);
	const nx = Math.max(1, Math.ceil((bx1 - bx0) / step));
	const ny = Math.max(1, Math.ceil((by1 - by0) / step));
	const cx = (i: number) => bx0 + (i + 0.5) * step;
	const cy = (j: number) => by0 + (j + 0.5) * step;

	const inside = new Uint8Array(nx * ny);
	let any = false;
	for (let j = 0; j < ny; j++)
		for (let i = 0; i < nx; i++) {
			const x = cx(i);
			const y = cy(j);
			if (pointInRing(x, y, flat) && (!clip || pointInRings(x, y, clip))) {
				inside[j * nx + i] = 1;
				any = true;
			}
		}

	if (!any) {
		const x = (bx0 + bx1) / 2;
		const y = (by0 + by1) / 2;
		return { label: { x, y, radius: 0 }, column: { x: bx0, y, height: by1 - by0 } };
	}

	// Distance de chaque case au bord (chanfrein), le dehors de la grille comptant comme bord.
	const dist = new Float32Array(nx * ny);
	for (let k = 0; k < dist.length; k++) dist[k] = inside[k] ? 1e9 : 0;
	const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= ny ? 0 : dist[j * nx + i]);
	for (let j = 0; j < ny; j++)
		for (let i = 0; i < nx; i++) {
			const k = j * nx + i;
			if (!dist[k]) continue;
			dist[k] = Math.min(dist[k], at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + 1.4, at(i + 1, j - 1) + 1.4);
		}
	for (let j = ny - 1; j >= 0; j--)
		for (let i = nx - 1; i >= 0; i--) {
			const k = j * nx + i;
			if (!dist[k]) continue;
			dist[k] = Math.min(dist[k], at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + 1.4, at(i - 1, j + 1) + 1.4);
		}
	// Parmi les cases presque aussi loin des bords que la plus éloignée, la plus proche du centre.
	let best = 0;
	let gx = 0;
	let gy = 0;
	let count = 0;
	for (let j = 0; j < ny; j++)
		for (let i = 0; i < nx; i++) {
			const v = dist[j * nx + i];
			if (v > best) best = v;
			if (v) (gx += i), (gy += j), count++;
		}
	gx /= count;
	gy /= count;
	let bi = 0;
	let bj = 0;
	let near = Infinity;
	for (let j = 0; j < ny; j++)
		for (let i = 0; i < nx; i++) {
			if (dist[j * nx + i] < best * 0.92) continue;
			const d = Math.hypot(i - gx, j - gy);
			if (d < near) {
				near = d;
				bi = i;
				bj = j;
			}
		}

	const run = (i: number, j: number) => {
		if (i < 0 || i >= nx || !inside[j * nx + i]) return null;
		let top = j;
		let bottom = j;
		while (top > 0 && inside[(top - 1) * nx + i]) top--;
		while (bottom < ny - 1 && inside[(bottom + 1) * nx + i]) bottom++;
		return { top, bottom, height: bottom - top + 1 };
	};
	const middle = run(bi, bj)!;
	const wanted = Math.min(middle.height * 0.6, 300 / step);
	const nameHalf = (name.length * TERRITORY_NAME_SIZE * 0.28) / step;
	const start = Math.round(bi - nameHalf - TERRITORY_COLUMN_WIDTH / step);
	let col: { i: number; r: NonNullable<ReturnType<typeof run>> } | null = null;
	for (let i = Math.min(start, bi); i >= 0; i--) {
		const r = run(i, bj);
		if (!r) break;
		if (r.height >= wanted) col = { i, r };
	}
	if (col) {
		const next = run(col.i + 1, bj);
		if (col.i + 1 < Math.min(start, bi) && next && next.height >= wanted) col = { i: col.i + 1, r: next };
	} else {
		// Pas la place à gauche du nom : la colonne prend le bord gauche de la zone et le nom se
		// décale vers la droite, s'il reste dans la zone.
		for (let i = Math.max(0, start + 1); i <= bi && !col; i++) {
			const r = run(i, bj);
			if (r && r.height >= middle.height * 0.5) col = { i, r };
		}
		col ??= { i: bi, r: middle };
		const shifted = Math.round(col.i + TERRITORY_COLUMN_WIDTH / step + nameHalf);
		if (shifted > bi && shifted < nx && inside[bj * nx + shifted]) bi = shifted;
	}

	const height = Math.min(col.r.height * 0.85, 300 / step);
	const centre = Math.max(col.r.top + height / 2, Math.min(col.r.bottom + 1 - height / 2, bj + 0.5));
	const round = (v: number) => Math.round(v * 10) / 10;
	return {
		label: { x: round(cx(bi)), y: round(cy(bj)), radius: round(best * step) },
		column: { x: round(cx(col.i)), y: round(by0 + centre * step), height: round(height * step) }
	};
}

/** Sommet le plus proche de (x, y) parmi `candidates`, s'il est à moins de `max`. */
export function nearestPoint(candidates: Point[], x: number, y: number, max: number): Point | null {
	let best: Point | null = null;
	let bestDistance = max;
	for (const p of candidates) {
		const d = Math.hypot(p[0] - x, p[1] - y);
		if (d <= bestDistance) {
			bestDistance = d;
			best = p;
		}
	}
	return best;
}
