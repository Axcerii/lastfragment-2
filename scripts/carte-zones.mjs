// Zones de la carte d'Arthera (/outils/carte), tirées du dessin de la carte du monde.
//
//   node scripts/carte-zones.mjs
//
// Lit static/flux/carte.webp (traits noirs sur fond transparent, 3200 × 1800) et écrit :
//   - src/lib/carte/zones.json : le contour de chaque pays, en coordonnées du dessin, avec la place
//     de son nom (au centre) et de sa colonne en Artrish (sur sa gauche) ;
//   - static/carte/traits.webp : le même dessin, sans les symboles des dragons (des sceaux ronds,
//     posés à part des côtes), traits recolorés pour le fond sombre du site.
//
// Méthode : les traits sont épaissis de quelques pixels pour fermer les petites ouvertures (frontière
// en pointillés, pointes des fjords), puis chaque région fermée est remplie. Les grandes régions
// sont les pays (désignés par un point à l'intérieur, voir COUNTRIES) ; les petites (îles, intérieur
// des symboles) vont au pays le plus proche, et la mer touche le bord de l'image. Les pixels des
// traits sont enfin partagés entre leurs voisins, pour que deux pays voisins se touchent sans jour.
//
// À relancer si le dessin de la carte change.
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const SRC = 'static/flux/carte.webp';
const OUT_JSON = 'src/lib/carte/zones.json';
const OUT_LINES = 'static/carte/traits.webp';
/** Couleur des traits sur le site (--primary). */
const LINE_RGB = [207, 223, 196];

/** Opacité au-delà de laquelle un pixel appartient à un trait. */
const ALPHA = 90;
/** Épaississement des traits (px) : ferme les ouvertures jusqu'à deux fois cette largeur. */
const CLOSE = 2;
/** Tolérance de simplification des contours (px du dessin). */
const SIMPLIFY = 1.1;
/** Une île plus petite que ça (px²) n'est pas gardée dans les contours. */
const MIN_RING_AREA = 40;

/**
 * Les pays, chacun désigné par un point à l'intérieur (px du dessin). L'ordre est celui de la
 * légende. `open` : ouvert aux joueurs au premier lancement (le MJ change ça sur la carte).
 */
const COUNTRIES = [
	{ id: 'augeaime', name: 'Augeaime', seed: [1632, 1116], icon: 'Augeaime', open: true },
	{ id: 'saxifra', name: 'Saxifra', seed: [1888, 648], icon: 'Saxifra', open: true },
	{ id: 'vulcain', name: 'Vulcain', seed: [2304, 972], icon: null, open: false },
	{ id: 'irisia', name: 'Irisia', seed: [2368, 1278], icon: 'Irisia', open: false },
	{ id: 'mudan', name: 'Mudan', seed: [3008, 756], icon: 'Mudan', open: false },
	// Edenia, sous son deuxième surnom (choix du MJ pour la carte).
	{ id: 'edenia', name: 'Paradis', seed: [352, 792], icon: 'Edenia', open: false },
	{ id: 'amari', name: 'Amari', seed: [672, 1332], icon: 'Amari', open: false },
	// Bande au sud d'Augeaime, séparée de l'Irisia par la frontière en pointillés.
	{ id: 'sud', name: 'Territoires contestés', seed: [1700, 1420], icon: null, open: false }
];

/**
 * Centres des symboles des dragons (px du dessin, voir MAP_DRAGONS de lib/flux/discovery.ts). Chacun
 * est un sceau rond d'une cinquantaine de pixels de rayon : tout morceau de trait entièrement
 * contenu dans ce rond est effacé. Les côtes, qui en sortent, restent.
 */
const DRAGON_SYMBOLS = {
	Artrish: [1059, 209],
	Yinva: [1235, 209],
	Guizamark: [739, 832],
	Shizari: [458, 1001],
	Pura: [525, 1154],
	Aqua: [1059, 1114],
	Goliath: [1661, 769],
	Drii: [1866, 934],
	Chronos: [1376, 1179],
	Pestia: [2963, 947],
	Lada: [2874, 1114]
};
const SYMBOL_RADIUS = 75;

const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
const N = W * H;

// ---------- 0. Symboles des dragons, effacés ----------

