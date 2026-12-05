<script lang="ts">
    // Blocs d'une étape tels que les lit le joueur : texte, illustration, réplique d'un personnage.
    // L'aperçu de l'éditeur du MJ utilise le même composant.
    import type { Block } from "$lib/quests/types";
    import Story from "./Story.svelte";

    /** reveal : les textes se transcrivent depuis l'Artrish (étape en cours côté joueur). */
    let { blocks, reveal = false }: { blocks: Block[]; reveal?: boolean } = $props();
</script>

<div class="blocks">
    {#each blocks as block, i (i)}
        {#if block.kind === "texte"}
            {#if block.text.trim()}<Story text={block.text} {reveal} />{/if}
        {:else if block.kind === "image"}
            <figure>
                <img src={block.large ?? block.src} alt={block.caption} loading="lazy" />
                {#if block.caption}<figcaption>{block.caption}</figcaption>{/if}
            </figure>
        {:else if block.kind === "dialogue"}
            <div class="dialogue">
                {#if block.portrait}
                    <img class="portrait" src={block.portrait} alt="" loading="lazy" />
                {:else}
                    <span class="portrait empty" aria-hidden="true">{(block.name || "?").charAt(0)}</span>
                {/if}
                <div class="speech">
                    <strong class="who">{block.name || "Personnage"}</strong>
                    <Story text={block.text} {reveal} />
                </div>
            </div>
        {/if}
    {/each}
</div>

<style>
    .blocks {
        display: flex;
        flex-direction: column;
        gap: 1.4rem;
    }

    figure {
        margin: 0;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    figure img {
        width: 100%;
        max-height: 70vh;
        object-fit: contain;
        border-radius: var(--radius);
        background: rgba(0, 0, 0, 0.25);
    }

    figcaption {
        font-size: 0.8rem;
        color: var(--muted);
        text-align: center;
        font-style: italic;
    }

    .dialogue {
        display: grid;
        grid-template-columns: 3.4rem minmax(0, 1fr);
        gap: 0.8rem;
        align-items: start;
    }

    .portrait {
        width: 3.4rem;
        height: 3.4rem;
        border-radius: 50%;
        object-fit: cover;
        border: 1px solid var(--secondary);
        background: var(--surface-raised);
    }

    .portrait.empty {
        display: grid;
        place-items: center;
        font-family: var(--titleFont);
        font-size: 1.4rem;
        color: var(--secondary);
    }

    .speech {
        position: relative;
        min-width: 0;
        padding: 0.7rem 0.95rem;
        border-radius: 0 var(--radius) var(--radius) var(--radius);
        background: var(--surface-raised);
        border: 1px solid color-mix(in srgb, var(--secondary) 35%, transparent);
    }

    .who {
        display: block;
        margin-bottom: 0.2rem;
        font-size: 0.8rem;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--secondary);
    }

    .speech :global(.story) {
        font-size: 1.02em;
    }
</style>
