<script lang="ts">
    // Texte d'une quête, dessiné à partir de son arbre (lib/quests/story.ts). Que des éléments
    // Svelte : rien de ce qu'a tapé le MJ n'est interprété comme du HTML.
    import { parseStory, type Span } from "$lib/quests/story";
    import { runeReveal } from "$lib/runeReveal";

    // reveal : le texte se transcrit depuis l'Artrish la première fois qu'il paraît (côté joueur ;
    // jamais dans l'aperçu de l'éditeur, qui change à chaque frappe).
    let { text, reveal = false }: { text: string; reveal?: boolean } = $props();
    let nodes = $derived(parseStory(text));
</script>

{#snippet spans(list: Span[])}
    {#each list as s, i (i)}
        {#if s.style === "b"}<strong>{s.text}</strong>
        {:else if s.style === "i"}<em>{s.text}</em>
        {:else if s.style === "bi"}<strong><em>{s.text}</em></strong>
        {:else}{s.text}{/if}
    {/each}
{/snippet}

<div class="story" data-rune={reveal ? "" : undefined} use:runeReveal={reveal ? text : null}>
    {#each nodes as node, i (i)}
        {#if node.kind === "h"}
            <h3>{@render spans(node.spans)}</h3>
        {:else if node.kind === "quote"}
            <blockquote>{@render spans(node.spans)}</blockquote>
        {:else if node.kind === "hr"}
            <hr />
        {:else}
            <p>{@render spans(node.spans)}</p>
        {/if}
    {/each}
</div>

<style>
    .story {
        display: flex;
        flex-direction: column;
        gap: 0.85em;
        font-family: var(--titleFont);
        font-size: 1.12em;
        line-height: 1.55;
        overflow-wrap: break-word;
    }

    p,
    blockquote {
        margin: 0;
        white-space: pre-line;
        text-wrap: pretty;
    }

    h3 {
        margin: 0.4em 0 0;
        font-size: 1.35em;
        color: var(--accent);
        text-wrap: balance;
    }

    blockquote {
        padding: 0.1em 0 0.1em 1em;
        border-left: 2px solid var(--secondary);
        font-style: italic;
        color: color-mix(in srgb, var(--foreground) 85%, var(--secondary));
    }

    hr {
        width: 40%;
        margin: 0.6em auto;
        border: none;
        border-top: 1px solid var(--border);
    }

    strong {
        color: var(--foreground);
    }
</style>