{
	// Morceaux de trait (8-voisins, tout pixel visible), avec leur boîte.
	const piece = new Int32Array(N).fill(-1);
	const queue = new Int32Array(N);
	const boxes = [];
	for (let s = 0; s < N; s++) {
		if (data[s * 4 + 3] === 0 || piece[s] >= 0) continue;
		const id = boxes.length;
		const box = { minx: W, miny: H, maxx: 0, maxy: 0 };
		let head = 0;
		let tail = 0;
		queue[tail++] = s;
		piece[s] = id;
		while (head < tail) {
			const p = queue[head++];
			const x = p % W;
			const y = (p / W) | 0;
			if (x < box.minx) box.minx = x;
			if (x > box.maxx) box.maxx = x;
			if (y < box.miny) box.miny = y;
			if (y > box.maxy) box.maxy = y;
			for (let dy = -1; dy <= 1; dy++)
				for (let dx = -1; dx <= 1; dx++) {
					const nx = x + dx;
					const ny = y + dy;
					if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
					const o = ny * W + nx;
					if (data[o * 4 + 3] > 0 && piece[o] < 0) (piece[o] = id), (queue[tail++] = o);
				}
		}
		boxes.push(box);
	}
	const erased = new Uint8Array(boxes.length);
	/** Sceaux dont le cercle touche une côte : effacés à part (eraseSeal). */
	const touching = [];
	for (const [name, [cx, cy]] of Object.entries(DRAGON_SYMBOLS)) {
		// Morceaux dont la boîte tient dans le carré du symbole, puis dont chaque pixel tient dans son rond.
		const candidates = new Set();
		boxes.forEach((box, id) => {
			if (box.minx >= cx - SYMBOL_RADIUS && box.maxx <= cx + SYMBOL_RADIUS && box.miny >= cy - SYMBOL_RADIUS && box.maxy <= cy + SYMBOL_RADIUS)
				candidates.add(id);
		});
		for (let y = cy - SYMBOL_RADIUS; y <= cy + SYMBOL_RADIUS; y++)
			for (let x = cx - SYMBOL_RADIUS; x <= cx + SYMBOL_RADIUS; x++) {
				const id = piece[y * W + x];
				if (candidates.has(id) && Math.hypot(x - cx, y - cy) > SYMBOL_RADIUS) candidates.delete(id);
			}
		let pixels = 0;
		for (let y = cy - SYMBOL_RADIUS; y <= cy + SYMBOL_RADIUS; y++)
			for (let x = cx - SYMBOL_RADIUS; x <= cx + SYMBOL_RADIUS; x++) if (candidates.has(piece[y * W + x])) pixels++;
		// Un sceau fait plusieurs milliers de pixels : bien moins, c'est que son cercle touche une côte.
		if (pixels >= 1500) {
			for (const id of candidates) erased[id] = 1;
			console.log(`Symbole ${name.padEnd(10)} effacé (${candidates.size} morceaux, ${pixels} px)`);
		} else touching.push([name, [cx, cy]]);
	}
	for (let i = 0; i < N; i++) if (piece[i] >= 0 && erased[piece[i]]) data[i * 4 + 3] = 0;
	for (const [name, centre] of touching) eraseSeal(name, centre);
}

/**
 * Sceau dont le cercle croise une côte : le cercle est retrouvé (ajusté sur ses points), son anneau
 * effacé avec le dessin qu'il entoure, puis les traits de la côte qui le traversaient sont recousus.
 */
