<script lang="ts">
    // Fiche MJ d'un chemin, en création ou en modification. Le tracé se règle sur la carte (le
    // brouillon `draft`) ; le genre, le nom, la longueur, l'allure et la note ici.
    //
    // La longueur est toujours choisie par le MJ. Deux conseillers l'aident sans décider pour lui :
    // l'estimation d'après l'échelle de la carte, et le calcul inverse (« 3 jours à pied » → km).
    // Les durées que donnera la longueur saisie s'affichent en dessous.
    import { untrack } from "svelte";
    import { isPointKind } from "$lib/carte/kinds";
    import {
        ATTACH,
        estimateKm,
        formatDays,
        formatKm,
        MAX_ROUTE_KM,
        MAX_ROUTE_NOTE,
        MIN_ROUTE_KM,
        PACES,
        ROUTE_KINDS,
        ROUTE_LABELS,
        ROUTE_MEDIUM,
        type MapRouteView,
        type TravelSettings,
    } from "$lib/carte/trajets";
    import type { MapPlaceView, PlaceDraft } from "$lib/carte/types";
    import type { Point } from "$lib/carte/zones";
    import RouteIcon from "./RouteIcon.svelte";

    let {
        route = null,
        draft,
        places,
        routes,
        settings,
        busy = false,
        error = "",
        onSubmit,
        onCancel,
        onDelete,
    }: {
        /** Chemin modifié ; `null` pour une création. */
        route?: MapRouteView | null;
        draft: PlaceDraft;
        places: MapPlaceView[];
        routes: MapRouteView[];
        /** Échelle et modes de transport : pour les conseils et les durées. */
        settings: TravelSettings;
        busy?: boolean;
        error?: string;
        onSubmit: (form: FormData) => void;
        onCancel: () => void;
        onDelete?: () => void;
    } = $props();

    const uid = $props.id();
    // La fiche est recréée pour chaque chemin : sa valeur de départ suffit.
    let kind = $state(untrack(() => route?.kind ?? "route"));
    let pace = $state(untrack(() => route?.pace ?? 1));
    /** Longueur saisie, telle que tapée (la virgule est acceptée). */
    let kmText = $state(untrack(() => (route?.km != null ? String(route.km).replace(".", ",") : "")));

    const decimal = (text: string) => {
        const n = Number(text.trim().replace(/\s/g, "").replace(",", "."));
        return text.trim() && Number.isFinite(n) ? n : null;
    };
    const round = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
    const asText = (n: number) => String(round(n)).replace(".", ",");

    let km = $derived(decimal(kmText));
    /** Conseil n°1 : la longueur du tracé d'après l'échelle de la carte (il suit le tracé). */
    let estimate = $derived(estimateKm(draft.points, settings));
    /** Les modes qui empruntent ce genre de chemin. */
    let modes = $derived(settings.modes.filter((m) => m.on === ROUTE_MEDIUM[kind]));

    // Conseil n°2 : la longueur qui donne la durée voulue avec un mode.
    let wantedDays = $state("");
    let wantedMode = $state(untrack(() => settings.modes.find((m) => m.on === ROUTE_MEDIUM[route?.kind ?? "route"])?.id ?? ""));
    let wantedKm = $derived.by(() => {
        const days = decimal(wantedDays);
        const mode = modes.find((m) => m.id === wantedMode) ?? modes[0];
        return days && days > 0 && mode ? days * mode.speed * pace : null;
    });

    /** À quoi se relie un bout du tracé : un lieu, un autre chemin, ou rien. */
    function endOf(point: Point | undefined): { text: string; free: boolean } {
        if (!point) return { text: "", free: true };
        const place = places.find((p) => isPointKind(p.kind) && Math.hypot(p.x - point[0], p.y - point[1]) <= ATTACH);
        if (place) return { text: place.name, free: false };
        const joined = routes.some(
            (r) => r.id !== route?.id && r.points.some((q) => Math.abs(q[0] - point[0]) < 0.06 && Math.abs(q[1] - point[1]) < 0.06),
        );
        return joined ? { text: "un autre chemin", free: false } : { text: "bout libre", free: true };
    }

    let start = $derived(endOf(draft.points[0]));
    let end = $derived(endOf(draft.points[draft.points.length - 1]));

    function submit(event: SubmitEvent) {
        event.preventDefault();
        const form = new FormData(event.currentTarget as HTMLFormElement);
        form.set("points", JSON.stringify(draft.points));
        onSubmit(form);
    }
