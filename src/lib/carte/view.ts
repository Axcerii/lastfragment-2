// Cadrage de la carte : quelle portion du dessin l'écran montre, et à quel zoom.
//
// `x`, `y` : point du dessin au coin haut gauche de l'écran ; `k` : pixels d'écran par pixel du
// dessin. Un point du dessin (px, py) s'affiche en ((px - x) × k, (py - y) × k).

export interface View {
	x: number;
	y: number;
	k: number;
}

export interface Viewport {
	width: number;
	height: number;
}

export interface MapSize {
	width: number;
	height: number;
}

/** Zoom le plus fort : au-delà, le dessin devient flou. */
export const MAX_ZOOM = 3;

/** Zoom le plus faible : tout le monde tient à l'écran, avec un peu de marge. */
export function minZoom(viewport: Viewport, map: MapSize): number {
	if (!viewport.width || !viewport.height) return 0.05;
	return Math.min(viewport.width / map.width, viewport.height / map.height) * 0.85;
}

/** Garde le zoom dans ses bornes et le centre de l'écran sur le dessin. */
export function clampView(view: View, viewport: Viewport, map: MapSize): View {
	const k = Math.min(MAX_ZOOM, Math.max(minZoom(viewport, map), view.k));
	const halfW = viewport.width / (2 * k);
	const halfH = viewport.height / (2 * k);
	const cx = Math.min(map.width, Math.max(0, view.x + viewport.width / (2 * view.k)));
	const cy = Math.min(map.height, Math.max(0, view.y + viewport.height / (2 * view.k)));
	return { x: cx - halfW, y: cy - halfH, k };
}

/** Zoom de `factor` autour du point d'écran (sx, sy), qui reste sous le doigt ou le curseur. */
export function zoomAt(view: View, sx: number, sy: number, factor: number, viewport: Viewport, map: MapSize): View {
	const k = Math.min(MAX_ZOOM, Math.max(minZoom(viewport, map), view.k * factor));
	const px = view.x + sx / view.k;
	const py = view.y + sy / view.k;
	return clampView({ x: px - sx / k, y: py - sy / k, k }, viewport, map);
}

/** Cadre une boîte du dessin [x0, y0, x1, y1], avec une marge en pixels d'écran. */
export function fitBox(
	box: [number, number, number, number],
	viewport: Viewport,
	map: MapSize,
	options: { padding?: number; maxZoom?: number; inset?: { right?: number; bottom?: number; top?: number } } = {}
): View {
	const padding = options.padding ?? 40;
	const right = options.inset?.right ?? 0;
	const bottom = options.inset?.bottom ?? 0;
	const top = options.inset?.top ?? 0;
	const width = Math.max(1, viewport.width - right - 2 * padding);
	const height = Math.max(1, viewport.height - bottom - top - 2 * padding);
	const bw = Math.max(1, box[2] - box[0]);
	const bh = Math.max(1, box[3] - box[1]);
	const wanted = Math.min(options.maxZoom ?? MAX_ZOOM, width / bw, height / bh);
	const k = Math.min(MAX_ZOOM, Math.max(minZoom(viewport, map), wanted));
	const cx = (box[0] + box[2]) / 2;
	const cy = (box[1] + box[3]) / 2;
	// Le centre de la boîte va au centre de la partie libre de l'écran (hors fiche ouverte).
	return { x: cx - (padding + width / 2) / k, y: cy - (top + padding + height / 2) / k, k };
}

/** Écran → dessin. */
export function toMap(view: View, sx: number, sy: number): [number, number] {
	return [view.x + sx / view.k, view.y + sy / view.k];
}

/** Dessin → écran. */
export function toScreen(view: View, px: number, py: number): [number, number] {
	return [(px - view.x) * view.k, (py - view.y) * view.k];
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Vue intermédiaire d'un vol de `from` à `to` (t de 0 à 1), le zoom interpolé en échelle log. */
export function between(from: View, to: View, t: number, viewport: Viewport): View {
	const e = ease(Math.min(1, Math.max(0, t)));
	const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e);
	const fc = [from.x + viewport.width / (2 * from.k), from.y + viewport.height / (2 * from.k)];
	const tc = [to.x + viewport.width / (2 * to.k), to.y + viewport.height / (2 * to.k)];
	const cx = fc[0] + (tc[0] - fc[0]) * e;
	const cy = fc[1] + (tc[1] - fc[1]) * e;
	return { x: cx - viewport.width / (2 * k), y: cy - viewport.height / (2 * k), k };
}