function eraseSeal(name, [x0, y0]) {
	const alpha = (x, y) => data[(y * W + x) * 4 + 3];
	// 1. Points de l'anneau : sur chaque rayon, le pixel foncé le plus loin entre 35 et 75 px. Ceux
	// qui tombent sur la côte sont écartés par un ajustement robuste : parmi les cercles passant par
	// trois de ces points, celui qui en porte le plus.
	const pts = [];
	for (let a = 0; a < 360; a += 2) {
		const t = (a * Math.PI) / 180;
		for (let d = 75; d >= 35; d -= 0.5) {
			const x = Math.round(x0 + d * Math.cos(t));
			const y = Math.round(y0 + d * Math.sin(t));
			if (alpha(x, y) > 128) {
				pts.push([x, y]);
				break;
			}
		}
	}
	const through = ([ax, ay], [bx, by], [qx, qy]) => {
		const d = 2 * (ax * (by - qy) + bx * (qy - ay) + qx * (ay - by));
		if (Math.abs(d) < 1e-6) return null;
		const a2 = ax * ax + ay * ay;
		const b2 = bx * bx + by * by;
		const q2 = qx * qx + qy * qy;
		const ux = (a2 * (by - qy) + b2 * (qy - ay) + q2 * (ay - by)) / d;
		const uy = (a2 * (qx - bx) + b2 * (ax - qx) + q2 * (bx - ax)) / d;
		return [ux, uy, Math.hypot(ax - ux, ay - uy)];
	};
	let best = null;
	let bestCount = 0;
	const n = pts.length;
	for (let i = 0; i < n; i++)
		for (const step of [n / 3, n / 4, n / 6]) {
			const c = through(pts[i], pts[Math.floor(i + step) % n], pts[Math.floor(i + 2 * step) % n]);
			if (!c || c[2] < 35 || c[2] > 75) continue;
			const count = pts.filter(([x, y]) => Math.abs(Math.hypot(x - c[0], y - c[1]) - c[2]) <= 1.5).length;
			if (count > bestCount) (bestCount = count), (best = c);
		}
	if (!best) throw new Error(`Symbole ${name} : cercle introuvable.`);
	let [cx, cy, r] = best;
	const inliers = pts.filter(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - r) <= 1.5);
	// Affiné par les moindres carrés sur les points du cercle (méthode de Kåsa : x² + y² + Dx + Ey + F = 0).
	{
		let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
		for (const [x, y] of inliers) {
			const z = x * x + y * y;
			sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z;
		}
		const m = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, inliers.length]];
		const v = [-sxz, -syz, -sz];
		const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
		const d0 = det(m);
		const col = (i) => m.map((row, k) => row.map((c, j) => (j === i ? v[k] : c)));
		const [D, E, F] = [0, 1, 2].map((i) => det(col(i)) / d0);
		cx = -D / 2;
		cy = -E / 2;
		r = Math.sqrt(cx * cx + cy * cy - F);
	}
	// Le rayon trouvé est le bord extérieur de l'anneau : son milieu est un peu plus à l'intérieur.
	r -= 1.5;
	const BAND = 4.5;
	const R = Math.ceil(r + 12);
	const left = Math.floor(cx - R);
	const top = Math.floor(cy - R);
	const dist = (x, y) => Math.hypot(x - cx, y - cy);
	const angle = (x, y) => Math.round(((Math.atan2(y - cy, x - cx) * 180) / Math.PI + 360) % 360) % 360;

	// 2. Où la côte traverse l'anneau : un trait juste à l'intérieur et juste à l'extérieur, au même angle.
	const inner = new Uint8Array(360);
	const outer = new Uint8Array(360);
	for (let y = top; y <= top + 2 * R; y++)
		for (let x = left; x <= left + 2 * R; x++) {
			if (alpha(x, y) <= 128) continue;
			const d = dist(x, y);
			if (d >= r + BAND + 1.5 && d <= r + BAND + 4) outer[angle(x, y)] = 1;
			if (d <= r - BAND - 1.5 && d >= r - BAND - 4) inner[angle(x, y)] = 1;
		}
	const crossing = new Uint8Array(360);
	for (let a = 0; a < 360; a++) {
		const near = (arr) => [-2, -1, 0, 1, 2].some((k) => arr[(a + k + 360) % 360]);
		if (near(inner) && near(outer)) for (let k = -3; k <= 3; k++) crossing[(a + k + 360) % 360] = 1;
	}

	// 3. Effacés : l'anneau hors des passages de la côte, et ce qu'il entoure, sauf ce qui rejoint un passage (une pointe de côte).
	const size = 2 * R + 1;
	const at = (x, y) => (y - top) * size + (x - left);
	const seen = new Uint8Array(size * size);
	let erasedPx = 0;
	let glyph = 0;
	for (let y = top; y < top + size; y++)
		for (let x = left; x < left + size; x++)
			if (Math.abs(dist(x, y) - r) <= BAND && alpha(x, y) > 0 && !crossing[angle(x, y)]) (data[(y * W + x) * 4 + 3] = 0), erasedPx++;
	for (let y = top; y < top + size; y++)
		for (let x = left; x < left + size; x++) {
			if (dist(x, y) >= r - BAND || alpha(x, y) === 0 || seen[at(x, y)]) continue;
			const group = [];
			let coast = false;
			const stack = [[x, y]];
			seen[at(x, y)] = 1;
			while (stack.length) {
				const [px, py] = stack.pop();
				group.push([px, py]);
				for (let dy = -1; dy <= 1; dy++)
					for (let dx = -1; dx <= 1; dx++) {
						const nx = px + dx;
						const ny = py + dy;
						if (alpha(nx, ny) === 0) continue;
						if (dist(nx, ny) >= r - BAND) {
							if (crossing[angle(nx, ny)]) coast = true;
							continue;
						}
						if (!seen[at(nx, ny)]) (seen[at(nx, ny)] = 1), stack.push([nx, ny]);
					}
			}
			if (!coast) for (const [gx, gy] of group) (data[(gy * W + gx) * 4 + 3] = 0), glyph++;
		}
	const passages = crossing.reduce((n, v) => n + v, 0);
	console.log(`Symbole ${name.padEnd(10)} effacé autour de la côte (cercle ${cx.toFixed(1)},${cy.toFixed(1)} r ${r.toFixed(1)} ; ${erasedPx + glyph} px effacés, ${passages}° d'anneau gardés là où la côte le traverse)`);
}

