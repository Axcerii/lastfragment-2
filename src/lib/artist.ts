// Lien vers l'artiste d'une illustration (compte Twitter/X, Instagram, site perso…), affiché sur la
// fiche d'un personnage ou d'un monstre quand il est renseigné.
// Partagé entre le serveur (contrôle avant enregistrement) et le navigateur (affichage).

export const MAX_ARTIST_LINK = 255;

/** Comptes dont le premier segment du chemin est le pseudo : affichés « @pseudo ». */
const HANDLE_HOSTS = ['x.com', 'twitter.com', 'instagram.com', 'tiktok.com', 'threads.net', 'deviantart.com'];

/** Premiers segments qui ne sont pas un pseudo (pages du site lui-même). */
const NOT_HANDLES = new Set(['i', 'intent', 'home', 'search', 'explore', 'hashtag', 'tag', 'settings', 'share']);

/** Préfixes de langue de Pixiv (« /en/users/123 »). */
const PIXIV_LANGS = new Set(['en', 'ja', 'zh', 'zh-tw', 'ko']);

function toUrl(value: string): URL | null {
	try {
		const url = new URL(value);
		// Seuls les liens web sont acceptés : jamais de `javascript:`, `data:`…
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
		if (!url.hostname.includes('.') || url.username || url.password) return null;
		return url;
	} catch {
		return null;
	}
}

/**
 * Saisie du MJ → lien enregistré. Vide : `null`. Sans « https:// » (« x.com/pseudo »), il est ajouté.
 */
export function parseArtistLink(
	raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
	if (typeof raw !== 'string') return { ok: false, error: '« Artiste » : valeur invalide.' };
	const text = raw.trim();
	if (!text) return { ok: true, value: null };
	const url = toUrl(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
	if (!url) return { ok: false, error: '« Artiste » doit être un lien web (https://…).' };
	const value = url.href;
	if (value.length > MAX_ARTIST_LINK) {
		return { ok: false, error: `« Artiste » dépasse ${MAX_ARTIST_LINK} caractères.` };
	}
	return { ok: true, value };
}

/** Lien sûr à mettre dans un `href`, ou `null` (valeur vide ou venue d'ailleurs que du formulaire). */
export function safeArtistLink(value: string | null | undefined): string | null {
	return value ? (toUrl(value)?.href ?? null) : null;
}

function decode(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/**
 * Compte reconnu dans un lien : `{ handle }` quand le pseudo est dans l'adresse, `{ site, id }` quand
 * seul un numéro de compte y figure (Pixiv, Weibo). `null` : pas un compte connu.
 */
function account(url: URL): { handle: string } | { site: string; id: string } | null {
	const host = url.hostname.replace(/^(www|m)\./, '');
	const segments = url.pathname.split('/').filter(Boolean).map(decode);
	const first = segments[0];
	const handle = (h: string | undefined) => (h && !NOT_HANDLES.has(h.toLowerCase()) ? { handle: h.replace(/^@/, '') } : null);

	if (HANDLE_HOSTS.includes(host)) return handle(first);
	if (host === 'bsky.app') return first === 'profile' ? handle(segments[1]) : null;

	// DeviantArt, ancienne forme : pseudo.deviantart.com
	const sub = host.match(/^([a-z0-9-]+)\.deviantart\.com$/i);
	if (sub) return handle(sub[1]);

	// Pixiv : pixiv.net/users/123 (avec ou sans langue), member.php?id=123 ; pixiv.me/pseudo
	if (host === 'pixiv.me') return handle(first);
	if (host === 'pixiv.net') {
		const path = PIXIV_LANGS.has(first?.toLowerCase() ?? '') ? segments.slice(1) : segments;
		if (path[0] === 'users' && /^\d+$/.test(path[1] ?? '')) return { site: 'Pixiv', id: path[1] };
		const id = url.searchParams.get('id');
		if (/^member(_illust)?\.php$/.test(path[0] ?? '') && id && /^\d+$/.test(id)) return { site: 'Pixiv', id };
		return null;
	}

	// Weibo : weibo.com/u/123, weibo.com/123, weibo.com/n/pseudo, weibo.com/pseudo ; m.weibo.cn/u/123, /profile/123
	if (host === 'weibo.com' || host === 'weibo.cn') {
		if ((first === 'u' || first === 'profile') && /^\d+$/.test(segments[1] ?? '')) return { site: 'Weibo', id: segments[1] };
		if (first === 'n') return handle(segments[1]);
		if (first && /^\d+$/.test(first)) return { site: 'Weibo', id: first };
		if (host === 'weibo.com' && first && !['p', 'detail', 'status', 'ttarticle', 'tv'].includes(first)) return handle(first);
		return null;
	}
	return null;
}

/** Texte du lien : « @pseudo » pour les comptes connus, « Pixiv · 123 » sans pseudo, sinon le site seul. */
export function artistLabel(href: string): string {
	const url = new URL(href);
	const found = account(url);
	if (found && 'handle' in found) return `@${found.handle}`;
	if (found) return `${found.site} · ${found.id}`;
	return decode(url.hostname.replace(/^www\./, ''));
}
