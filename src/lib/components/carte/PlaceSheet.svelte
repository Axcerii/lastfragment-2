<script lang="ts">
    // Fiche d'un lieu de la carte : son nom en Artrish (colonne à gauche, comme la signature d'un
    // personnage), son texte transcrit depuis l'Artrish, les personnages qui y sont liés (comme les
    // relations d'une fiche) et les lieux qu'il contient ou qui le contiennent. Une illustration,
    // s'il y en a une, reste discrète sous le texte : on l'agrandit d'un appui.
    import Relations from "$lib/components/personnages/Relations.svelte";
    import RuneName from "$lib/components/personnages/RuneName.svelte";
    import { pointInRing } from "$lib/carte/geometry";
    import { KIND_LABELS, KIND_ORDER, KIND_PLURALS, isPointKind, type PlaceKind } from "$lib/carte/kinds";
    import type { MapPlaceView } from "$lib/carte/types";
    import { vignette } from "$lib/images";
    import { runeReveal } from "$lib/runeReveal";
    import { ZONE_COLORS } from "$lib/carte/zones";
    import CountryEmblem from "./CountryEmblem.svelte";
    import PlaceIcon from "./PlaceIcon.svelte";

    let {
        place,
        places,
        isAdmin = false,
        busy = false,
        onSelect,
        onEdit,
        onToggleVisible,
        onTrip,
    }: {
        place: MapPlaceView;
        /** Lieux visibles de ce visiteur. */
        places: MapPlaceView[];
        isAdmin?: boolean;
        busy?: boolean;
        onSelect: (id: number) => void;
        onEdit?: () => void;
        onToggleVisible?: () => void;
        /** Ouvre le panneau Trajet en partant d'ici, ou pour venir ici. */
        onTrip?: (end: "from" | "to") => void;
    } = $props();

    let enlarged = $state<HTMLDialogElement | null>(null);

    /** Couleur de l'emblème d'un pays : celle de son symbole, sinon sa teinte. */
    const emblemColor = (p: MapPlaceView) => p.ink ?? p.color ?? ZONE_COLORS[p.zone ?? ""] ?? "var(--primary)";

    let country = $derived(
        place.kind === "pays" ? null : (places.find((p) => p.kind === "pays" && p.zone === place.country) ?? null),
    );

    const inTerritory = (t: MapPlaceView, x: number, y: number) =>
        !!t.shape && t.country === place.country && pointInRing(x, y, t.shape.points.flat());

    /** Territoire qui contient ce jeton. */
    let territory = $derived(
        isPointKind(place.kind) ? (places.find((t) => t.kind === "territoire" && inTerritory(t, place.x, place.y)) ?? null) : null,
    );

    /** Lieux de cette zone, par sorte, du plus grand au plus petit. */
    let children = $derived.by(() => {
        let list: MapPlaceView[] = [];
        if (place.kind === "pays") list = places.filter((p) => p.kind !== "pays" && p.country === place.zone);
        else if (place.kind === "territoire" && place.shape)
            list = places.filter((p) => isPointKind(p.kind) && inTerritory(place, p.x, p.y));
        const groups = new Map<PlaceKind, MapPlaceView[]>();
        for (const kind of KIND_ORDER) {
            const items = list.filter((p) => p.kind === kind).sort((a, b) => a.name.localeCompare(b.name, "fr"));
            if (items.length) groups.set(kind, items);
        }
        return [...groups.entries()];
    });

    let hiddenNote = $derived.by(() => {
        if (!isAdmin) return "";
        if (place.kind === "pays") return place.visible ? "" : "Fermé aux joueurs : ils le voient voilé, sans ses lieux.";
        if (!place.visible) return "Caché aux joueurs.";
        if (country && !country.visible) return `Caché aux joueurs tant que ${country.name} est fermé.`;
        return "";
    });
</script>

