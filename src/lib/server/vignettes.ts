// Copies réduites des images envoyées, servies par /vignettes/<largeur>/<image> (voir $lib/images).
// Fabriquées à la première demande, puis gardées dans le dossier d'envoi (le volume en production) :
// les portraits déjà en ligne en profitent sans rien préparer, et une image remplacée sous le même
// nom donne une nouvelle copie (la clé dépend de sa taille et de sa date).

import { mkdir, rename, unlink } from 'fs/promises';
import path from 'path';
import { isReducible, VIGNETTE_WIDTHS, type VignetteWidth } from '$lib/images';
import { decoder, exists, keyOf, resolveImage, serial, VIGNETTE_FOLDER } from './cards/images';
import { uploadDir } from './uploads';

const QUALITY = 82;

export const isVignetteWidth = (width: number): width is VignetteWidth =>
	(VIGNETTE_WIDTHS as readonly number[]).includes(width);

/** Copies en cours de fabrication : deux visiteurs qui demandent la même attendent le même travail. */
const pending = new Map<string, Promise<string | null>>();

/**
 * Fichier WebP de la copie réduite d'une image, fabriqué s'il n'existe pas encore.
 * `null` si l'image est introuvable ou illisible : l'appelant renvoie alors vers l'original.
 */
export async function vignetteFile(url: string, width: VignetteWidth): Promise<{ file: string; key: string } | null> {
	if (!isReducible(url)) return null;
	const source = await resolveImage(url);
	if (!source) return null;
	const key = `${await keyOf(url, source)}-${width}`;
	const target = path.join(uploadDir(), VIGNETTE_FOLDER, String(width), `${key}.webp`);
	if (await exists(target)) return { file: target, key };

	let job = pending.get(target);
	if (!job) {
		job = build(source, target, width).finally(() => pending.delete(target));
		pending.set(target, job);
	}
	const file = await job;
	return file ? { file, key } : null;
}

async function build(source: string, target: string, width: number): Promise<string | null> {
	await mkdir(path.dirname(target), { recursive: true });
	// Écrite à côté puis renommée : personne ne lit jamais une copie à moitié écrite.
	const temp = `${target}.${process.pid}-${Date.now()}.tmp`;
	try {
		await serial(() =>
			decoder(source)
				.rotate()
				// Les portraits sont en hauteur : la largeur décide, la hauteur ne fait que borner.
				.resize({ width, height: width * 2, fit: 'inside', withoutEnlargement: true })
				.webp({ quality: QUALITY, effort: 4 })
				.toFile(temp)
		);
		await rename(temp, target);
		return target;
	} catch {
		await unlink(temp).catch(() => {});
		return null;
	}
}
