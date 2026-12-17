<script lang="ts">
    // Fiche d'un chemin : son genre, son allure, les lieux qu'il relie, sa longueur et le temps qu'il
    // faut pour le parcourir avec chaque mode de transport qui l'emprunte.
    import {
        formatDays,
        formatKm,
        paceLabel,
        ROUTE_LABELS,
        ROUTE_MEDIUM,
        routeEnds,
        routeKm,
        type MapRouteView,
        type Network,
        type TravelSettings,
    } from "$lib/carte/trajets";
    import type { MapPlaceView } from "$lib/carte/types";
    import RouteIcon from "./RouteIcon.svelte";

    let {
        route,
        places,
        network,
        settings,
        isAdmin = false,
        blocked = false,
        busy = false,
        onSelectPlace,
        onEdit,
        onToggleVisible,
    }: {
        route: MapRouteView;
        places: MapPlaceView[];
        network: Network;
        settings: TravelSettings;
        isAdmin?: boolean;
        /** Montré, mais caché aux joueurs parce qu'il passe par un lieu caché (pour le MJ). */
        blocked?: boolean;
        busy?: boolean;
        onSelectPlace: (id: number) => void;
        onEdit?: () => void;
        onToggleVisible?: () => void;
    } = $props();

    /** La longueur choisie par le MJ (estimée d'après l'échelle tant qu'il ne l'a pas fixée). */
    let km = $derived(routeKm(route, settings));
    let modes = $derived(settings.modes.filter((m) => m.on === ROUTE_MEDIUM[route.kind]));
    let ends = $derived.by(() => {
        const { start, end } = routeEnds(network, route);
        const named = (ids: number[]) => ids.map((id) => places.find((p) => p.id === id)).filter((p): p is MapPlaceView => !!p);
        return { start: named(start), end: named(end) };
    });
</script>

<article class="route-sheet">
    <header>
        <p class="kind">
            <RouteIcon kind={route.kind} size={20} />
            <span>{ROUTE_LABELS[route.kind]}</span>
            <span class="sep">·</span>
            <span>Allure {paceLabel(route.pace).toLowerCase()}</span>
        </p>
        <h2>{route.name || ROUTE_LABELS[route.kind]}</h2>
        {#if isAdmin && !route.visible}
            <p class="mj-note">Caché aux joueurs.</p>
        {:else if isAdmin && blocked}
            <p class="mj-note">Montré, mais les joueurs ne le voient pas : il passe par un lieu qu'ils ne voient pas (caché, ou dans un pays fermé).</p>
        {/if}
        {#if isAdmin && route.km === null}
            <p class="mj-note">Longueur pas encore choisie : estimée d'après l'échelle. Fixe-la dans « Modifier ».</p>
        {/if}
    </header>

    {#if ends.start.length || ends.end.length}
        <p class="ends">
            {#if ends.start.length}
                De
                {#each ends.start as p, i (p.id)}{#if i > 0}, {/if}<button type="button" class="link" onclick={() => onSelectPlace(p.id)}>{p.name}</button>{/each}
            {/if}
            {#if ends.end.length}
                {ends.start.length ? "à" : "Jusqu'à"}
                {#each ends.end as p, i (p.id)}{#if i > 0}, {/if}<button type="button" class="link" onclick={() => onSelectPlace(p.id)}>{p.name}</button>{/each}
            {/if}
        </p>
    {/if}

    {#if route.description}
        <p class="description">{route.description}</p>
    {/if}

    <!-- Les kilomètres restent au MJ : l'échelle de la carte ne fait pas encore foi pour les joueurs. -->
    <dl class="times">
        {#if isAdmin}
            <div>
                <dt>Longueur</dt>
                <dd>{route.km === null ? "≈ " : ""}{formatKm(km)}</dd>
            </div>
        {/if}
        {#each modes as m (m.id)}
            <div>
                <dt>{m.name}</dt>
                <dd>{!isAdmin && route.km === null ? "≈ " : ""}{formatDays(km / (m.speed * route.pace))}</dd>
            </div>
        {/each}
    </dl>

    {#if isAdmin}
        <footer class="mj">
            <button type="button" class="btn" onclick={onEdit}>Modifier</button>
            <button type="button" class="btn" onclick={onToggleVisible} disabled={busy}>
                {route.visible ? "Cacher aux joueurs" : "Montrer aux joueurs"}
            </button>
        </footer>
    {/if}
</article>

<style>
    .route-sheet {
        display: flex;
        flex-direction: column;
        gap: 1.1rem;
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
    }

    .sep {
        opacity: 0.6;
    }

    h2 {
        font-family: var(--titleFont);
        font-size: 2rem;
        line-height: 1.05;
        overflow-wrap: anywhere;
    }

    .mj-note {
        font-size: 0.8rem;
        align-self: flex-start;
        padding: 0.15rem 0.5rem;
        border-radius: var(--radius);
        background-color: var(--accent);
        color: var(--background);
    }

    .ends {
        line-height: 1.5;
    }

    .link {
        padding: 0;
        border: 0;
        background: none;
        color: var(--secondary);
        font: inherit;
        cursor: pointer;
        text-decoration: underline;
        text-underline-offset: 3px;
        text-decoration-color: color-mix(in srgb, var(--secondary) 45%, transparent);
    }

    .link:hover,
    .link:focus-visible {
        color: var(--accent);
    }

    .description {
        line-height: 1.55;
        white-space: pre-line;
        font-style: italic;
    }

    .times {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
    }

    .times div {
        display: flex;
        justify-content: space-between;
        gap: 1rem;
        padding: 0.35rem 0;
        border-bottom: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
    }

    dd {
        color: var(--secondary);
        white-space: nowrap;
    }

    .mj {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        padding-top: 1rem;
        border-top: 1px solid var(--border);
    }

    @media (max-width: 760px) {
        h2 {
            font-size: 1.7rem;
        }
    }
</style>
