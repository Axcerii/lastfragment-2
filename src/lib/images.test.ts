import { describe, expect, it } from 'vitest';
import { isReducible, vignette, vignetteSrcset } from './images';

describe('vignette', () => {
	it('pointe une image envoyée vers sa copie réduite', () => {
		expect(vignette('/uploads/personnages/v1/Adam.png', 480)).toBe('/vignettes/480/uploads/personnages/v1/Adam.png');
		expect(vignette('/uploads/monsters/v1/Loup.JPG', 160)).toBe('/vignettes/160/uploads/monsters/v1/Loup.JPG');
	});

	it('encode accents et espaces, que le srcset ne coupe pas l’adresse', () => {
		expect(vignette('/uploads/personnages/1758761239499-Adam-Détouré.png', 320)).toBe(
			'/vignettes/320/uploads/personnages/1758761239499-Adam-D%C3%A9tour%C3%A9.png'
		);
		expect(vignette('/uploads/personnages/Mon portrait.png', 320)).toBe('/vignettes/320/uploads/personnages/Mon%20portrait.png');
	});

	it('laisse telles quelles les images qui ne se réduisent pas', () => {
		for (const url of [
			'/uploads/personnages/placeholder.svg',
			'/uploads/table/anim.gif',
			'/dragons/normal/Shizari.svg',
			'https://exemple.fr/portrait.png',
			'/uploads/../secret.png',
			'/uploads//x.png',
			'/uploads/personnages/deja%20encode.png'
		]) {
			expect(isReducible(url)).toBe(false);
			expect(vignette(url, 480)).toBe(url);
		}
	});
});

describe('vignetteSrcset', () => {
	it('liste chaque largeur avec son descripteur', () => {
		expect(vignetteSrcset('/uploads/personnages/a.webp', [320, 720])).toBe(
			'/vignettes/320/uploads/personnages/a.webp 320w, /vignettes/720/uploads/personnages/a.webp 720w'
		);
	});

	it('ne propose rien pour une image non réductible', () => {
		expect(vignetteSrcset('/layout/Logo.svg', [320])).toBeUndefined();
	});
});
