import { error, redirect, type RequestHandler } from '@sveltejs/kit';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import { Readable } from 'stream';
import { isReducible } from '$lib/images';
import { isVignetteWidth, vignetteFile } from '$lib/server/vignettes';

// Copie réduite d'une image envoyée : /vignettes/480/uploads/personnages/x.png (voir $lib/images).

const HEADERS = {
	// Comme les fichiers de static/ (server.js) : un jour sans rien redemander, puis vérification
	// en arrière-plan. L'ETag change si l'original est remplacé sous le même nom.
	'Cache-Control': 'public, max-age=86400, stale-while-revalidate=2592000',
	'X-Content-Type-Options': 'nosniff'
};

export const GET: RequestHandler = async ({ params, request }) => {
	const width = Number(params.largeur);
	const url = `/${params.image ?? ''}`;
	if (!isVignetteWidth(width) || !isReducible(url)) error(404, 'Image introuvable.');

	const vignette = await vignetteFile(url, width);
	// Image introuvable ou illisible par le serveur : le navigateur tente l'original, comme avant.
	if (!vignette) redirect(302, encodeURI(url));

	const etag = `"${vignette.key}"`;
	if (request.headers.get('if-none-match') === etag) {
		return new Response(null, { status: 304, headers: { ...HEADERS, ETag: etag } });
	}
	const { size } = await stat(vignette.file);
	return new Response(Readable.toWeb(createReadStream(vignette.file)) as ReadableStream, {
		headers: { ...HEADERS, ETag: etag, 'Content-Type': 'image/webp', 'Content-Length': String(size) }
	});
};
