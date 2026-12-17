// Lieux et chemins de la carte d'Arthera (/outils/carte) : lecture selon qui regarde, et écriture
// par le MJ. Les réglages des trajets (échelle, modes de transport) sont ici aussi.
import { countryAt, countryOfPolygon, territoryLabel } from '$lib/carte/geometry';
import {
	isCreatableKind,
	isPointKind,
	isSymbolColor,
	MAX_PLACE_DESCRIPTION,
	MAX_PLACE_LINKS,
	MAX_PLACE_NAME,
	MAX_TERRITORY_POINTS,
	type PlaceKind
} from '$lib/carte/kinds';
import {
	isPace,
	isRouteKind,
	MAX_MODE_NAME,
	MAX_MODES,
	MAX_ROUTE_KM,
	MAX_ROUTE_NOTE,
	MAX_ROUTE_POINTS,
	MIN_ROUTE_KM,
	MAX_SPEED,
	MAX_WIDTH_KM,
	MIN_WIDTH_KM,
	modeId,
	readTravelSettings,
	routeSeenByPlayers,
	type MapRouteView,
	type Medium,
	type RouteKind,
	type TravelMode,
	type TravelSettings
} from '$lib/carte/trajets';
import type { MapPlaceView, PlaceLink, TerritoryShape } from '$lib/carte/types';
import { MAP_HEIGHT, MAP_WIDTH, ZONES, zoneById, type Point } from '$lib/carte/zones';
import { MAX_RELATION_TEXT } from '$lib/admin/fields';
import { saveWebpImage } from './cards/images';
import { prisma } from './prisma';
import { byTypeThenName } from './relations';
import { removeUpload, UploadError } from './uploads';

/** Dossier des illustrations des lieux (dans le dossier d'envoi). */
const IMAGE_FOLDER = 'carte';

const LINKED = {
	id: true,
	name: true,
	signature: true,
	title: true,
	image: true,
	country: true,
	dead: true,
	visibility: true,
	censored: true
} as const;

/** Une ligne par pays du dessin : créée au premier passage, ouverte ou non selon la zone. */
export async function ensureCountries(): Promise<void> {
	const existing = await prisma.mapPlace.findMany({ where: { kind: 'pays' }, select: { zone: true } });
	const known = new Set(existing.map((p) => p.zone));
	const missing = ZONES.filter((z) => !known.has(z.id));
	if (!missing.length) return;
	await prisma.mapPlace.createMany({
		data: missing.map((z) => ({
			kind: 'pays',
			zone: z.id,
			country: z.id,
			name: z.name,
			description: '',
			x: z.label.x,
			y: z.label.y,
			visible: z.open
		})),
		skipDuplicates: true
	});
}

function readShape(value: unknown): TerritoryShape | null {
	if (!value || typeof value !== 'object') return null;
	const shape = value as Partial<TerritoryShape>;
	if (!Array.isArray(shape.points) || !shape.label || !shape.column) return null;
	return shape as TerritoryShape;
}

/**
 * Lieux de la carte pour ce visiteur. Le MJ voit tout. Un joueur (ou un visiteur) ne voit ni les
 * lieux cachés ni ceux d'un pays fermé ; un pays fermé lui parvient voilé, sans texte ni personnages.
 * Les personnages cachés ou censurés ne paraissent pas dans les liens d'un joueur.
 */
