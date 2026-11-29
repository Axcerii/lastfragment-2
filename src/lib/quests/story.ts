// Texte des quêtes : une mise en forme légère, tapée au clavier, lue ici en arbre. L'arbre est
// dessiné par Story.svelte avec de vrais éléments (jamais `{@html}`) : une balise tapée dans le
// texte reste du texte, et le MJ ne peut rien injecter dans la page des joueurs, même par erreur.
//
//   Paragraphes séparés par une ligne vide (un simple retour à la ligne est gardé tel quel)
//   ## Titre                 (une ligne)
//   > Citation               (une ou plusieurs lignes qui se suivent)
//   ---                      (séparateur)
//   **gras**, *italique*, ***les deux***

export type Span = { style: '' | 'b' | 'i' | 'bi'; text: string };

export type StoryNode =
	| { kind: 'p'; spans: Span[] }
	| { kind: 'h'; spans: Span[] }
	| { kind: 'quote'; spans: Span[] }
	| { kind: 'hr' };

/** Gras et italique dans une ligne. Un astérisque seul, sans sa paire, reste un astérisque. */
export function parseInline(text: string): Span[] {
	const spans: Span[] = [];
	const push = (style: Span['style'], value: string) => {
		if (!value) return;
		const last = spans[spans.length - 1];
		if (last && last.style === style) last.text += value;
		else spans.push({ style, text: value });
	};
	const re = /\*\*\*([^*\n](?:[^\n]*?[^*\n])?)\*\*\*|\*\*([^*\n](?:[^\n]*?[^*\n])?)\*\*|\*([^*\s](?:[^*\n]*?[^*\s])?)\*/g;
	let at = 0;
	for (const m of text.matchAll(re)) {
		push('', text.slice(at, m.index));
		if (m[1] !== undefined) push('bi', m[1]);
		else if (m[2] !== undefined) push('b', m[2]);
		else push('i', m[3]);
		at = (m.index ?? 0) + m[0].length;
	}
	push('', text.slice(at));
	return spans;
}

/** Arbre d'un texte de quête. */
export function parseStory(text: string): StoryNode[] {
	const nodes: StoryNode[] = [];
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	let para: string[] = [];
	let quote: string[] = [];

	const flushPara = () => {
		if (para.length) nodes.push({ kind: 'p', spans: parseInline(para.join('\n')) });
		para = [];
	};
	const flushQuote = () => {
		if (quote.length) nodes.push({ kind: 'quote', spans: parseInline(quote.join('\n')) });
		quote = [];
	};

	for (const raw of lines) {
		const line = raw.trimEnd();
		if (/^\s*$/.test(line)) {
			flushPara();
			flushQuote();
		} else if (/^\s*-{3,}\s*$/.test(line)) {
			flushPara();
			flushQuote();
			nodes.push({ kind: 'hr' });
		} else if (/^\s*#{1,3}\s+\S/.test(line)) {
			flushPara();
			flushQuote();
			nodes.push({ kind: 'h', spans: parseInline(line.replace(/^\s*#{1,3}\s+/, '')) });
		} else if (/^\s*>/.test(line)) {
			flushPara();
			quote.push(line.replace(/^\s*>\s?/, ''));
		} else {
			flushQuote();
			para.push(line);
		}
	}
	flushPara();
	flushQuote();
	return nodes;
}

/** Texte brut, sans les marques de mise en forme (résumés, aperçus, recherche). */
export function plainText(text: string): string {
	return parseStory(text)
		.map((n) => (n.kind === 'hr' ? '' : n.spans.map((s) => s.text).join('')))
		.filter(Boolean)
		.join('\n');
}
