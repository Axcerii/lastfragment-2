// Transcription Artrish → latin des textes longs (descriptions, profil, quêtes, expéditions, flux,
// énigme des fleurs). Le texte paraît d'abord écrit en Artrish4, en colonnes de haut en bas et de
// gauche à droite, à la place même du texte et plus pâle ; puis le latin s'écrit par-dessus, une
// fenêtre de symboles en tête, pendant que les colonnes du manuscrit se lisent au même rythme.
// Le manuscrit ne prend aucune place en plus : trop long pour tenir sous le texte, il s'écrit plus
// petit. À la fin il s'efface.
//
//   <p data-rune use:runeReveal={texte}>{texte}</p>
//
// - `data-rune` cache le texte dès le rendu serveur, pour qu'il ne s'affiche pas en latin juste avant
//   l'animation (app.css ; il réapparaît seul au bout de quelques secondes si le script ne vient pas).
// - Le paramètre est le texte : l'animation repart quand il change. `{ text, paused: true }` la retient
//   tant que la page voile encore le contenu ; `null` : pas d'animation.
// - Chaque texte ne se joue qu'une fois par navigateur (son empreinte est gardée dans le localStorage),
//   et jamais si le visiteur a demandé moins d'animations. Un clic sur le texte termine la transcription.
// - Plusieurs textes à l'écran : chacun montre son manuscrit, puis ils se transcrivent l'un après l'autre.
//
// Le texte rendu par Svelte n'est jamais modifié : il reste en place, invisible, et garde la hauteur
// finale ; la transcription s'écrit sur une copie posée par-dessus.
import type { Action } from 'svelte/action';

const SPEED = 120; // caractères par seconde
const WINDOW = 2; // symboles brouillés en tête de la transcription
const PAUSE = 1000; // temps passé sur le manuscrit avant de transcrire (ms)
const SYMBOLS = [...'⟁⌬⏃⍜⌖⟟⋔⌇◇△▽○⊕⊗⌑⍟'];
const FONT = 22; // taille de l'Artrish du manuscrit (px) quand il a la place, et son interligne
const LINE = 34;
const BAND_GAP = 14; // écart entre deux bandes de colonnes
const MIN_SCALE = 0.45; // le manuscrit rapetisse jusque-là pour tenir sous le texte
const MIN_COLUMN = 200; // hauteur minimale d'une colonne du manuscrit (px), si le texte est assez haut
const STORAGE = 'lf-artrish-lus';
const KEPT = 500; // empreintes gardées au plus (les plus anciennes partent)

type Param = string | null | undefined | { text: string | null | undefined; paused?: boolean };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

// ---------- textes déjà lus ----------

const readThisVisit = new Set<string>(); // si le stockage est bloqué, on s'en souvient le temps de la visite

function storedKeys(): string[] {
	try {
		const list = JSON.parse(localStorage.getItem(STORAGE) ?? '[]');
		return Array.isArray(list) ? list : [];
	} catch {
		return [];
	}
}

function alreadyRead(key: string) {
	return readThisVisit.has(key) || storedKeys().includes(key);
}

function markRead(key: string) {
	readThisVisit.add(key);
	try {
		const list = storedKeys().filter((k) => k !== key);
		list.push(key);
		localStorage.setItem(STORAGE, JSON.stringify(list.slice(-KEPT)));
	} catch {
		// Stockage bloqué : le texte ne rejouera pas pendant cette visite.
	}
}

/** Empreinte courte d'un texte (cyrb53) : le même texte, où qu'il soit, ne se joue qu'une fois. */
export function fingerprint(text: string) {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ c, 2654435761);
		h2 = Math.imul(h2 ^ c, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// ---------- un texte transcrit à la fois ----------

let queue: Promise<unknown> = Promise.resolve();

/** Attend son tour ; la fonction rendue libère la place pour le texte suivant. */
function takeTurn(): Promise<() => void> {
	let release!: () => void;
	const mine = new Promise<void>((resolve) => (release = resolve));
	const ready = queue.then(() => release);
	queue = queue.then(() => mine);
	return ready;
}

// ---------- lecture du texte ----------

type Piece = { node: Text; full: string; start: number };
type Word = { text: string; para: number; start: number; end: number; span?: HTMLSpanElement; col?: number };

/** Les nœuds texte d'un élément, dans l'ordre, avec leur place dans le texte mis bout à bout. */
function textPieces(root: Node): Piece[] {
	const pieces: Piece[] = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	let at = 0;
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		const node = n as Text;
		pieces.push({ node, full: node.data, start: at });
		at += node.data.length;
	}
	return pieces;
}

