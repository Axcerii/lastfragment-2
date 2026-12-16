import { describe, expect, it } from 'vitest';
import { DEFAULT_INK, isDark, isSymbolColor, markerColors, markerStyle, SYMBOL_COLORS, symbolColorName } from './kinds';

describe('couleurs des symboles', () => {
	it('propose les onze couleurs des dragons, Pura par défaut', () => {
		expect(SYMBOL_COLORS.map((c) => c.name)).toEqual(
			expect.arrayContaining(['Artrish', 'Yinva', 'Guizamark', 'Shizari', 'Pestia', 'Chronos', 'Aqua', 'Goliath', 'Drii', 'Lada', 'Pura'])
		);
		expect(SYMBOL_COLORS).toHaveLength(11);
		expect(symbolColorName(DEFAULT_INK)).toBe('Pura');
		expect(symbolColorName('#E5B8CC')).toBe('Yinva');
	});

	it('n’accepte qu’une couleur de dragon', () => {
		expect(isSymbolColor('#e5b8cc')).toBe(true);
		expect(isSymbolColor('#123456')).toBe(false);
		expect(isSymbolColor('red; background: url(x)')).toBe(false);
	});

	it('garde un jeton lisible : trait de couleur sur fond sombre, ou l’inverse pour une capitale', () => {
		expect(markerColors('ville', '#e5b8cc')).toEqual({ ink: '#e5b8cc', fill: '#1b1b1b' });
		expect(markerColors('capitale', '#e5b8cc')).toEqual({ fill: '#e5b8cc', ink: '#1b1b1b' });
		expect(markerColors('village', null).ink).toBe(DEFAULT_INK);
	});

	it('une couleur sombre (Shizari) passe sur un fond clair', () => {
		expect(isDark('#1b1b1b')).toBe(true);
		expect(isDark('#e5b8cc')).toBe(false);
		expect(markerColors('ville', '#1b1b1b').fill).not.toBe('#1b1b1b');
		expect(markerColors('capitale', '#1b1b1b').ink).not.toBe('#1b1b1b');
		expect(markerStyle('ville', '#ca4444')).toBe('--marker-ink: #ca4444; --marker-fill: #1b1b1b');
	});
});
