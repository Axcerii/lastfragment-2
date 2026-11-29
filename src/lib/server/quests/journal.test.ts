import { describe, expect, it } from 'vitest';
import { buildJournal, questCard, type ChapterData, type LockStats, type ProgressData, type QuestData, type StepData } from './journal';

const quest: QuestData = { id: 1, slug: 'col', title: 'Le Col', summary: '', cover: null, status: 'publiee' };
const now = new Date('2026-12-05T12:00:00Z');
const later = new Date('2026-12-20T00:00:00Z');

const chapters: ChapterData[] = [
	{
		id: 10,
		questId: 1,
		position: 1,
		title: 'La brume',
		opensAt: null,
		lock: { kind: 'cartes', title: 'La porte', text: 'Il faut des cartes.', lines: [{ templateId: null, setId: null, rarity: null, rarityUp: false, wear: null, wearUp: false, target: 3 }], reward: { points: 5, boosters: 0, held: [], cards: [] } },
		lockFilledAt: null,
		startStepId: 100
	},
	{ id: 11, questId: 1, position: 2, title: 'Le secret du roi', opensAt: later, lock: null, lockFilledAt: null, startStepId: 200 }
];

const step = (id: number, chapterId: number, gate: StepData['gate'], text: string): StepData => ({
	id,
	chapterId,
	position: id,
	title: `interne ${id}`,
	blocks: [{ kind: 'texte', text }],
	gate,
	reward: null
});

const steps = new Map<number, StepData>([
	[100, step(100, 10, { kind: 'choix', options: [{ label: 'Gauche', next: 101 }, { label: 'Droite', next: 102 }] }, 'Le carrefour')],
	[101, step(101, 10, { kind: 'enigme', answers: ['réponse-secrète'], hint: 'Pense au vent', next: 103 }, 'La statue parle')],
	[102, step(102, 10, { kind: 'suite', label: 'Continuer', next: 103 }, 'TEXTE-DE-LA-BRANCHE-NON-PRISE')],
	[103, step(103, 10, { kind: 'fin', label: 'Fin' }, 'TEXTE-DE-LA-FIN')],
	[200, step(200, 11, { kind: 'fin', label: 'Fin' }, 'TEXTE-DU-CHAPITRE-2')]
]);

const stats = new Map<number, LockStats>([[10, { done: [1], finishers: 0, contributors: [{ playerId: 7, name: 'Lyra', count: 1 }], mineShown: [55] }]]);

const progress = (over: Partial<ProgressData> = {}): ProgressData => ({
	chapterId: 10,
	stepId: 101,
	path: [{ s: 100, c: 0 }, { s: 101 }],
	rewarded: [],
	misses: [],
	finishedAt: null,
	...over
});

describe('quêtes : journal envoyé à un joueur', () => {
	it('ne contient ni réponse d’énigme, ni étape non atteinte, ni flèche, ni chapitre fermé', () => {
		// Le serveur ne charge que le chemin du joueur ; même s'il en chargeait plus, rien d'autre ne sort.
		const journal = buildJournal({ quest, chapters, steps, progress: progress(), locks: stats, excluded: [], viewerId: 7, now });
		const text = JSON.stringify(journal);
		expect(text).not.toContain('réponse-secrète');
		expect(text).not.toContain('TEXTE-DE-LA-BRANCHE-NON-PRISE');
		expect(text).not.toContain('TEXTE-DE-LA-FIN');
		expect(text).not.toContain('TEXTE-DU-CHAPITRE-2');
		expect(text).not.toContain('Le secret du roi');
		expect(text).not.toContain('"next"');
		expect(text).not.toContain('interne');
		expect(journal.current?.gate).toEqual({ kind: 'enigme', hint: 'Pense au vent' });
	});

	it('montre le chemin parcouru avec le choix fait', () => {
		const journal = buildJournal({ quest, chapters, steps, progress: progress(), locks: stats, excluded: [], viewerId: 7, now });
		expect(journal.history).toEqual([{ chapterId: 10, position: 1, title: 'La brume', steps: [{ stepId: 100, blocks: [{ kind: 'texte', text: 'Le carrefour' }], choice: 'Gauche' }] }]);
		expect(journal.chapters.map((c) => [c.state, c.title])).toEqual([
			['en-cours', 'La brume'],
			['ferme', null]
		]);
	});

	it('après la fin du chapitre : attente de la date et du verrou', () => {
		const journal = buildJournal({
			quest,
			chapters,
			steps,
			progress: progress({ stepId: null, path: [{ s: 100, c: 0 }, { s: 101 }, { s: 103 }] }),
			locks: stats,
			excluded: [],
			viewerId: 7,
			now
		});
		expect(journal.current).toBeNull();
		expect(journal.ahead).toEqual({ kind: 'attente', position: 2, opensAt: later.toISOString(), waitingLock: true });
		expect(journal.chapters[0].state).toBe('fini');
	});

	it('chapitre suivant prêt quand la date est passée et le verrou levé', () => {
		const open = chapters.map((c) => (c.id === 10 ? { ...c, lockFilledAt: now } : { ...c, opensAt: null }));
		const journal = buildJournal({ quest, chapters: open, steps, progress: progress({ stepId: null }), locks: stats, excluded: [], viewerId: 7, now });
		expect(journal.ahead).toEqual({ kind: 'chapitre', chapterId: 11, position: 2, title: 'Le secret du roi' });
	});

	it('le verrou dit ce qu’a apporté le joueur, sans identifiant des autres', () => {
		const journal = buildJournal({ quest, chapters, steps, progress: progress(), locks: stats, excluded: [], viewerId: 7, now });
		expect(journal.locks).toHaveLength(1);
		expect(journal.locks[0]).toMatchObject({ title: 'La porte', filled: false, mine: 1, mineShown: [55], contributors: [{ name: 'Lyra', count: 1 }] });
		expect(journal.locks[0].lines[0]).toMatchObject({ target: 3, done: 1 });
		expect(JSON.stringify(journal.locks)).not.toContain('playerId');
	});

	it('pas commencée : un bouton pour commencer si le premier chapitre est ouvert', () => {
		const journal = buildJournal({ quest, chapters, steps: new Map(), progress: null, locks: stats, excluded: [], viewerId: 7, now });
		expect(journal.started).toBe(false);
		expect(journal.ahead).toEqual({ kind: 'debut' });
		const closed = buildJournal({ quest, chapters: chapters.map((c) => ({ ...c, opensAt: later })), steps: new Map(), progress: null, locks: stats, excluded: [], viewerId: 7, now });
		expect(closed.ahead).toEqual({ kind: 'attente', position: 1, opensAt: later.toISOString(), waitingLock: false });
	});

	it('vignette : état et progression des verrous', () => {
		expect(questCard(quest, chapters, null, stats, now)).toMatchObject({ state: 'nouvelle', locks: [{ title: 'La porte', percent: 33 }] });
		expect(questCard(quest, chapters, progress(), stats, now)).toMatchObject({ state: 'en-cours', position: 1 });
		expect(questCard(quest, chapters, progress({ stepId: null }), stats, now)).toMatchObject({ state: 'attente', position: 2 });
		expect(questCard(quest, chapters, progress({ stepId: null, finishedAt: now }), stats, now)).toMatchObject({ state: 'finie' });
	});
});