/** Le bloc (paragraphe, titre, citation…) qui contient un nœud. */
function blockOf(node: Node, root: Element): Element {
	for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
		const display = getComputedStyle(el).display;
		if (display !== 'inline' && display !== 'contents') return el;
	}
	return root;
}

/** Les mots du texte ; `para` change à chaque bloc et à chaque retour à la ligne gardé à l'écran. */
function wordsOf(pieces: Piece[], root: Element): Word[] {
	const words: Word[] = [];
	let para = 0;
	let block: Element | null = null;
	let glued = false; // le nœud précédent finit au milieu d'un mot (**gr**as)
	for (const p of pieces) {
		const b = blockOf(p.node, root);
		if (block && b !== block) {
			para++;
			glued = false;
		}
		block = b;
		const parent = p.node.parentElement;
		const keepsBreaks = !!parent && /pre/.test(getComputedStyle(parent).whiteSpace);
		for (const m of p.full.matchAll(/\S+|\n/g)) {
			const index = m.index ?? 0;
			if (m[0] === '\n') {
				if (keepsBreaks) para++;
				continue;
			}
			const start = p.start + index;
			const last = words[words.length - 1];
			if (index === 0 && glued && last) {
				last.text += m[0];
				last.end = start + m[0].length;
			} else {
				words.push({ text: m[0], para, start, end: start + m[0].length });
			}
		}
		if (p.full) glued = !/\s$/.test(p.full);
	}
	return words;
}