// ---------- 1. Traits, épaissis ----------

const line = new Uint8Array(N);
for (let i = 0; i < N; i++) line[i] = data[i * 4 + 3] > ALPHA ? 1 : 0;

/** Distance (8-voisins) au trait le plus proche, jusqu'à `max`. */
function dilate(mask, max) {
	const dist = new Int16Array(N).fill(-1);
	let frontier = [];
	for (let i = 0; i < N; i++) if (mask[i]) (dist[i] = 0), frontier.push(i);
	for (let d = 1; d <= max; d++) {
		const next = [];
		for (const p of frontier) {
			const x = p % W;
			const y = (p / W) | 0;
			for (let dy = -1; dy <= 1; dy++)
				for (let dx = -1; dx <= 1; dx++) {
					const nx = x + dx;
					const ny = y + dy;
					if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
					const o = ny * W + nx;
					if (dist[o] < 0) (dist[o] = d), next.push(o);
				}
		}
		frontier = next;
	}
	const out = new Uint8Array(N);
	for (let i = 0; i < N; i++) out[i] = dist[i] >= 0 ? 1 : 0;
	return out;
}

const thick = dilate(line, CLOSE);

// ---------- 2. Régions fermées ----------

const region = new Int32Array(N).fill(-1);
const regions = [];
{
	const queue = new Int32Array(N);
	for (let s = 0; s < N; s++) {
		if (thick[s] || region[s] >= 0) continue;
		const id = regions.length;
		let head = 0;
		let tail = 0;
		queue[tail++] = s;
		region[s] = id;
		let n = 0;
		let sx = 0;
		let sy = 0;
		let border = false;
		while (head < tail) {
			const p = queue[head++];
			const x = p % W;
			const y = (p / W) | 0;
			n++;
			sx += x;
			sy += y;
			if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
			if (x > 0 && !thick[p - 1] && region[p - 1] < 0) (region[p - 1] = id), (queue[tail++] = p - 1);
			if (x < W - 1 && !thick[p + 1] && region[p + 1] < 0) (region[p + 1] = id), (queue[tail++] = p + 1);
			if (y > 0 && !thick[p - W] && region[p - W] < 0) (region[p - W] = id), (queue[tail++] = p - W);
			if (y < H - 1 && !thick[p + W] && region[p + W] < 0) (region[p + W] = id), (queue[tail++] = p + W);
		}
		regions.push({ id, n, cx: sx / n, cy: sy / n, border });
	}
}

// Région de chaque pays, à partir de son point.
const SEA = 0;
const owner = new Int16Array(regions.length).fill(-1); // 0 = mer, 1..n = pays
for (const r of regions) if (r.border) owner[r.id] = SEA;
COUNTRIES.forEach((country, index) => {
	const [x, y] = country.seed;
	const id = region[y * W + x];
	if (id < 0) throw new Error(`${country.name} : son point tombe sur un trait, déplacez-le.`);
	if (owner[id] !== -1) {
		const other = owner[id] === SEA ? 'la mer' : COUNTRIES[owner[id] - 1].name;
		throw new Error(`${country.name} : sa région rejoint ${other}, une ouverture reste dans les traits (augmentez CLOSE).`);
	}
	owner[id] = index + 1;
});