export async function mapPlacesFor(isAdmin: boolean): Promise<MapPlaceView[]> {
	await ensureCountries();
	const rows = await prisma.mapPlace.findMany({
		include: { characters: { include: { character: { select: LINKED } }, orderBy: { id: 'asc' } } },
		orderBy: { id: 'asc' }
	});
	const open = new Set(rows.filter((r) => r.kind === 'pays' && r.visible).map((r) => r.zone));

	const places: MapPlaceView[] = [];
	for (const row of rows) {
		const kind = row.kind as PlaceKind;
		if (kind === 'pays' && !zoneById(row.zone)) continue; // zone disparue du dessin
		if (kind !== 'pays' && !isCreatableKind(kind)) continue;
		const locked = kind === 'pays' && !row.visible && !isAdmin;
		if (kind !== 'pays' && !isAdmin && (!row.visible || (row.country && !open.has(row.country)))) continue;

		const links: PlaceLink[] = [];
		if (!locked)
			for (const link of row.characters) {
				const c = link.character;
				const flags = [...(c.visibility ? [] : ['Caché']), ...(c.censored ? ['Censuré'] : [])];
				if (flags.length && !isAdmin) continue;
				links.push({
					id: c.id,
					name: c.name,
					signature: c.signature,
					title: c.title,
					image: c.image,
					country: c.country,
					dead: c.dead,
					info: link.info,
					flags
				});
			}

		places.push({
			id: row.id,
			kind,
			zone: row.zone,
			country: row.country,
			name: row.name,
			signature: locked ? null : row.signature,
			description: locked ? '' : row.description,
			x: row.x,
			y: row.y,
			shape: kind === 'territoire' ? readShape(row.shape) : null,
			color: row.color,
			visible: row.visible,
			locked,
			image: locked ? null : row.image,
			ink: row.ink,
			links: links.sort(byTypeThenName)
		});
	}
	return places;
}

/** Tous les personnages, pour lier un lieu à quelqu'un (fiche MJ). */
export async function characterOptions() {
	const characters = await prisma.character.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } });
	return characters.map((c) => ({ value: c.id, label: c.name }));
}

/** Lieux liés à un personnage, pour sa fiche : son rôle et le lieu, s'il est visible de ce visiteur. */
export async function placesOfCharacter(characterId: number, isAdmin: boolean) {
	const links = await prisma.mapPlaceCharacter.findMany({
		where: { characterId },
		include: {
			place: { select: { id: true, kind: true, name: true, signature: true, visible: true, country: true, zone: true, ink: true, color: true } }
		},
		orderBy: { id: 'asc' }
	});
	if (!links.length) return [];
	const open = new Set(
		(await prisma.mapPlace.findMany({ where: { kind: 'pays', visible: true }, select: { zone: true } })).map((p) => p.zone)
	);
	// Ce qu'un joueur voit de ce lieu ; le MJ voit tout, avec une mention sur le reste.
	const seen = (place: (typeof links)[number]['place']) =>
		place.kind === 'pays' ? open.has(place.zone) : place.visible && (!place.country || open.has(place.country));
	return links
		.filter(({ place }) => isAdmin || seen(place))
		.map(({ place, info }) => ({
			id: place.id,
			kind: place.kind as PlaceKind,
			zone: place.zone,
			name: place.name,
			signature: place.signature,
			ink: place.ink,
			color: place.color,
			info,
			hidden: !seen(place)
		}));
}

// ---------- Écriture (MJ) ----------

export class PlaceError extends Error {}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Coordonnées gardées au dixième de pixel : un chemin aimanté à un lieu tombe pile sur lui. */
const round = (v: number) => Math.round(v * 10) / 10;

function readNumber(form: FormData, name: string): number | null {
	const raw = form.get(name);
	if (raw === null || raw === '') return null;
	const n = Number(raw);
	return Number.isFinite(n) ? n : null;
}

/** Identifiant envoyé par un formulaire : un entier positif écrit en chiffres, rien d'autre. */
export function readId(raw: FormDataEntryValue | null): number {
	const text = typeof raw === 'string' ? raw.trim() : '';
	if (!/^[1-9]\d{0,9}$/.test(text) || Number(text) > 2_147_483_647) throw new PlaceError('Lieu ou chemin introuvable, rechargez la page.');
	return Number(text);
}

/** Identifiant facultatif (création si absent). */
function readOptionalId(form: FormData): number | null {
	const raw = form.get('id');
	return raw === null || raw === '' ? null : readId(raw);
}

/** Coordonnée envoyée par la carte : un nombre fini. */
export function readCoordinate(raw: FormDataEntryValue | null): number {
	const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
	if (!Number.isFinite(n)) throw new PlaceError('Position illisible, reposez le jeton.');
	return n;
}

