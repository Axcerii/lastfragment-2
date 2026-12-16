<script lang="ts">
    // Fiche MJ d'un chemin, en création ou en modification. Le tracé se règle sur la carte (le
    // brouillon `draft`) ; le genre, le nom, l'allure et la note ici.
    import { untrack } from "svelte";
    import { isPointKind } from "$lib/carte/kinds";
    import { ATTACH, MAX_ROUTE_NOTE, PACES, ROUTE_KINDS, ROUTE_LABELS, type MapRouteView } from "$lib/carte/trajets";
    import type { MapPlaceView, PlaceDraft } from "$lib/carte/types";
    import type { Point } from "$lib/carte/zones";
    import RouteIcon from "./RouteIcon.svelte";

    let {
        route = null,
        draft,
        places,
        routes,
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
        busy?: boolean;
        error?: string;
        onSubmit: (form: FormData) => void;
        onCancel: () => void;
        onDelete?: () => void;
    } = $props();

    const uid = $props.id();
    // La fiche est recréée pour chaque chemin : sa valeur de départ suffit.
    let kind = $state(untrack(() => route?.kind ?? "route"));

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

    <fieldset class="paces">
        <legend>Allure</legend>
        {#each PACES as p (p.value)}
            <label class="pace">
                <input type="radio" name="pace" value={p.value} checked={Math.abs((route?.pace ?? 1) - p.value) < 1e-6} />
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
