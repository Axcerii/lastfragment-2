<script lang="ts">
    // Lieux de la carte liés à un personnage, en bas de sa fiche : son rôle et le lieu, chacun
    // ouvrant la carte sur ce lieu.
    import type { PlaceKind } from "$lib/carte/kinds";
    import PlaceIcon from "./PlaceIcon.svelte";

    let {
        places,
        name,
    }: {
        places: {
            id: number;
            kind: PlaceKind;
            zone: string | null;
            name: string;
            ink: string | null;
            color: string | null;
            info: string;
            hidden: boolean;
        }[];
        name: string;
    } = $props();
</script>

<section class="places" aria-label="Lieux de {name}">
    <header>
        <img src="/personnages/Plume.svg" alt="" class="plume" />
        <h2>Sur la carte</h2>
        <span class="line"></span>
    </header>
    <ul>
        {#each places as place (place.id)}
            <li>
                <a href="/outils/carte?lieu={place.id}" class:hidden-place={place.hidden}>
                    <PlaceIcon {place} size={26} />
                    <span>
                        <small>{place.info}</small>
                        <strong>{place.name}</strong>
                    </span>
                    {#if place.hidden}
                        <em class="flag">Caché</em>
                    {/if}
                </a>
            </li>
        {/each}
    </ul>
</section>

<style>
    .places {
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

    ul {
        display: flex;
        flex-wrap: wrap;
        gap: 0.6rem;
    }

    a {
        display: flex;
        align-items: center;
        gap: 0.6rem;
        padding: 0.45rem 0.9rem 0.45rem 0.5rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: rgba(27, 27, 27, 0.7);
        transition: var(--transition);
        --marker-fill: #1b1b1b;
        --marker-ink: var(--secondary);
    }

    a:hover,
    a:focus-visible {
        border-color: var(--accent);
        --marker-ink: var(--accent);
    }

    a.hidden-place {
        border-style: dashed;
    }

    span {
        display: flex;
        flex-direction: column;
        gap: 0.1rem;
    }

    small {
        font-size: 0.78rem;
        font-style: italic;
        color: var(--accent);
    }

    strong {
        font-family: var(--titleFont);
        font-size: 1.15rem;
    }

    .flag {
        font-size: 0.7rem;
        font-style: normal;
        padding: 0.05rem 0.4rem;
        border-radius: var(--radius);
        background-color: var(--accent);
        color: var(--background);
    }

    @media screen and (max-width: 600px) {
        .places {
            width: 95%;
        }
    }
</style>