</script>

<form class="route-form" onsubmit={submit}>
    <h2>{route ? `Modifier : ${route.name || ROUTE_LABELS[route.kind]}` : "Nouveau chemin"}</h2>
    {#if route}
        <input type="hidden" name="id" value={route.id} />
    {/if}

    <p class="ends">
        Relie <strong class:free={start.free}>{start.text}</strong> à <strong class:free={end.free}>{end.text}</strong>
    </p>
    <p class="muted hint">
        {draft.points.length} points. Glisse un point pour le déplacer, un petit rond pour en ajouter un, double-clic sur un point pour
        le retirer. Un bout posé sur un lieu ou sur un sommet d'un autre chemin s'y relie : c'est ce qui permet de calculer les trajets.
    </p>

    <fieldset class="kinds">
        <legend>Type</legend>
        {#each ROUTE_KINDS as k (k)}
            <label class="kind" class:checked={kind === k}>
                <input type="radio" name="kind" value={k} bind:group={kind} />
                <RouteIcon kind={k} size={22} />
                <span>{ROUTE_LABELS[k]}</span>
            </label>
        {/each}
    </fieldset>

    <label for="{uid}-name">Nom <span class="muted">(facultatif)</span></label>
    <input id="{uid}-name" name="name" type="text" maxlength="255" value={route?.name ?? ""} placeholder="Route royale" autocomplete="off" />

    <fieldset class="length">
        <legend>Longueur</legend>
        <div class="km-row">
            <input
                id="{uid}-km"
                name="km"
                type="text"
                inputmode="decimal"
                required
                bind:value={kmText}
                placeholder="Ex. {asText(estimate)}"
                aria-label="Longueur du chemin, en km"
                aria-describedby="{uid}-km-help"
                autocomplete="off"
            />
            <span>km</span>
        </div>
        {#if route && route.km === null}
            <p class="mj-note">Longueur pas encore choisie : les trajets l'estiment d'après l'échelle en attendant.</p>
        {/if}

        <div class="advice" id="{uid}-km-help">
            <p>
                <span class="muted">Conseil : d'après l'échelle de la carte, ce tracé fait</span>
                <strong>{formatKm(estimate)}</strong>.
                <button type="button" class="link" onclick={() => (kmText = asText(estimate))}>Prendre cette longueur</button>
            </p>
            {#if modes.length}
                <p class="by-time">
                    <span class="muted">Ou d'après la durée :</span>
                    <input type="text" inputmode="decimal" bind:value={wantedDays} placeholder="3" aria-label="Durée voulue, en jours" />
                    <span class="muted">jours</span>
                    <select bind:value={wantedMode} aria-label="Mode de transport pour la durée voulue">
                        {#each modes as m (m.id)}
                            <option value={m.id}>{m.name.toLowerCase()}</option>
                        {/each}
                    </select>
                    {#if wantedKm}
                        <span class="muted">→</span>
                        <button type="button" class="link" onclick={() => (kmText = asText(wantedKm!))}>{formatKm(wantedKm)}</button>
                    {/if}
                </p>
            {/if}
        </div>

        {#if km && km >= MIN_ROUTE_KM && km <= MAX_ROUTE_KM && modes.length}
            <ul class="durations" aria-label="Durées avec cette longueur">
                {#each modes as m (m.id)}
                    <li><span>{m.name}</span><strong>{formatDays(km / (m.speed * pace))}</strong></li>
                {/each}
            </ul>
        {/if}
    </fieldset>

    <fieldset class="paces">
        <legend>Allure</legend>
        {#each PACES as p (p.value)}
            <label class="pace">
                <input type="radio" name="pace" value={p.value} checked={Math.abs(pace - p.value) < 1e-6} onchange={() => (pace = p.value)} />
                <span>{p.label}</span>
                {#if p.hint}<small class="muted">{p.hint}</small>{/if}
            </label>
        {/each}
    </fieldset>

    <label for="{uid}-note">Note <span class="muted">(facultative)</span></label>
    <textarea id="{uid}-note" name="description" rows="3" maxlength={MAX_ROUTE_NOTE} placeholder="Brigands signalés, col fermé l'hiver…"
        >{route?.description ?? ""}</textarea
    >

    <label class="check">
        <input type="checkbox" name="visible" checked={route ? route.visible : true} />
        Visible des joueurs
    </label>
    <p class="muted hint">Un chemin qui traverse un pays fermé, ou qui mène à un lieu caché, reste caché aux joueurs.</p>

    {#if error}
        <p class="message-error" role="alert">{error}</p>
    {/if}

    <div class="actions">
        <button type="submit" class="btn btn-accent" disabled={busy}>Enregistrer</button>
        <button type="button" class="btn" onclick={onCancel} disabled={busy}>Annuler</button>
        {#if route && onDelete}
            <button type="button" class="btn btn-danger delete" onclick={onDelete} disabled={busy}>Supprimer</button>
        {/if}
    </div>
</form>

<style>
    .route-form {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
    }

    h2 {
        font-family: var(--titleFont);
        font-size: 1.6rem;
        margin-bottom: 0.4rem;
        overflow-wrap: anywhere;
    }

    label {
        font-size: 0.9rem;
    }

    .ends {
        font-size: 0.95rem;
        line-height: 1.4;
    }

    .ends strong {
        font-weight: normal;
        color: var(--secondary);
    }

    .ends strong.free {
        color: var(--muted);
        font-style: italic;
    }

    .hint {
        font-size: 0.85rem;
        line-height: 1.4;
    }

    fieldset {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        margin-top: 0.4rem;
    }

    legend {
        font-size: 0.9rem;
        margin-bottom: 0.4rem;
    }

    .kinds {
        flex-direction: row;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .kind {
        position: relative;
        display: flex;
        align-items: center;
        gap: 0.35rem;
        padding: 0.3rem 0.65rem 0.3rem 0.4rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        cursor: pointer;
    }

    .kind input {
        position: absolute;
        inset: 0;
        margin: 0;
        opacity: 0;
        pointer-events: none;
    }

    .kind.checked {
        border-color: var(--accent);
        color: var(--accent);
    }

    .kind:has(input:focus-visible) {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
    }

    .km-row {
        display: flex;
        align-items: center;
        gap: 0.5rem;
    }

    .km-row input {
        width: 8rem;
    }

    .mj-note {
        font-size: 0.8rem;
        align-self: flex-start;
        padding: 0.15rem 0.5rem;
        border-radius: var(--radius);
        background-color: var(--accent);
        color: var(--background);
    }

    /* Les conseillers : une aide pour choisir la longueur, jamais imposée. */
    .advice {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        padding: 0.6rem 0.75rem;
        border-left: 2px solid var(--secondary);
        background: rgba(210, 182, 116, 0.06);
        font-size: 0.85rem;
        line-height: 1.45;
    }

    .advice strong {
        font-weight: normal;
        color: var(--secondary);
    }

    .by-time {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.35rem;
    }

    .by-time input {
        width: 3.5rem;
        height: 30px;
        padding: 0 0.4rem;
    }

    .by-time select {
        width: auto;
        height: 30px;
        padding: 0 0.4rem;
        font-size: 0.85rem;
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
    }

    .link:hover,
    .link:focus-visible {
        color: var(--accent);
    }

    .durations {
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem 1rem;
        padding: 0;
        list-style: none;
        font-size: 0.85rem;
    }

    .durations li {
        display: flex;
        gap: 0.35rem;
    }

    .durations strong {
        font-weight: normal;
        color: var(--secondary);
    }

    .pace {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 0.2rem 0.5rem;
        cursor: pointer;
    }

    .pace small {
        font-size: 0.78rem;
    }

    textarea {
        resize: vertical;
        line-height: 1.45;
    }

    .check {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        margin-top: 0.4rem;
    }

    .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        margin-top: 0.8rem;
    }

    .delete {
        margin-left: auto;
    }
</style>