// ---------- 3. Petites régions : au pays le plus proche ----------

/** Propagation depuis les pixels déjà attribués vers ceux qui ne le sont pas (4-voisins). */
function spread(label, passable) {
	const queue = new Int32Array(N);
	let tail = 0;
	for (let i = 0; i < N; i++) if (label[i] >= 0) queue[tail++] = i;
	let head = 0;
	while (head < tail) {
		const p = queue[head++];
		const x = p % W;
		const v = label[p];
		const visit = (o) => {
			if (label[o] < 0 && passable(o)) (label[o] = v), (queue[tail++] = o);
		};
		if (x > 0) visit(p - 1);
		if (x < W - 1) visit(p + 1);
		if (p >= W) visit(p - W);
		if (p < N - W) visit(p + W);
	}
	return label;
}

// Pays le plus proche de chaque pixel, à vol d'oiseau (mer comprise).
const nearest = new Int16Array(N).fill(-1);
for (let i = 0; i < N; i++) {
	const id = region[i];
	if (id >= 0 && owner[id] > 0) nearest[i] = owner[id];
}
spread(nearest, () => true);

const votes = new Map();
for (let i = 0; i < N; i++) {
	const id = region[i];
	if (id < 0 || owner[id] !== -1) continue;
	let v = votes.get(id);
	if (!v) votes.set(id, (v = new Int32Array(COUNTRIES.length + 1)));
	v[nearest[i]]++;
}
for (const [id, v] of votes) {
	let best = 1;
	for (let c = 2; c < v.length; c++) if (v[c] > v[best]) best = c;
	owner[id] = best;
}

// ---------- 4. Partage des traits ----------

const label = new Int16Array(N).fill(-1);
for (let i = 0; i < N; i++) if (region[i] >= 0) label[i] = owner[region[i]];
spread(label, () => true);

// ---------- 5. Contours ----------

/** Contours d'un masque, le long des bords des pixels ; l'intérieur à droite (sens horaire, y vers le bas). */
function trace(mask) {
	const VW = W + 1;
	const key = (x, y) => y * VW + x;
	const out = new Map(); // sommet de départ -> arêtes [x1, y1, x2, y2]
	const add = (x1, y1, x2, y2) => {
		const k = key(x1, y1);
		const list = out.get(k);
		if (list) list.push([x1, y1, x2, y2]);
		else out.set(k, [[x1, y1, x2, y2]]);
	};
	const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x] === 1;
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			if (!mask[y * W + x]) continue;
			if (!at(x, y - 1)) add(x, y, x + 1, y);
			if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
			if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
			if (!at(x - 1, y)) add(x, y + 1, x, y);
		}

	const rings = [];
	for (const [, list] of out) {
		while (list.length) {
			const start = list.pop();
			const ring = [[start[0], start[1]]];
			let [, , x, y] = start;
			let dx = start[2] - start[0];
			let dy = start[3] - start[1];
			for (;;) {
				if (x === ring[0][0] && y === ring[0][1]) break;
				ring.push([x, y]);
				const candidates = out.get(key(x, y));
				if (!candidates?.length) break;
				// À un point de selle (deux pixels en diagonale), tourner à droite : les deux pixels
				// restent deux contours distincts.
				let pick = 0;
				if (candidates.length > 1) {
					const turn = (e) => dx * (e[3] - e[1]) - dy * (e[2] - e[0]);
					pick = candidates.reduce((best, e, i) => (turn(e) > turn(candidates[best]) ? i : best), 0);
				}
				const [edge] = candidates.splice(pick, 1);
				dx = edge[2] - edge[0];
				dy = edge[3] - edge[1];
				x = edge[2];
				y = edge[3];
			}
			if (ring.length >= 4) rings.push(ring);
		}
	}
	return rings;
}

function area(ring) {
	let a = 0;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
	return a / 2;
}