/** Sommets envoyés en JSON ([[x, y], …]), entre `min` et `max` points. */
function readPolyline(raw: unknown, min: number, max: number, what: { unreadable: string; tooFew: string; tooMany: string }): Point[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(String(raw ?? ''));
	} catch {
		throw new PlaceError(what.unreadable);
	}
	if (!Array.isArray(parsed)) throw new PlaceError(what.unreadable);
	if (parsed.length < min) throw new PlaceError(what.tooFew);
	if (parsed.length > max) throw new PlaceError(what.tooMany);
	return parsed.map((p) => {
		if (!Array.isArray(p) || p.length !== 2) throw new PlaceError(what.unreadable);
		const [x, y] = p.map(Number);
		if (!Number.isFinite(x) || !Number.isFinite(y)) throw new PlaceError(what.unreadable);
		return [round(clamp(x, -200, MAP_WIDTH + 200)), round(clamp(y, -200, MAP_HEIGHT + 200))] as Point;
	});
}

/** Sommets d'un territoire envoyés en JSON ([[x, y], …]). Ils peuvent déborder en mer : la côte les rogne. */
export function readPoints(raw: unknown): Point[] {
	return readPolyline(raw, 3, MAX_TERRITORY_POINTS, {
		unreadable: 'Tracé du territoire illisible, recommencez-le.',
		tooFew: 'Un territoire a besoin de trois points au moins.',
		tooMany: `Un territoire a ${MAX_TERRITORY_POINTS} points au plus.`
	});
}

/** Sommets d'un chemin envoyés en JSON ([[x, y], …]), du départ à l'arrivée. */
export function readRoutePoints(raw: unknown): Point[] {
	return readPolyline(raw, 2, MAX_ROUTE_POINTS, {
		unreadable: 'Tracé du chemin illisible, recommencez-le.',
		tooFew: 'Un chemin a besoin de deux points au moins.',
		tooMany: `Un chemin a ${MAX_ROUTE_POINTS} points au plus.`
	});
}

/** Personnages liés envoyés par l'éditeur (champs répétés `links_other`, `links_info`). */
export function readLinks(form: FormData): { characterId: number; info: string }[] {
	const others = form.getAll('links_other');
	const infos = form.getAll('links_info');
	if (others.length !== infos.length) throw new PlaceError('Personnages : formulaire incomplet, rechargez la page.');
	if (others.length > MAX_PLACE_LINKS) throw new PlaceError(`Personnages : ${MAX_PLACE_LINKS} au plus.`);
	const seen = new Set<number>();
	return others.map((raw, i) => {
		const line = `Personnage n°${i + 1}`;
		const characterId = Number(String(raw));
		if (!Number.isInteger(characterId) || characterId <= 0) throw new PlaceError(`${line} : choisissez le personnage.`);
		if (seen.has(characterId)) throw new PlaceError(`${line} : ce personnage est déjà lié plus haut.`);
		seen.add(characterId);
		const info = String(infos[i] ?? '').trim();
		if (!info) throw new PlaceError(`${line} : indiquez son rôle (« Maire », « Habitant »…).`);
		if (info.length > MAX_RELATION_TEXT) throw new PlaceError(`${line} : ${MAX_RELATION_TEXT} caractères au plus.`);
		return { characterId, info };
	});
}

