import { describe, expect, it } from 'vitest';
import { parseInline, parseStory, plainText } from './story';
import {
	answerMatches,
	chapterOpen,
	checkChapter,
	cleanText,
	gateView,
	isSitePath,
	normalizeAnswer,
	parseBlocks,
	parseGate,
	parseLock,
	riddleWait,
	slugify,
	type Gate,
	type StepShape
} from './types';

describe('quêtes : texte mis en forme', () => {
	it('gras, italique et les deux', () => {
		expect(parseInline('Un **mot** et un *autre* et ***tout***.')).toEqual([
			{ style: '', text: 'Un ' },
			{ style: 'b', text: 'mot' },
			{ style: '', text: ' et un ' },
			{ style: 'i', text: 'autre' },
			{ style: '', text: ' et ' },
			{ style: 'bi', text: 'tout' },
			{ style: '', text: '.' }
		]);
	});

	it('un astérisque seul reste un astérisque', () => {
		expect(parseInline('5 * 3 = 15')).toEqual([{ style: '', text: '5 * 3 = 15' }]);
		expect(parseInline('**pas fermé')).toEqual([{ style: '', text: '**pas fermé' }]);
	});

	it('une balise reste du texte', () => {
		const nodes = parseStory('<script>alert(1)</script> et <img src=x onerror=alert(1)>');
		expect(nodes).toEqual([{ kind: 'p', spans: [{ style: '', text: '<script>alert(1)</script> et <img src=x onerror=alert(1)>' }] }]);
	});

	it('titres, citations, séparateurs et paragraphes', () => {
		const nodes = parseStory('## Le col\nPremière ligne\nseconde ligne\n\n> Une voix\n> dans la brume\n---\nFin');
		expect(nodes.map((n) => n.kind)).toEqual(['h', 'p', 'quote', 'hr', 'p']);
		expect(nodes[1]).toEqual({ kind: 'p', spans: [{ style: '', text: 'Première ligne\nseconde ligne' }] });
		expect(nodes[2]).toEqual({ kind: 'quote', spans: [{ style: '', text: 'Une voix\ndans la brume' }] });
	});

	it('texte brut sans marques', () => {
		expect(plainText('## Titre\n**Gras** et *italique*')).toBe('Titre\nGras et italique');
	});
});

describe('quêtes : nettoyage', () => {
	it('garde les retours à la ligne, retire les caractères de contrôle', () => {
		expect(cleanText('a\u0000b\r\nc\n\n\n\n\nd  ', 100)).toBe('ab\nc\n\n\nd');
	});

	it('adresses d’images du site seulement', () => {
		expect(isSitePath('/uploads/cartes/sources/a.webp')).toBe(true);
		for (const bad of ['https://x.io/a.png', '//x.io/a.png', 'javascript:alert(1)', '/a/../b.png', '/a b.png', '/a".png']) {
			expect(isSitePath(bad)).toBe(false);
		}
	});

	it('slug', () => {
		expect(slugify('Le Col des Murmures !')).toBe('le-col-des-murmures');
		expect(slugify('***')).toBe('aventure');
	});
});