/** Douglas-Peucker sur un contour fermé, coupé en deux à son point le plus éloigné du premier. */
function simplify(ring, epsilon) {
	const dp = (points) => {
		if (points.length < 3) return points;
		const [ax, ay] = points[0];
		const [bx, by] = points[points.length - 1];
		const len = Math.hypot(bx - ax, by - ay) || 1;
		let worst = 0;
		let index = 0;
		for (let i = 1; i < points.length - 1; i++) {
			const [px, py] = points[i];
			const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
			if (d > worst) (worst = d), (index = i);
		}
		if (worst <= epsilon) return [points[0], points[points.length - 1]];
		return [...dp(points.slice(0, index + 1)).slice(0, -1), ...dp(points.slice(index))];
	};
	let far = 0;
	let best = 0;
	for (let i = 1; i < ring.length; i++) {
		const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
		if (d > best) (best = d), (far = i);
	}
	const first = dp(ring.slice(0, far + 1));
	const second = dp([...ring.slice(far), ring[0]]);
	return [...first.slice(0, -1), ...second.slice(0, -1)];
}

// ---------- 6. Place des noms ----------

/** Distance (chanfrein 3-4) de chaque pixel du masque à son bord. */
function distanceInside(mask) {
	const d = new Float32Array(N);
	for (let i = 0; i < N; i++) d[i] = mask[i] ? 1e9 : 0;
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const p = y * W + x;
			if (!d[p]) continue;
			let v = d[p];
			if (x > 0) v = Math.min(v, d[p - 1] + 3);
			if (y > 0) {
				v = Math.min(v, d[p - W] + 3);
				if (x > 0) v = Math.min(v, d[p - W - 1] + 4);
				if (x < W - 1) v = Math.min(v, d[p - W + 1] + 4);
			} else v = Math.min(v, 3);
			if (x === 0) v = Math.min(v, 3);
			d[p] = v;
		}
	for (let y = H - 1; y >= 0; y--)
		for (let x = W - 1; x >= 0; x--) {
			const p = y * W + x;
			if (!d[p]) continue;
			let v = d[p];
			if (x < W - 1) v = Math.min(v, d[p + 1] + 3);
			else v = Math.min(v, 3);
			if (y < H - 1) {
				v = Math.min(v, d[p + W] + 3);
				if (x < W - 1) v = Math.min(v, d[p + W + 1] + 4);
				if (x > 0) v = Math.min(v, d[p + W - 1] + 4);
			} else v = Math.min(v, 3);
			d[p] = v;
		}
	for (let i = 0; i < N; i++) d[i] /= 3;
	return d;
}

/** Taille du nom latin d'un pays et largeur de sa colonne en Artrish (px du dessin), comme sur la page. */
const NAME_SIZE = 46;
const COLUMN_WIDTH = 56;

/**
 * Nom latin au point le plus éloigné des bords ; colonne en Artrish sur la gauche, à la même
 * hauteur, sans toucher le nom : la colonne la plus à gauche assez haute pour l'accueillir.
 */
function labelOf(mask, name) {
	const d = distanceInside(mask);
	let best = 0;
	let sx = 0;
	let sy = 0;
	let n = 0;
	for (let i = 0; i < N; i++) {
		if (d[i] > best) best = d[i];
		if (mask[i]) (sx += i % W), (sy += (i / W) | 0), n++;
	}
	// Parmi les points presque aussi loin des bords que le plus éloigné, le plus proche du centre.
	const gx = sx / n;
	const gy = sy / n;
	let at = 0;
	let near = Infinity;
	for (let i = 0; i < N; i++) {
		if (d[i] < best * 0.92) continue;
		const dist = Math.hypot((i % W) - gx, ((i / W) | 0) - gy);
		if (dist < near) (near = dist), (at = i);
	}
	let cx = at % W;
	const cy = (at / W) | 0;

	const run = (x, y) => {
		if (x < 0 || x >= W || !mask[y * W + x]) return null;
		let top = y;
		let bottom = y;
		while (top > 0 && mask[(top - 1) * W + x]) top--;
		while (bottom < H - 1 && mask[(bottom + 1) * W + x]) bottom++;
		return { top, bottom, height: bottom - top };
	};
	// Bande verticale de la largeur de la colonne, entièrement dans la zone.
	const band = (x, y) => {
		const runs = [x - COLUMN_WIDTH / 2, x, x + COLUMN_WIDTH / 2].map((v) => run(Math.round(v), y));
		if (runs.some((r) => !r)) return null;
		const top = Math.max(...runs.map((r) => r.top));
		const bottom = Math.min(...runs.map((r) => r.bottom));
		return bottom > top ? { top, bottom, height: bottom - top } : null;
	};

	const nameHalf = name.length * NAME_SIZE * 0.28;
	const start = Math.round(cx - (nameHalf + COLUMN_WIDTH));
	const middle = run(cx, cy);
	const wanted = Math.min(middle.height * 0.6, 480);
	let col = null;
	for (let x = start; x >= 0; x--) {
		const r = band(x, cy);
		if (!r) break;
		if (r.height >= wanted) col = { x, r };
	}
	if (!col) {
		// Pas la place à gauche du nom : la colonne prend le bord gauche de la zone et le nom se
		// décale vers la droite, s'il reste dans la zone.
		for (let x = Math.max(0, start + 1); x <= cx && !col; x++) {
			const r = band(x, cy);
			if (r && r.height >= middle.height * 0.5) col = { x, r };
		}
		col ??= { x: cx, r: middle };
		const shifted = Math.round(col.x + COLUMN_WIDTH + nameHalf);
		if (shifted > cx && mask[cy * W + shifted]) cx = shifted;
	}
	// Un peu d'air avec la côte, tant que la bande reste assez haute.
	for (let m = 0; m < 40 && col.x < Math.min(start, cx - COLUMN_WIDTH - nameHalf); m++) {
		const r = band(col.x + 1, cy);
		if (!r || r.height < wanted) break;
		col = { x: col.x + 1, r };
	}
	const height = Math.min(col.r.height * 0.85, 480);
	const centre = Math.max(col.r.top + height / 2, Math.min(col.r.bottom - height / 2, cy));
	return {
		label: { x: cx, y: cy, radius: Math.round(best) },
		column: { x: col.x, y: Math.round(centre), height: Math.round(height) }
	};
}