function readColor(form: FormData): string | null {
	const color = String(form.get('color') ?? '').trim().toLowerCase();
	if (!color) return null;
	if (!/^#[0-9a-f]{6}$/.test(color)) throw new PlaceError('Couleur invalide.');
	return color;
}

/** Couleur du symbole : une couleur de dragon, rien d'autre (elle finit dans un attribut `style`). */
function readInk(form: FormData): string | null {
	const ink = String(form.get('ink') ?? '').trim().toLowerCase();
	if (!ink) return null;
	if (!isSymbolColor(ink)) throw new PlaceError('Couleur du symbole inconnue : choisissez une couleur de dragon.');
	return ink;
}

/** Crée ou modifie un lieu depuis le formulaire de la carte. Renvoie son identifiant. */
export async function savePlace(form: FormData): Promise<number> {
	const id = readOptionalId(form);
	const existing = id ? await prisma.mapPlace.findUnique({ where: { id } }) : null;
	if (id && !existing) throw new PlaceError("Ce lieu n'existe plus.");

	// Un pays vient du dessin : on ne le crée pas et un lieu ne le devient pas. Un territoire reste un
	// territoire, un jeton reste un jeton (seule sa sorte change : ville, village…).
	const asked = String(form.get('kind') ?? '');
	const kind = existing?.kind === 'pays' ? 'pays' : asked;
	if (kind !== 'pays' && !isCreatableKind(kind)) throw new PlaceError('Type de lieu inconnu.');
	if (kind === 'pays' && existing?.kind !== 'pays') throw new PlaceError('Un pays ne se crée pas : il vient du dessin de la carte.');
	if (existing && existing.kind !== 'pays' && (existing.kind === 'territoire') !== (kind === 'territoire'))
		throw new PlaceError('Un territoire ne devient pas un jeton, ni l’inverse : créez un nouveau lieu.');

	const name = String(form.get('name') ?? '').trim();
	if (!name) throw new PlaceError('Le lieu a besoin d’un nom.');
	if (name.length > MAX_PLACE_NAME) throw new PlaceError(`Nom : ${MAX_PLACE_NAME} caractères au plus.`);
	const signature = String(form.get('signature') ?? '').trim() || null;
	if (signature && signature.length > MAX_PLACE_NAME) throw new PlaceError(`Signature : ${MAX_PLACE_NAME} caractères au plus.`);
	const description = String(form.get('description') ?? '').replace(/\r\n?/g, '\n').trim();
	if (description.length > MAX_PLACE_DESCRIPTION) throw new PlaceError(`Description : ${MAX_PLACE_DESCRIPTION} caractères au plus.`);
	const visible = form.get('visible') === 'on';
	const color = readColor(form);
	const ink = readInk(form);
	const links = readLinks(form);
	const upload = form.get('image');
	const newImage = upload instanceof File && upload.size > 0 ? upload : null;
	const dropImage = form.get('image_remove') === 'on';

	if (links.length) {
		const found = await prisma.character.count({ where: { id: { in: links.map((l) => l.characterId) } } });
		if (found !== links.length) throw new PlaceError('Un des personnages liés n’existe plus, rechargez la page.');
	}

	let geometry: { x: number; y: number; country: string | null; shape?: TerritoryShape };
	if (kind === 'pays') {
		const zone = zoneById(existing!.zone);
		geometry = { x: zone?.label.x ?? existing!.x, y: zone?.label.y ?? existing!.y, country: existing!.zone };
	} else if (kind === 'territoire') {
		const points = readPoints(form.get('shape'));
		const country = countryOfPolygon(points);
		const label = territoryLabel(points, zoneById(country)?.rings ?? null, name);
		geometry = { x: label.label.x, y: label.label.y, country, shape: { points, ...label } };
	} else {
		const x = readNumber(form, 'x');
		const y = readNumber(form, 'y');
		if (x === null || y === null) throw new PlaceError('Posez le jeton sur la carte.');
		const px = round(clamp(x, 0, MAP_WIDTH));
		const py = round(clamp(y, 0, MAP_HEIGHT));
		geometry = { x: px, y: py, country: countryAt(px, py) };
	}

	// L'illustration est réencodée avant tout enregistrement : un fichier refusé n'enregistre rien.
	let image = existing?.image ?? null;
	if (newImage) {
		try {
			image = await saveWebpImage(newImage, IMAGE_FOLDER, 1600);
		} catch (e) {
			if (e instanceof UploadError) throw new PlaceError(`Illustration : ${e.message}`);
			throw e;
		}
	} else if (dropImage) image = null;

	const data = {
		kind,
		name,
		signature,
		description,
		color: kind === 'pays' || kind === 'territoire' ? color : null,
		visible,
		x: geometry.x,
		y: geometry.y,
		country: geometry.country,
		image,
		ink,
		shape: geometry.shape ? (geometry.shape as object) : undefined
	};
	if (kind !== 'territoire' && existing?.shape) Object.assign(data, { shape: null });

	let placeId: number;
	try {
		placeId = await prisma.$transaction(async (tx) => {
			const place = existing
				? await tx.mapPlace.update({ where: { id: existing.id }, data: data as never })
				: await tx.mapPlace.create({ data: data as never });
			await tx.mapPlaceCharacter.deleteMany({ where: { placeId: place.id } });
			if (links.length) await tx.mapPlaceCharacter.createMany({ data: links.map((l) => ({ placeId: place.id, ...l })) });
			return place.id;
		});
	} catch (e) {
		if (newImage && image) await removeImage(image);
		throw e;
	}
	// L'ancienne illustration, remplacée ou retirée, quitte le disque.
	if (existing?.image && existing.image !== image) await removeImage(existing.image);
	// Un jeton déplacé depuis sa fiche emmène les bouts de chemin posés sur lui.
	if (existing && isPointKind(kind) && (existing.x !== geometry.x || existing.y !== geometry.y))
		await followPlace([existing.x, existing.y], [geometry.x, geometry.y]);
	return placeId;
}

/** Supprime une illustration de lieu (seulement celles du dossier de la carte). */
async function removeImage(url: string): Promise<void> {
	if (url.startsWith(`/uploads/${IMAGE_FOLDER}/`)) await removeUpload(url);
}

/** Déplace un jeton glissé sur la carte. */
export async function movePlace(id: number, x: number, y: number): Promise<void> {
	if (!Number.isFinite(x) || !Number.isFinite(y)) throw new PlaceError('Position illisible, reposez le jeton.');
	const place = await prisma.mapPlace.findUnique({ where: { id } });
	if (!place) throw new PlaceError("Ce lieu n'existe plus.");
	if (!isPointKind(place.kind)) throw new PlaceError('Seuls les jetons se déplacent ainsi.');
	const px = round(clamp(x, 0, MAP_WIDTH));
	const py = round(clamp(y, 0, MAP_HEIGHT));
	await prisma.mapPlace.update({ where: { id }, data: { x: px, y: py, country: countryAt(px, py) } });
	await followPlace([place.x, place.y], [px, py]);
}

/** Montre ou cache un lieu aux joueurs ; pour un pays, l'ouvre ou le ferme. */
export async function setVisible(id: number, visible: boolean): Promise<void> {
	const found = await prisma.mapPlace.updateMany({ where: { id }, data: { visible } });
	if (!found.count) throw new PlaceError("Ce lieu n'existe plus.");
}

export async function deletePlace(id: number): Promise<void> {
	const place = await prisma.mapPlace.findUnique({ where: { id }, select: { kind: true, image: true } });
	if (!place) return;
	if (place.kind === 'pays') throw new PlaceError('Un pays ne se supprime pas : fermez-le aux joueurs.');
	await prisma.mapPlace.delete({ where: { id } });
	if (place.image) await removeImage(place.image);
}

// ---------- Chemins ----------

/**
 * Zones des pays que traverse un chemin : ses sommets, des points le long de chaque tronçon, et le
 * pourtour de ses deux bouts (un port posé sur la côte compte pour son pays).
 */
export function routeCountries(points: Point[]): string[] {
	const found = new Set<string>();
	const probe = (x: number, y: number) => {
		const country = countryAt(x, y);
		if (country) found.add(country);
	};
	points.forEach(([x, y], i) => {
		probe(x, y);
		if (i === 0) return;
		const [px, py] = points[i - 1];
		const steps = Math.floor(Math.hypot(x - px, y - py) / 20);
		for (let s = 1; s < steps; s++) probe(px + ((x - px) * s) / steps, py + ((y - py) * s) / steps);
	});
	for (const [x, y] of [points[0], points[points.length - 1]])
		for (let a = 0; a < 8; a++) probe(x + 8 * Math.cos((a * Math.PI) / 4), y + 8 * Math.sin((a * Math.PI) / 4));
	return [...found].sort();
}

function storedPoints(value: unknown): Point[] {
	if (!Array.isArray(value)) return [];
	return value.filter(
		(p): p is Point => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
	);
}

/**
 * Chemins de la carte pour ce visiteur. Le MJ voit tout ; un joueur ne voit que les chemins
 * montrés qui ne passent par aucun lieu caché (même s'ils traversent un pays fermé).
 */
export async function mapRoutesFor(isAdmin: boolean): Promise<MapRouteView[]> {
	const rows = await prisma.mapRoute.findMany({ orderBy: { id: 'asc' } });
	const routes: MapRouteView[] = [];
	for (const row of rows) {
		const points = storedPoints(row.points);
		if (!isRouteKind(row.kind) || points.length < 2) continue;
		routes.push({
			id: row.id,
			name: row.name,
			kind: row.kind,
			points,
			pace: row.pace,
			km: row.km,
			description: row.description,
			countries: row.countries ? row.countries.split(',') : [],
			visible: row.visible
		});
	}
	if (isAdmin || !routes.length) return routes;

	const places = await prisma.mapPlace.findMany({ select: { kind: true, zone: true, country: true, visible: true, x: true, y: true } });
	const open = new Set(places.filter((p) => p.kind === 'pays' && p.visible && p.zone).map((p) => p.zone!));
	const hiddenSpots = places
		.filter((p) => isPointKind(p.kind) && (!p.visible || (p.country && !open.has(p.country))))
		.map((p) => [p.x, p.y] as Point);
	return routes.filter((r) => routeSeenByPlayers(r, hiddenSpots));
}

/** Crée ou modifie un chemin depuis le formulaire de la carte. Renvoie son identifiant. */
export async function saveRoute(form: FormData): Promise<number> {
	const id = readOptionalId(form);
	const existing = id ? await prisma.mapRoute.findUnique({ where: { id }, select: { id: true } }) : null;
	if (id && !existing) throw new PlaceError("Ce chemin n'existe plus.");

	const kind = String(form.get('kind') ?? '');
	if (!isRouteKind(kind)) throw new PlaceError('Type de chemin inconnu.');
	const name = String(form.get('name') ?? '').trim();
	if (name.length > MAX_PLACE_NAME) throw new PlaceError(`Nom : ${MAX_PLACE_NAME} caractères au plus.`);
	const description = String(form.get('description') ?? '').replace(/\r\n?/g, '\n').trim();
	if (description.length > MAX_ROUTE_NOTE) throw new PlaceError(`Note : ${MAX_ROUTE_NOTE} caractères au plus.`);
	const pace = Number(form.get('pace') ?? 1);
	if (!isPace(pace)) throw new PlaceError('Allure inconnue.');
	const points = readRoutePoints(form.get('points'));
	const km = readRouteKm(form.get('km'));
	const data = {
		kind: kind as RouteKind,
		name,
		description,
		pace,
		km,
		points: points as object,
		countries: routeCountries(points).join(','),
		visible: form.get('visible') === 'on'
	};
	const route = existing
		? await prisma.mapRoute.update({ where: { id: existing.id }, data })
		: await prisma.mapRoute.create({ data });
	return route.id;
}

/**
 * Longueur d'un chemin, saisie par le MJ : obligatoire, en km (virgule acceptée). C'est elle qui
 * fait les durées des trajets ; l'estimation d'après l'échelle n'est qu'un conseil dans la fiche.
 */
export function readRouteKm(raw: FormDataEntryValue | null): number {
	const text = typeof raw === 'string' ? raw.trim().replace(/\s/g, '').replace(',', '.') : '';
	if (!text) throw new PlaceError('Indiquez la longueur du chemin, en km.');
	const km = Number(text);
	if (!Number.isFinite(km) || km < MIN_ROUTE_KM || km > MAX_ROUTE_KM)
		throw new PlaceError(`Longueur du chemin : entre ${String(MIN_ROUTE_KM).replace('.', ',')} et ${MAX_ROUTE_KM.toLocaleString('fr-FR')} km.`);
	return Math.round(km * 10) / 10;
}

export async function setRouteVisible(id: number, visible: boolean): Promise<void> {
	const found = await prisma.mapRoute.updateMany({ where: { id }, data: { visible } });
	if (!found.count) throw new PlaceError("Ce chemin n'existe plus.");
}

export async function deleteRoute(id: number): Promise<void> {
	await prisma.mapRoute.deleteMany({ where: { id } });
}

/** Un jeton déplacé emmène les sommets de chemin posés sur lui : les chemins restent reliés. */
async function followPlace(from: Point, to: Point): Promise<void> {
	const near = ([x, y]: Point) => Math.abs(x - from[0]) < 0.6 && Math.abs(y - from[1]) < 0.6;
	const routes = await prisma.mapRoute.findMany({ select: { id: true, points: true } });
	for (const route of routes) {
		const points = storedPoints(route.points);
		if (!points.some(near)) continue;
		const moved = points.map((p) => (near(p) ? ([...to] as Point) : p));
		await prisma.mapRoute.update({
			where: { id: route.id },
			data: { points: moved as object, countries: routeCountries(moved).join(',') }
		});
	}
}

// ---------- Réglages des trajets ----------

export async function travelSettings(): Promise<TravelSettings> {
	const row = await prisma.mapSettings.findUnique({ where: { id: 1 } });
	return readTravelSettings(row?.config);
}

const readDecimal = (raw: FormDataEntryValue | null | undefined) => Number(String(raw ?? '').trim().replace(',', '.'));

/** Réglages envoyés par le MJ : largeur du monde, puis un mode par ligne (`mode_id`, `mode_name`, `mode_speed`, `mode_on`). */
export function readTravelForm(form: FormData): TravelSettings {
	const widthKm = readDecimal(form.get('widthKm'));
	if (!Number.isFinite(widthKm) || widthKm < MIN_WIDTH_KM || widthKm > MAX_WIDTH_KM)
		throw new PlaceError(`Largeur du monde : entre ${MIN_WIDTH_KM} et ${MAX_WIDTH_KM.toLocaleString('fr-FR')} km.`);
	const ids = form.getAll('mode_id');
	const names = form.getAll('mode_name');
	const speeds = form.getAll('mode_speed');
	const ons = form.getAll('mode_on');
	if (ids.length !== names.length || speeds.length !== names.length || ons.length !== names.length)
		throw new PlaceError('Modes de transport : formulaire incomplet, rechargez la page.');
	if (!names.length) throw new PlaceError('Gardez au moins un mode de transport.');
	if (names.length > MAX_MODES) throw new PlaceError(`${MAX_MODES} modes de transport au plus.`);

	const used = new Set<string>();
	const modes = names.map((raw, i): TravelMode => {
		const line = `Mode n°${i + 1}`;
		const name = String(raw).trim();
		if (!name) throw new PlaceError(`${line} : donnez-lui un nom.`);
		if (name.length > MAX_MODE_NAME) throw new PlaceError(`${line} : ${MAX_MODE_NAME} caractères au plus.`);
		const speed = readDecimal(speeds[i]);
		if (!Number.isFinite(speed) || speed < 0.1 || speed > MAX_SPEED)
			throw new PlaceError(`${line} : une vitesse entre 0,1 et ${MAX_SPEED.toLocaleString('fr-FR')} km par jour.`);
		const on = String(ons[i]) as Medium;
		if (on !== 'terre' && on !== 'eau' && on !== 'air') throw new PlaceError(`${line} : terre, eau ou airs ?`);
		const given = String(ids[i] ?? '').trim();
		const base = /^[a-z0-9-]{1,24}$/.test(given) && !used.has(given) ? given : modeId(name);
		let id = base;
		for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
		used.add(id);
		return { id, name, speed: Math.round(speed * 10) / 10, on };
	});
	return { widthKm: Math.round(widthKm * 10) / 10, modes };
}

export async function saveTravelSettings(form: FormData): Promise<void> {
	const config = readTravelForm(form) as unknown as object;
	await prisma.mapSettings.upsert({ where: { id: 1 }, create: { id: 1, config }, update: { config } });
}
