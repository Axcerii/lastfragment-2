// Copies réduites des images envoyées (portraits surtout). Un portrait peut peser plusieurs Mo
// alors qu'une carte l'affiche sur 300 px : la route /vignettes/<largeur>/<image> en sert une copie
// WebP à la bonne taille, fabriquée par le serveur à la première demande puis gardée sur le disque.
// L'original reste intact, et rien n'est à préparer à la main quand une image est envoyée.

/** Largeurs proposées : une liste fermée, pour que personne ne fasse calculer mille tailles au serveur. */
export const VIGNETTE_WIDTHS = [160, 320, 480, 720, 1080] as const;
export type VignetteWidth = (typeof VIGNETTE_WIDTHS)[number];

/** Images que le serveur sait réduire : celles du dossier d'envoi, en png, jpg ou webp. */
const REDUCIBLE = /^\/uploads\/[^?#]+\.(png|jpe?g|webp)$/i;

export function isReducible(url: string): boolean {
	// « % » : une adresse déjà encodée le serait deux fois ; elle garde l'original.
	return REDUCIBLE.test(url) && !url.includes('..') && !url.includes('//') && !url.includes('%');
}

/** Adresse de la copie réduite d'une image, ou l'image elle-même si elle ne se réduit pas (svg, gif…). */
export function vignette(url: string, width: VignetteWidth): string {
	return isReducible(url) ? encodeURI(`/vignettes/${width}${url}`) : url;
}

/**
 * `srcset` d'une image en plusieurs largeurs : le navigateur prend la plus petite qui suffit à
 * l'écran (taille affichée × densité de pixels). `undefined` si l'image ne se réduit pas.
 */
export function vignetteSrcset(url: string, widths: readonly VignetteWidth[]): string | undefined {
	if (!isReducible(url)) return undefined;
	return widths.map((width) => `${vignette(url, width)} ${width}w`).join(', ');
}