// ---------- Écriture ----------

const zones = [];
COUNTRIES.forEach((country, index) => {
	const mask = new Uint8Array(N);
	let minx = W;
	let miny = H;
	let maxx = 0;
	let maxy = 0;
	for (let i = 0; i < N; i++)
		if (label[i] === index + 1) {
			mask[i] = 1;
			const x = i % W;
			const y = (i / W) | 0;
			if (x < minx) minx = x;
			if (x > maxx) maxx = x;
			if (y < miny) miny = y;
			if (y > maxy) maxy = y;
		}
	const rings = trace(mask)
		.filter((ring) => Math.abs(area(ring)) >= MIN_RING_AREA)
		.map((ring) => simplify(ring, SIMPLIFY))
		.filter((ring) => ring.length >= 3);
	const points = rings.reduce((n, r) => n + r.length, 0);
	const { label: centre, column } = labelOf(mask, country.name);
	console.log(`${country.name.padEnd(14)} ${rings.length} contours, ${points} points, nom en ${centre.x},${centre.y}`);
	zones.push({
		id: country.id,
		name: country.name,
		icon: country.icon,
		open: country.open,
		bbox: [minx, miny, maxx + 1, maxy + 1],
		label: centre,
		column,
		rings: rings.map((ring) => ring.flat())
	});
});

mkdirSync('src/lib/carte', { recursive: true });
writeFileSync(OUT_JSON, JSON.stringify({ width: W, height: H, zones }) + '\n');

// Traits recolorés, l'opacité d'origine gardée.
const lines = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
	lines[i * 4] = LINE_RGB[0];
	lines[i * 4 + 1] = LINE_RGB[1];
	lines[i * 4 + 2] = LINE_RGB[2];
	lines[i * 4 + 3] = data[i * 4 + 3];
}
mkdirSync('static/carte', { recursive: true });
await sharp(lines, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 90, alphaQuality: 100 }).toFile(OUT_LINES);

console.log(`Écrit : ${OUT_JSON}, ${OUT_LINES}`);

if (process.argv.includes('--apercu')) {
	const palette = [[20, 24, 40], [229, 184, 204], [132, 88, 60], [200, 160, 90], [97, 93, 211], [243, 240, 158], [207, 223, 196], [210, 182, 116], [128, 48, 132]];
	const img = Buffer.alloc(N * 3);
	for (let i = 0; i < N; i++) {
		const c = line[i] ? [0, 0, 0] : palette[label[i]];
		img[i * 3] = c[0];
		img[i * 3 + 1] = c[1];
		img[i * 3 + 2] = c[2];
	}
	await sharp(img, { raw: { width: W, height: H, channels: 3 } }).resize(1600).png().toFile(process.argv[process.argv.indexOf('--apercu') + 1]);
}
