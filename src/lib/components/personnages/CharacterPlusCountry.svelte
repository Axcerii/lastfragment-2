<script lang="ts">
    import type { Snippet } from "svelte";
    import { portrait } from "$lib/game/labels";
    import { vignette, vignetteSrcset } from "$lib/images";

    let {
        image,
        name = "Erreur",
        title = "",
        country = "Inconnu",
        dead = false,
        compact = false,
        aside,
    }: {
        /** Sans image, la silhouette par défaut est affichée. */
        image?: string | null;
        name?: string;
        title?: string;
        country?: string;
        /** Portrait et ornements grisés, « Décédé » sous le nom et le titre. */
        dead?: boolean;
        /** Format du profil : portrait de 207 px, ornement sous le nom au lieu de chevaucher le portrait. */
        compact?: boolean;
        /** Contenu posé à côté du portrait, centré sur sa hauteur (la signature en Artrish). */
        aside?: Snippet;
    } = $props();
</script>

{#snippet picture()}
    <div class="image">
        <div
            class="background-pays secondary-svg"
            style="background-image: url('/pays/{country}.svg')"
        ></div>
        <!-- portrait sur ~400 px de haut : la copie réduite suffit, même sur un écran à haute densité -->
        <img
            src={vignette(portrait(image), 720)}
            srcset={vignetteSrcset(portrait(image), [480, 720, 1080])}
            sizes="(max-width: 600px) 90vw, 400px"
            alt="Image de {name},{title}"
        />
    </div>
{/snippet}

<div class="container" class:compact class:dead>
    {#if aside}
        <div class="image-row">
            {@render aside()}
            {@render picture()}
        </div>
    {:else}
        {@render picture()}
    {/if}
    <div class="name">
        <h2>
            {name}{#if title}
                <span class="title">, {title}</span>
            {/if}
        </h2>
        {#if dead}
            <p class="status">Décédé</p>
        {/if}
    </div>
    <img
        src="/personnages/Dialogueboxup.svg"
        alt=""
        class="secondary-svg dialogue-box"
    />
</div>

<style>
    .container {
        position: relative;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        min-width: 25%;
        width: 25rem;
        max-width: 95%;
        aspect-ratio: 1;
    }

    .background-pays {
        width: 100%;
        height: 100%;
        position: absolute;
        opacity: 0.6;
        background-position: center;
        background-size: 80%;
        background-repeat: no-repeat;
        z-index: -1;
    }

    .image {
        width: 100%;
        height: 100%;
        position: relative;
        overflow: hidden;
        margin: auto;
    }

    /* Portrait accompagné : le contenu d'à côté se règle depuis la page (`aside`). */
    .image-row {
        position: relative;
        display: flex;
        width: 100%;
        height: 100%;
        min-height: 0;
    }

    /* sans marge automatique : l'image s'étire sur toute la hauteur de la rangée */
    .image-row > .image {
        flex: 1;
        min-width: 0;
        height: auto;
        margin: 0;
    }

    .image img {
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
        height: 100%;
        width: auto;
        object-fit: cover;
    }
    .name {
        width: 100%;
        color: var(--foreground);
        text-align: center;
    }
    .secondary-svg {
        width: 100%;
        height: 100%;
        position: absolute;
        z-index: -1;
    }

    h2 {
        font-size: 2rem;
    }

    /* Mort : tout est grisé sauf la mention, qui garde sa couleur. */
    .dead .image,
    .dead .dialogue-box {
        filter: grayscale(1);
    }

    .status {
        color: var(--accent);
        font-family: var(--titleFont);
        font-size: 1.2rem;
        letter-spacing: 0.08em;
    }

    .compact {
        width: 100%;
        max-width: 100%;
        aspect-ratio: auto;
        gap: 0;
    }

    .compact .image {
        width: 207px;
        height: 214px;
        flex-shrink: 0;
    }

    .compact .image img {
        top: 0;
        height: 205px;
    }

    .compact .background-pays {
        top: 9px;
        height: 205px;
    }

    .compact h2 {
        margin-top: 0.75rem;
        font-size: 32px;
        font-weight: normal;
    }

    .compact .dialogue-box {
        position: static;
        transform: none;
        width: 110px;
    }

    .dialogue-box {
        position: absolute;
        bottom: -3rem;
        left: 50%;
        transform: translateX(-50%);
        width: 200px;
        height: auto;
        z-index: 10;
    }
</style>