<article class="sheet">
    <div class="body">
        {#if !place.locked}
            <div class="signature" aria-hidden="true">
                <RuneName name={place.name} signature={place.signature} vertical />
            </div>
        {/if}

        <div class="content">
            <header>
                <p class="kind">
                    {#if place.kind !== "pays"}
                        <PlaceIcon {place} size={20} />
                    {/if}
                    <span>{KIND_LABELS[place.kind]}</span>
                    {#if territory}
                        <span class="sep">·</span>
                        <button type="button" class="link" onclick={() => onSelect(territory!.id)}>{territory.name}</button>
                    {/if}
                    {#if country}
                        <span class="sep">·</span>
                        <CountryEmblem zone={country.zone} color={emblemColor(country)} size={18} />
                        <button type="button" class="link" onclick={() => onSelect(country!.id)}>{country.name}</button>
                    {/if}
                </p>
                {#if place.kind === "pays"}
                    <div class="country-title">
                        <h2>{place.name}</h2>
                        <CountryEmblem zone={place.zone} color={place.locked ? "var(--muted)" : emblemColor(place)} size={58} />
                    </div>
                {:else}
                    <h2>{place.name}</h2>
                {/if}
                {#if hiddenNote}
                    <p class="mj-note">{hiddenNote}</p>
                {/if}
                {#if onTrip && isPointKind(place.kind)}
                    <p class="trip">
                        <span>Trajet :</span>
                        <button type="button" class="link" onclick={() => onTrip("from")}>partir d'ici</button>
                        <span class="sep">·</span>
                        <button type="button" class="link" onclick={() => onTrip("to")}>venir ici</button>
                    </p>
                {/if}
            </header>

            {#if place.locked}
                <p class="veiled">Terre encore voilée. Aucun récit n'en est revenu pour l'instant.</p>
            {:else if place.description}
                {#key place.id}
                    <p class="description" data-rune use:runeReveal={place.description}>{place.description}</p>
                {/key}
            {:else}
                <p class="muted empty">Aucun récit sur ce lieu pour l'instant.</p>
            {/if}

            {#if place.image && !place.locked}
                <button type="button" class="illustration" onclick={() => enlarged?.showModal()} aria-label="Agrandir l'illustration">
                    <img src={vignette(place.image, 320)} alt="" loading="lazy" />
                </button>
                <dialog class="enlarged" bind:this={enlarged} onclick={() => enlarged?.close()} aria-label="Illustration : {place.name}">
                    <img src={vignette(place.image, 1080)} alt="Illustration : {place.name}" />
                    <button type="button" class="close-enlarged" aria-label="Fermer l'illustration">✕</button>
                </dialog>
            {/if}
        </div>
    </div>

    {#if place.links.length > 0}
        <Relations relations={place.links} name={place.name} title="Personnages" class="in-sheet" />
    {/if}

    {#if children.length > 0}
        <section class="children" aria-label="Lieux de {place.name}">
            {#each children as [kind, items] (kind)}
                <div class="group">
                    <h3>{KIND_PLURALS[kind]}</h3>
                    <ul>
                        {#each items as item (item.id)}
                            <li>
                                <button type="button" class="child" class:hidden-place={!item.visible} onclick={() => onSelect(item.id)}>
                                    <PlaceIcon place={item} size={22} />
                                    <span>{item.name}</span>
                                </button>
                            </li>
                        {/each}
                    </ul>
                </div>
            {/each}
        </section>
    {/if}

    {#if isAdmin}
        <footer class="mj">
            <button type="button" class="btn" onclick={onEdit}>Modifier</button>
            <button type="button" class="btn" onclick={onToggleVisible} disabled={busy}>
                {#if place.kind === "pays"}
                    {place.visible ? "Fermer aux joueurs" : "Ouvrir aux joueurs"}
                {:else}
                    {place.visible ? "Cacher aux joueurs" : "Montrer aux joueurs"}
                {/if}
            </button>
        </footer>
    {/if}
</article>

<style>
    .sheet {
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
    }

    .body {
        display: flex;
        gap: 1rem;
        align-items: flex-start;
    }

    /* Le nom en Artrish, en colonne de haut en bas, à gauche du texte. */
    .signature {
        position: sticky;
        top: 0;
        flex-shrink: 0;
        padding-top: 0.2rem;
        color: var(--secondary);
        font-size: 2.6rem;
        max-height: 70vh;
        overflow: hidden;
    }

    .content {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    header {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
    }

    .kind {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.85rem;
        color: var(--muted);
        text-transform: uppercase;
        letter-spacing: 0.08em;
        --marker-fill: #1b1b1b;
        --marker-ink: var(--secondary);
    }

    .sep {
        opacity: 0.6;
    }

    .link {
        padding: 0;
        border: 0;
        background: none;
        color: var(--secondary);
        font: inherit;
        letter-spacing: inherit;
        text-transform: inherit;
        cursor: pointer;
        text-decoration: underline;
        text-underline-offset: 3px;
        text-decoration-color: color-mix(in srgb, var(--secondary) 45%, transparent);
    }

    .link:hover,
    .link:focus-visible {
        color: var(--accent);
    }

    h2 {
        font-family: var(--titleFont);
        font-size: 2.2rem;
        line-height: 1.05;
        overflow-wrap: anywhere;
    }

    /* Un pays : son emblème à côté de son nom. */
    .country-title {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
    }

    .mj-note {
        font-size: 0.8rem;
        align-self: flex-start;
        padding: 0.15rem 0.5rem;
        border-radius: var(--radius);
        background-color: var(--accent);
        color: var(--background);
    }

    .description {
        line-height: 1.55;
        text-align: justify;
        white-space: pre-line;
    }

    .trip {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0.35rem;
        font-size: 0.9rem;
        color: var(--muted);
    }

    /* L'illustration reste secondaire : une petite vignette sous le texte. */
    .illustration {
        align-self: flex-start;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: none;
        overflow: hidden;
        cursor: zoom-in;
        opacity: 0.85;
        transition: var(--transition);
    }

    .illustration:hover,
    .illustration:focus-visible {
        opacity: 1;
        border-color: var(--accent);
    }

    .illustration img {
        display: block;
        width: 8.5rem;
        height: 6rem;
        object-fit: cover;
    }

    .enlarged {
        max-width: min(92vw, 1080px);
        max-height: 92dvh;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: #141414;
        overflow: hidden;
        cursor: zoom-out;
    }

    .enlarged::backdrop {
        background: rgba(0, 0, 0, 0.8);
    }

    .enlarged img {
        display: block;
        max-width: 100%;
        max-height: 92dvh;
        object-fit: contain;
    }

    .close-enlarged {
        position: absolute;
        top: 0.5rem;
        right: 0.5rem;
        width: 2.2rem;
        height: 2.2rem;
        border: 0;
        border-radius: 50%;
        background: rgba(20, 20, 20, 0.75);
        color: var(--foreground);
        cursor: pointer;
    }

    .veiled,
    .empty {
        font-style: italic;
        line-height: 1.5;
    }

    .veiled {
        color: var(--muted);
    }

    /* La rangée des personnages liés, à la largeur de la fiche. */
    .sheet :global(.relations.in-sheet) {
        width: 100%;
    }

    .sheet :global(.relations.in-sheet h2) {
        font-size: 1.4rem;
    }

    .sheet :global(.relations.in-sheet .relation) {
        width: 8rem;
    }

    .sheet :global(.relations.in-sheet .portrait) {
        width: 6.5rem;
    }

    .sheet :global(.relations.in-sheet .rune) {
        font-size: 1.3rem;
    }

    .children {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    h3 {
        font-family: var(--titleFont);
        font-size: 1.15rem;
        margin-bottom: 0.4rem;
        color: var(--primary);
    }

    ul {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .child {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        padding: 0.3rem 0.65rem 0.3rem 0.35rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: rgba(27, 27, 27, 0.6);
        color: var(--foreground);
        font: inherit;
        font-size: 0.95rem;
        cursor: pointer;
        transition: var(--transition);
        --marker-fill: #1b1b1b;
        --marker-ink: var(--secondary);
    }

    .child:hover,
    .child:focus-visible {
        border-color: var(--accent);
        color: var(--accent);
    }

    .child.hidden-place {
        opacity: 0.55;
        border-style: dashed;
    }

    .mj {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        padding-top: 1rem;
        border-top: 1px solid var(--border);
    }

    @media (max-width: 760px) {
        .signature {
            font-size: 2rem;
        }

        h2 {
            font-size: 1.8rem;
        }
    }
</style>
