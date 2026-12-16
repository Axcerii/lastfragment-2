<script lang="ts">
    // Personnages liés, en bas d'une fiche : une rangée qui défile de gauche à droite.
    // Chaque lien montre le portrait, le nom en Artrish, le nom en latin et la relation.
    import { countryIcon, portrait } from "$lib/game/labels";
    import { vignette, vignetteSrcset } from "$lib/images";
    import RuneName from "./RuneName.svelte";

    interface Linked {
        id: number;
        name: string;
        signature: string | null;
        title: string | null;
        image: string | null;
        country: string;
        dead: boolean;
        info: string;
        flags: string[];
    }

    let {
        relations,
        name,
        title = "Relations",
        class: className = "",
    }: {
        relations: Linked[];
        name: string;
        /** Titre de la rangée (« Personnages » sur la fiche d'un lieu de la carte). */
        title?: string;
        class?: string;
    } = $props();

    let track = $state<HTMLElement | null>(null);
    let atStart = $state(true);
    let atEnd = $state(true);

    function measure() {
        if (!track) return;
        atStart = track.scrollLeft <= 2;
        atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    }

    function slide(direction: 1 | -1) {
        track?.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: "smooth" });
    }

    // La molette verticale fait défiler la rangée, tant qu'il reste de la place dans ce sens.
    function wheel(event: WheelEvent) {
        if (!track || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        const max = track.scrollWidth - track.clientWidth;
        if (max <= 0) return;
        const next = track.scrollLeft + event.deltaY;
        if ((event.deltaY < 0 && track.scrollLeft <= 0) || (event.deltaY > 0 && track.scrollLeft >= max)) return;
        event.preventDefault();
        track.scrollLeft = Math.max(0, Math.min(max, next));
    }

    $effect(() => {
        if (!track) return;
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(track);
        return () => observer.disconnect();
    });
</script>

<section class="relations {className}" aria-label="{title} de {name}">
    <header>
        <img src="/personnages/Plume.svg" alt="" class="plume" />
        <h2>{title}</h2>
        <span class="line"></span>
        {#if !(atStart && atEnd)}
            <div class="arrows">
                <button type="button" onclick={() => slide(-1)} disabled={atStart} aria-label="{title} : précédents">‹</button>
                <button type="button" onclick={() => slide(1)} disabled={atEnd} aria-label="{title} : suivants">›</button>
            </div>
        {/if}
    </header>

    <div class="track-wrap" class:fade-start={!atStart} class:fade-end={!atEnd}>
        <ul class="track" bind:this={track} onscroll={measure} onwheel={wheel}>
            {#each relations as relation (relation.id)}
                <li>
                    <a href="/personnages/{relation.id}" class="relation" class:dead={relation.dead}>
                        <span class="portrait">
                            <span class="emblem" style="background-image: url('{countryIcon(relation.country)}')"></span>
                            <img
                                src={vignette(portrait(relation.image), 320)}
                                srcset={vignetteSrcset(portrait(relation.image), [160, 320, 480])}
                                sizes="180px"
                                alt=""
                                loading="lazy"
                                decoding="async"
                            />
                        </span>
                        <RuneName name={relation.name} signature={relation.signature} class="rune" />
                        <strong class="name">{relation.name}</strong>
                        <span class="info">{relation.info}</span>
                        {#if relation.flags.length}
                            <span class="flags">{relation.flags.join(" · ")}</span>
                        {/if}
                    </a>
                </li>
            {/each}
        </ul>
    </div>
</section>

<style>
    .relations {
        width: min(65%, 70rem);
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    header {
        display: flex;
        align-items: center;
        gap: 0.75rem;
    }

    .plume {
        width: 1.4rem;
    }

    h2 {
        font-family: var(--titleFont);
        font-size: 1.8rem;
        font-weight: normal;
    }

    .line {
        flex: 1;
        height: 1px;
        background: linear-gradient(90deg, var(--secondary), transparent);
        opacity: 0.6;
    }

    .arrows {
        display: flex;
        gap: 0.4rem;
    }

    .arrows button {
        width: 2.2rem;
        height: 2.2rem;
        border: 1px solid var(--secondary);
        border-radius: 50%;
        background: rgba(27, 27, 27, 0.8);
        color: var(--secondary);
        font-size: 1.3rem;
        line-height: 1;
        cursor: pointer;
        transition: var(--transition);
    }

    .arrows button:hover:not(:disabled) {
        background: var(--secondary);
        color: var(--background);
    }

    .arrows button:disabled {
        opacity: 0.3;
        cursor: default;
    }

    /* Bords fondus quand il reste des relations à faire défiler de ce côté. */
    .track-wrap {
        --fade-start: 0px;
        --fade-end: 0px;
        mask-image: linear-gradient(90deg, transparent, #000 var(--fade-start), #000 calc(100% - var(--fade-end)), transparent);
    }

    .track-wrap.fade-start {
        --fade-start: 3rem;
    }

    .track-wrap.fade-end {
        --fade-end: 3rem;
    }

    .track {
        display: flex;
        gap: 1.5rem;
        overflow-x: auto;
        overscroll-behavior-x: contain;
        scroll-snap-type: x proximity;
        padding: 0.5rem 0.25rem 1rem;
        list-style: none;
        scrollbar-width: thin;
        scrollbar-color: var(--primary) transparent;
    }

    .track li {
        flex: 0 0 auto;
        scroll-snap-align: start;
    }

    .relation {
        width: 10.5rem;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.35rem;
        text-align: center;
        color: var(--foreground);
    }

    .portrait {
        position: relative;
        width: 9rem;
        aspect-ratio: 1;
        border-radius: 50%;
        border: 2px solid var(--secondary);
        background: radial-gradient(circle at 50% 35%, #2a2a2a, #101010 70%);
        box-shadow:
            0 0 0 5px rgba(27, 27, 27, 0.9),
            0 0 0 6px color-mix(in srgb, var(--secondary) 45%, transparent);
        overflow: hidden;
        transition: var(--transition);
    }

    .emblem {
        position: absolute;
        inset: 12%;
        background-size: contain;
        background-position: center;
        background-repeat: no-repeat;
        opacity: 0.25;
        filter: invert(76%) sepia(57%) saturate(281%) hue-rotate(2deg) brightness(88%) contrast(87%);
    }

    .portrait img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: top center;
        z-index: 1;
        transition: transform 0.4s ease;
    }

    /* Le nom en Artrish, sous le portrait ; il s'éclaire au survol. */
    .relation :global(.rune) {
        margin-top: 0.6rem;
        max-width: 100%;
        overflow: hidden;
        color: var(--secondary);
        font-size: 1.6rem;
        opacity: 0.85;
        transition: var(--transition);
    }

    .relation:hover :global(.rune),
    .relation:focus-visible :global(.rune) {
        opacity: 1;
        color: var(--accent);
    }

    .relation.dead .portrait img,
    .relation.dead .emblem {
        filter: grayscale(1);
    }

    .name {
        font-family: var(--titleFont);
        font-size: 1.25rem;
        line-height: 1.1;
    }

    .info {
        font-size: 0.85rem;
        color: var(--accent);
        font-style: italic;
        line-height: 1.2;
        overflow-wrap: anywhere;
    }

    .flags {
        font-size: 0.7rem;
        padding: 0.05rem 0.4rem;
        border-radius: var(--radius);
        background-color: var(--accent);
        color: var(--background);
    }

    .relation:hover .portrait,
    .relation:focus-visible .portrait {
        border-color: var(--accent);
        transform: translateY(-3px);
    }

    .relation:hover .portrait img {
        transform: scale(1.06);
    }

    @media (prefers-reduced-motion: reduce) {
        .portrait,
        .portrait img {
            transition: none;
        }
    }

    @media screen and (max-width: 600px) {
        .relations {
            width: 95%;
        }

        .arrows {
            display: none;
        }

        .track {
            gap: 1rem;
        }

        .relation {
            width: 8rem;
        }

        .portrait {
            width: 7rem;
        }

        .relation :global(.rune) {
            font-size: 1.3rem;
        }
    }
</style>