describe('quêtes : lecture des étapes', () => {
	it('lit les trois sortes de blocs', () => {
		const blocks = parseBlocks([
			{ kind: 'texte', text: 'Il était une fois' },
			{ kind: 'image', src: '/uploads/a.webp', caption: 'Le col', large: '/pirate.webp' },
			{ kind: 'dialogue', characterId: 3, name: '', text: 'Halte !' }
		]);
		expect(blocks.ok && blocks.value).toEqual([
			{ kind: 'texte', text: 'Il était une fois' },
			{ kind: 'image', src: '/uploads/a.webp', large: null, caption: 'Le col' },
			{ kind: 'dialogue', characterId: 3, name: '', portrait: null, text: 'Halte !' }
		]);
	});

	it('refuse un bloc inconnu, une image externe, un dialogue sans personne', () => {
		expect(parseBlocks([{ kind: 'html', text: '<b>' }]).ok).toBe(false);
		expect(parseBlocks([{ kind: 'image', src: 'https://x.io/a.png' }]).ok).toBe(false);
		expect(parseBlocks([{ kind: 'dialogue', text: 'Qui parle ?' }]).ok).toBe(false);
		expect(parseBlocks([{ kind: 'texte', text: 'x'.repeat(20_001) }]).ok).toBe(false);
	});

	it('lit une demande de cartes précise', () => {
		const gate = parseGate({ kind: 'cartes', lines: [{ count: 1, rarity: 4, type: 'personnage', lineage: 'Goliath', wearMin: 0.9 }], next: 5 });
		expect(gate).toEqual({
			ok: true,
			value: {
				kind: 'cartes',
				label: 'Montrer',
				next: 5,
				lines: [{ count: 1, templateId: null, setId: null, rarity: 4, rarityUp: false, wear: null, wearUp: false, type: 'personnage', lineage: 'Goliath', wearMin: 0.9 }]
			}
		});
	});

	it('énigme : réponses dédoublonnées, au moins une', () => {
		const gate = parseGate({ kind: 'enigme', answers: ['La Brume', ' la brume ', ''], next: 2 });
		expect(gate.ok && gate.value).toMatchObject({ answers: ['La Brume', 'la brume'] });
		expect(parseGate({ kind: 'enigme', answers: ['  '], next: 2 }).ok).toBe(false);
	});

	it('choix : de 2 à 6, chacun avec un texte', () => {
		expect(parseGate({ kind: 'choix', options: [{ label: 'Seul', next: 1 }] }).ok).toBe(false);
		expect(parseGate({ kind: 'choix', options: [{ label: 'A', next: 1 }, { label: '', next: 2 }] }).ok).toBe(false);
		expect(parseGate({ kind: 'choix', options: [{ label: 'A', next: 1 }, { label: 'B', next: null }] }).ok).toBe(true);
	});

	it('verrou de cartes et verrou de joueurs', () => {
		const lock = parseLock({ kind: 'cartes', title: 'La porte', lines: [{ target: 50, lineage: 'Shizari', wear: 'marquee' }] });
		expect(lock.ok && lock.value).toMatchObject({ kind: 'cartes', title: 'La porte', lines: [{ target: 50, lineage: 'Shizari', wear: 'marquee' }] });
		expect(parseLock({ kind: 'joueurs', count: 12 })).toMatchObject({ ok: true, value: { kind: 'joueurs', count: 12, title: 'Événement collectif' } });
		expect(parseLock({ kind: 'cartes', lines: [] }).ok).toBe(false);
		expect(parseLock(null)).toEqual({ ok: true, value: null });
	});
});

describe('quêtes : vérification d’un chapitre', () => {
	const step = (id: number, gate: Gate): StepShape => ({ id, title: `É${id}`, gate });
	const suite = (next: number | null): Gate => ({ kind: 'suite', label: 'Continuer', next });
	const fin: Gate = { kind: 'fin', label: 'Fin' };

	it('un parcours propre ne signale rien', () => {
		const steps = [
			step(1, { kind: 'choix', options: [{ label: 'A', next: 2 }, { label: 'B', next: 3 }] }),
			step(2, suite(4)),
			step(3, { kind: 'enigme', answers: ['x'], hint: '', next: 4 }),
			step(4, fin)
		];
		expect(checkChapter(steps, 1)).toEqual([]);
	});

	it('signale le départ manquant, les flèches vides ou cassées, les étapes isolées et les culs-de-sac', () => {
		const steps = [step(1, suite(2)), step(2, suite(99)), step(3, fin), step(4, suite(null)), step(5, suite(5))];
		const issues = checkChapter(steps, 1);
		const text = issues.map((i) => i.message).join('\n');
		expect(text).toContain('mène à une étape supprimée');
		expect(text).toContain('ne dit pas vers quelle étape aller');
		expect(text).toContain('n’est atteinte par aucun chemin');
		expect(text).toContain('Aucun chemin ne mène à une fin');
		expect(checkChapter(steps, null).some((i) => i.message.startsWith('Choisis l’étape'))).toBe(true);
	});

	it('une boucle qui peut sortir n’est pas un cul-de-sac', () => {
		const steps = [step(1, { kind: 'choix', options: [{ label: 'Encore', next: 1 }, { label: 'Sortir', next: 2 }] }), step(2, fin)];
		expect(checkChapter(steps, 1).filter((i) => i.level === 'erreur')).toEqual([]);
	});

	it('une boucle sans sortie est un cul-de-sac', () => {
		const steps = [step(1, { kind: 'choix', options: [{ label: 'A', next: 2 }, { label: 'B', next: 3 }] }), step(2, suite(5)), step(3, suite(4)), step(4, suite(3)), step(5, fin)];
		const issues = checkChapter(steps, 1);
		expect(issues.some((i) => i.stepId === 3 && i.message.includes('cul-de-sac'))).toBe(true);
	});
});