/** Longueur du texte écrit en Artrish sur une seule ligne. */
function lineLength(text: string, host: HTMLElement) {
	const probe = document.createElement('span');
	probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font-family:var(--runeFont);font-size:${FONT}px;font-weight:400;font-style:normal;letter-spacing:normal`;
	probe.textContent = text;
	host.append(probe);
	const width = probe.getBoundingClientRect().width;
	probe.remove();
	return width;
}

function scramble(text: string) {
	let out = '';
	for (const ch of text) out += /\s/.test(ch) ? ch : SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
	return out;
}

// ---------- mise en scène ----------

/** Pose le manuscrit sous le texte et la copie latine par-dessus ; rend de quoi les animer et les ôter. */
function stage(root: HTMLElement) {
	const cs = getComputedStyle(root);
	const px = (v: string) => parseFloat(v) || 0;
	const width = root.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
	const height = root.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom);
	const flex = cs.display.endsWith('flex');

	const words = wordsOf(textPieces(root), root);

	// Copie du texte, posée exactement sur l'original : la transcription s'y écrit.
	const latin = document.createElement('div');
	latin.className = 'rune-latin';
	latin.setAttribute('aria-hidden', 'true');
	for (const child of Array.from(root.childNodes)) latin.append(child.cloneNode(true));
	Object.assign(latin.style, { top: cs.paddingTop, left: cs.paddingLeft, width: `${width}px` });
	if (flex) {
		Object.assign(latin.style, {
			display: 'flex',
			flexDirection: cs.flexDirection,
			rowGap: cs.rowGap,
			columnGap: cs.columnGap,
			alignItems: cs.alignItems,
		});
	}
	const pieces = textPieces(latin);
	const full = pieces.map((p) => p.full).join('');
	// Les blocs (titre, citation, séparateur) n'apparaissent qu'une fois atteints.
	const blocks: { el: HTMLElement; start: number }[] = [];
	let at = 0;
	for (const child of Array.from(latin.childNodes)) {
		if (child instanceof HTMLElement) blocks.push({ el: child, start: at });
		if (child.nodeType === Node.ELEMENT_NODE || child.nodeType === Node.TEXT_NODE) at += (child.textContent ?? '').length;
	}

	// Le texte complet pour les lecteurs d'écran, l'original étant caché pendant l'animation.
	const sr = document.createElement('span');
	sr.className = 'rune-sr';
	sr.textContent = words.map((w, i) => (i && w.para !== words[i - 1].para ? '\n' : i ? ' ' : '') + w.text).join('');

	// Le manuscrit : colonnes de haut en bas, de gauche à droite, en bandes si le texte est long,
	// posé dans la place finale du texte, sous la copie latine.
	const ms = document.createElement('div');
	ms.className = 'rune-manuscript';
	ms.setAttribute('aria-hidden', 'true');
	Object.assign(ms.style, { top: cs.paddingTop, left: cs.paddingLeft, width: `${width}px`, height: `${height}px` });
	for (const w of words) {
		w.span = document.createElement('span');
		w.span.className = 'rune-w';
		w.span.textContent = w.text;
	}

	const staticBefore = cs.position === 'static';
	const positionBefore = root.style.position;
	if (staticBefore) root.style.position = 'relative';
	root.append(ms, latin, sr);

	const length = lineLength(sr.textContent, root); // à la taille FONT

	/** Met le manuscrit en colonnes à l'échelle donnée ; vrai s'il tient sous le texte. */
	function layOut(scale: number) {
		const font = FONT * scale;
		const line = LINE * scale;
		Object.assign(ms.style, { fontSize: `${font}px`, lineHeight: `${line}px`, rowGap: `${BAND_GAP * scale}px` });
		ms.replaceChildren();
		const bands: HTMLElement[] = [];
		const newBand = () => {
			const band = document.createElement('div');
			band.className = 'rune-band';
			ms.append(band);
			bands.push(band);
			return band;
		};
		let band = newBand();
		words.forEach((w, i) => {
			if (i) band.append(w.para !== words[i - 1].para ? '\n' : ' ');
			band.append(w.span!);
		});

		// Hauteur des colonnes : juste ce qu'il faut pour tenir en largeur, sans dépasser le texte
		// ni un écran.
		const maxHeight = Math.max(font, Math.min(height, Math.max(MIN_COLUMN * scale, Math.min(440, Math.round(innerHeight * 0.55)))));
		let h = clamp(Math.ceil((length * scale * line) / (width * 0.9)), Math.min(MIN_COLUMN * scale, maxHeight), maxHeight);
		band.style.height = `${h}px`;
		for (let i = 0; i < 12 && band.offsetWidth > width && h < maxHeight; i++) {
			h = Math.min(maxHeight, Math.round(h * 1.1));
			band.style.height = `${h}px`;
		}
		// Encore trop large : la suite passe dans une nouvelle bande, dessous.
		for (let guard = 0; guard < 200 && band.offsetWidth > width; guard++) {
			const left = band.getBoundingClientRect().left;
			const spans = Array.from(band.querySelectorAll<HTMLElement>('.rune-w'));
			const cut = spans.find((s) => s.getBoundingClientRect().right - left > width + 1);
			if (!cut || cut === spans[0]) break;
			const next = newBand();
			next.style.height = `${h}px`;
			cut.previousSibling?.remove(); // l'espace ou le retour qui séparait du mot précédent
			for (let n: ChildNode | null = cut; n; ) {
				const after: ChildNode | null = n.nextSibling;
				next.append(n);
				n = after;
			}
			band = next;
		}
		return ms.scrollHeight <= height + 1 && bands.every((b) => b.offsetWidth <= width + 1);
	}

	// Première estimation d'après la surface, puis on rapetisse tant que ça déborde.
	let scale = clamp(Math.sqrt((0.8 * width * height) / Math.max(1, length * LINE)), MIN_SCALE, 1);
	for (let i = 0; i < 15 && !layOut(scale) && scale > MIN_SCALE; i++) scale = Math.max(MIN_SCALE, scale * 0.9);

	// Colonnes du manuscrit, pour éclairer celle qu'on est en train de lire.
	let colKey = '';
	let col = -1;
	for (const w of words) {
		const span = w.span!;
		const key = `${span.parentElement?.offsetTop}|${Math.round(span.getBoundingClientRect().left)}`;
		if (key !== colKey) {
			col++;
			colKey = key;
		}
		w.col = col;
	}

	const scr = document.createElement('span');
	scr.className = 'rune-scr';
	let readUpTo = 0;
	let activeCol = -1;

	/** État de la transcription quand `s` caractères ont été atteints. */
	function paint(s: number) {
		const a = clamp(s - WINDOW, 0, full.length);
		const b = clamp(s, 0, full.length);
		let host: Text | null = null;
		for (const p of pieces) {
			const keep = clamp(a - p.start, 0, p.full.length);
			const value = keep === p.full.length ? p.full : p.full.slice(0, keep);
			if (p.node.data !== value) p.node.data = value;
			if (!host && a < p.start + p.full.length) host = p.node;
		}
		host ??= pieces[pieces.length - 1]?.node ?? null;
		const chunk = full.slice(a, b);
		if (chunk && host) {
			scr.textContent = scramble(chunk);
			host.after(scr);
		} else {
			scr.remove();
		}
		for (const block of blocks) block.el.style.visibility = block.start < Math.max(b, 1) ? '' : 'hidden';

		while (readUpTo < words.length && words[readUpTo].end <= a) {
			const span = words[readUpTo++].span!;
			span.classList.remove('reading');
			span.classList.add('read');
		}
		const current = s <= 0 ? -1 : readUpTo < words.length ? words[readUpTo].col! : -1; // rien d'éclairé avant le départ
		if (current !== activeCol) {
			activeCol = current;
			for (const w of words) if (w.col === current && !w.span!.classList.contains('read')) w.span!.classList.add('reading');
		}
	}

	/** Efface le manuscrit ; rend la durée du fondu (ms). */
	function collapse(fast: boolean) {
		const duration = fast ? 0.3 : 0.8;
		ms.style.transition = `opacity ${duration}s ease`;
		ms.style.opacity = '0';
		return duration * 1000;
	}

	function remove() {
		latin.remove();
		ms.remove();
		sr.remove();
		if (staticBefore) root.style.position = positionBefore;
	}

	// La copie part vide : seul le manuscrit se voit pendant la pause, puis le latin s'écrit.
	paint(0);

	return { length: full.length, paint, collapse, remove };
}

// ---------- déroulé d'un texte ----------

function reveal(root: HTMLElement, key: string, paused: boolean) {
	let dead = false;
	let skipped = false;
	let observer: IntersectionObserver | null = null;
	let removeStage: (() => void) | null = null;
	let wake!: () => void;
	const woken = new Promise<void>((resolve) => (wake = resolve));
	const skip = () => {
		skipped = true;
		wake();
	};
	const wait = (ms: number) => Promise.race([sleep(ms), woken]);

	root.classList.add('rune-active');

	function watch() {
		if (observer || dead) return;
		observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting) || !root.clientWidth) return;
				observer?.disconnect();
				void play();
			},
			{ rootMargin: '0px 0px -10% 0px' },
		);
		observer.observe(root);
	}

	function finish() {
		removeStage?.();
		removeStage = null;
		root.removeEventListener('click', skip);
		root.classList.remove('rune-active');
		root.classList.add('rune-done');
	}

	async function play() {
		await Promise.race([document.fonts?.load(`${FONT}px Artrish4`), sleep(1500)]).catch(() => {});
		if (dead) return;
		const scene = stage(root);
		removeStage = scene.remove;
		root.addEventListener('click', skip);
		const shown = performance.now();
		const turn = takeTurn();
		try {
			await Promise.race([turn, woken]);
			if (dead) return;
			await wait(PAUSE - (performance.now() - shown));
			if (dead) return;
			const total = scene.length + WINDOW;
			let t0: number | null = null;
			let painted = 0;
			while (!skipped) {
				const t = await nextFrame();
				if (dead) return;
				t0 ??= t;
				const s = Math.floor(((t - t0) / 1000) * SPEED);
				if (s >= total) break;
				if (t - painted > 50) {
					scene.paint(s);
					painted = t;
				}
			}
			scene.paint(total);
			markRead(key);
			await wait(skipped ? 0 : 500);
			if (dead) return;
			await sleep(scene.collapse(skipped));
			if (!dead) finish();
		} finally {
			void turn.then((release) => release());
		}
	}

	if (!paused) watch();

	return {
		unpause: watch,
		stop() {
			dead = true;
			observer?.disconnect();
			wake();
			finish();
		},
	};
}

/** Transcrit un texte de l'Artrish vers le latin la première fois qu'il paraît à l'écran. */
export const runeReveal: Action<HTMLElement, Param> = (root, param) => {
	const read = (p: Param) => (p && typeof p === 'object' ? { text: p.text ?? null, paused: !!p.paused } : { text: p ?? null, paused: false });
	let current = read(param);
	let run: ReturnType<typeof reveal> | null = null;

	function restart() {
		run?.stop();
		run = null;
		root.classList.remove('rune-active');
		const text = current.text?.trim();
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const key = text ? fingerprint(text) : '';
		if (!text || calm || alreadyRead(key)) {
			root.classList.add('rune-done');
			return;
		}
		root.classList.remove('rune-done');
		run = reveal(root, key, current.paused);
	}

	restart();

	return {
		update(next) {
			const n = read(next);
			const sameText = n.text === current.text;
			current = n;
			if (!sameText) queueMicrotask(restart);
			else if (!n.paused) run?.unpause();
		},
		destroy() {
			run?.stop();
			run = null;
		},
	};
};