describe('quêtes : calendrier et énigmes', () => {
	const now = new Date('2026-12-05T12:00:00Z');
	const before = new Date('2026-12-01T00:00:00Z');
	const after = new Date('2026-12-10T00:00:00Z');

	it('un chapitre s’ouvre à sa date et quand le verrou précédent est levé', () => {
		expect(chapterOpen({ opensAt: null }, null, now).open).toBe(true);
		expect(chapterOpen({ opensAt: after }, null, now)).toEqual({ open: false, waitingDate: after, waitingLock: false });
		expect(chapterOpen({ opensAt: before }, { hasLock: true, filledAt: null }, now)).toEqual({ open: false, waitingDate: null, waitingLock: true });
		expect(chapterOpen({ opensAt: before }, { hasLock: true, filledAt: before }, now).open).toBe(true);
		expect(chapterOpen({ opensAt: after }, { hasLock: true, filledAt: null }, now)).toEqual({ open: false, waitingDate: after, waitingLock: true });
		expect(chapterOpen({ opensAt: null }, { hasLock: false, filledAt: null }, now).open).toBe(true);
	});

	it('réponses comparées sans majuscules, accents ni ponctuation', () => {
		expect(normalizeAnswer('  L’Œil   de Pura ! ')).toBe('loeildepura');
		expect(answerMatches({ answers: ['l’œil de Pura'] }, 'LOEIL DE PURA')).toBe(true);
		expect(answerMatches({ answers: ['brume'] }, '')).toBe(false);
		expect(answerMatches({ answers: ['brume'] }, '!!!')).toBe(false);
	});

	it('attente après une erreur, et dix essais par heure', () => {
		const t = (s: number) => new Date(now.getTime() - s * 1000);
		expect(riddleWait([], now)).toBeNull();
		expect(riddleWait([t(10)], now)).toEqual(new Date(t(10).getTime() + 30_000));
		expect(riddleWait([t(40)], now)).toBeNull();
		const ten = Array.from({ length: 10 }, (_, i) => t(3000 - i * 60));
		expect(riddleWait(ten, now)).toEqual(new Date(ten[0].getTime() + 3_600_000));
		expect(riddleWait([t(4000), ...ten.slice(1)], now)).toBeNull();
	});

	it('la vue joueur d’une condition ne contient ni réponse ni étape suivante', () => {
		const view = gateView({ kind: 'enigme', answers: ['secret'], hint: 'Pense au vent', next: 9 });
		expect(JSON.stringify(view)).not.toContain('secret');
		expect(view).not.toHaveProperty('next');
		const choice = gateView({ kind: 'choix', options: [{ label: 'A', next: 3 }, { label: 'B', next: 4 }] });
		expect(choice).toEqual({ kind: 'choix', options: ['A', 'B'] });
	});
});
