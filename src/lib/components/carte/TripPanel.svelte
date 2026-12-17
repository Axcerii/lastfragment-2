<script lang="ts">
    // Panneau Trajet : d'un lieu à un autre, la durée du voyage pour chaque mode de transport par la
    // terre (l'eau se fait en bateau), l'itinéraire étape par étape et la distance à vol d'oiseau.
    // Le MJ y règle aussi l'échelle de la carte et les modes de transport.
    import { untrack } from "svelte";
    import { MAP_WIDTH } from "$lib/carte/zones";
    import {
        crowKm,
        formatDays,
        formatKm,
        MAX_MODE_NAME,
        MAX_MODES,
        MAX_SPEED,
        MAX_WIDTH_KM,
        MIN_WIDTH_KM,
        paceLabel,
        ROUTE_LABELS,
        type Medium,
        type Trip,
        type TravelMode,
        type TravelSettings,
    } from "$lib/carte/trajets";
    import type { MapPlaceView, TripState } from "$lib/carte/types";
    import PlacePicker from "./PlacePicker.svelte";
    import RouteIcon from "./RouteIcon.svelte";

    type Result = { mode: TravelMode | null; trip: Trip | null };

    let {
        places,
        trip,
        results,
        chosen,
        settings,
        isAdmin = false,
        busy = false,
        error = "",
        onChange,
        onSaveSettings,
    }: {
        /** Lieux où l'on peut partir ou arriver (jetons visibles de ce visiteur). */
        places: MapPlaceView[];
        trip: TripState;
        /** Un trajet par mode de transport par la terre. */
        results: Result[];
        chosen: Result | null;
        settings: TravelSettings;
        isAdmin?: boolean;
        busy?: boolean;
        error?: string;
        onChange: (trip: TripState) => void;
        onSaveSettings?: (form: FormData) => Promise<boolean>;
    } = $props();

    const uid = $props.id();

    let from = $derived(places.find((p) => p.id === trip.from) ?? null);
    let to = $derived(places.find((p) => p.id === trip.to) ?? null);
    let waterModes = $derived(settings.modes.filter((m) => m.on === "eau"));
    let airModes = $derived(settings.modes.filter((m) => m.on === "air"));
    let water = $derived(waterModes.find((m) => m.id === trip.water) ?? waterModes[0] ?? null);
    let crow = $derived(from && to && from.id !== to.id ? crowKm([from.x, from.y], [to.x, to.y], settings) : null);
    let found = $derived(results.some((r) => r.trip));
    /** Tout se fait sur l'eau : le mode de la terre n'y change rien, une seule ligne suffit. */
    let waterOnly = $derived(found && results.every((r) => !r.trip || r.trip.split.terre.km === 0));
    let rows = $derived(waterOnly ? results.filter((r) => r.trip).slice(0, 1) : results);
    let mixed = $derived(!!chosen?.trip && chosen.trip.split.eau.km > 0 && chosen.trip.split.terre.km > 0);

    function rowLabel(r: Result) {
        if (waterOnly) return water?.name ?? "Sur l'eau";
        return r.mode?.name ?? "Sur l'eau";
    }

    // ---------- Réglages (MJ) ----------

    // Copie modifiable des réglages ; la page les recharge après l'enregistrement.
    let settingsOpen = $state(false);
    let nextKey = 0;
    let widthKm = $state(untrack(() => settings.widthKm));
    let modes = $state(untrack(() => settings.modes.map((m) => ({ key: nextKey++, ...m }))));

    function addMode() {
        modes.push({ key: nextKey++, id: "", name: "", speed: 30, on: "terre" as Medium });
    }

    async function submitSettings(event: SubmitEvent) {
        event.preventDefault();
        if (!onSaveSettings) return;
        const ok = await onSaveSettings(new FormData(event.currentTarget as HTMLFormElement));
        if (ok) settingsOpen = false;
    }
</script>

<section class="trip" aria-labelledby="{uid}-title">
    <h2 id="{uid}-title">Trajet</h2>

    <div class="ends">
        <div class="end from">
            <PlacePicker label="Départ" {places} value={trip.from} active={trip.from === null} onPick={(id) => onChange({ ...trip, from: id })} />
        </div>
        <button
            type="button"
            class="swap"
            onclick={() => onChange({ ...trip, from: trip.to, to: trip.from })}
            aria-label="Inverser le départ et l'arrivée"
            title="Inverser"
            disabled={trip.from === null && trip.to === null}>⇅</button
        >
        <div class="end to">
            <PlacePicker
                label="Arrivée"
                {places}
                value={trip.to}
                active={trip.from !== null && trip.to === null}
                onPick={(id) => onChange({ ...trip, to: id })}
            />
        </div>
    </div>

    {#if !from || !to}
        <p class="muted hint">Touche un lieu sur la carte pour choisir {trip.from === null ? "le départ" : "l'arrivée"}.</p>
    {:else if from.id === to.id}
        <p class="muted hint">Le départ et l'arrivée sont le même lieu.</p>
    {:else}
        {#if !found}
            <p class="none">Aucun chemin connu ne relie {from.name} à {to.name}.</p>
        {:else}
            <div class="modes" role="radiogroup" aria-label="Mode de transport">
                {#each rows as r (r.mode?.id ?? "eau")}
                    <button
                        type="button"
                        role="radio"
                        class="mode"
                        class:on={chosen === r}
                        aria-checked={chosen === r}
                        disabled={!r.trip}
                        onclick={() => r.mode && onChange({ ...trip, mode: r.mode.id })}
                    >
                        <span>{rowLabel(r)}</span>
                        <strong>{r.trip ? formatDays(r.trip.days) : "pas de chemin"}</strong>
                    </button>
                {/each}
            </div>

            {#if waterModes.length > 1 && chosen?.trip && chosen.trip.split.eau.km > 0}
                <label class="water">
                    <span>Sur l'eau</span>
                    <select value={water?.id} onchange={(e) => onChange({ ...trip, water: e.currentTarget.value })}>
                        {#each waterModes as m (m.id)}
                            <option value={m.id}>{m.name}</option>
                        {/each}
                    </select>
                </label>
            {/if}

            <!-- Les kilomètres restent au MJ : l'échelle de la carte ne fait pas encore foi pour les joueurs. -->
            {#if chosen?.trip}
                {#if isAdmin}
                    <p class="total">
                        {formatKm(chosen.trip.km)}
                        {#if mixed}
                            <span class="muted">· dont {formatKm(chosen.trip.split.eau.km)} sur l'eau ({formatDays(chosen.trip.split.eau.days)})</span>
                        {/if}
                    </p>
                {:else if mixed}
                    <p class="total"><span class="muted">Dont {formatDays(chosen.trip.split.eau.days)} sur l'eau</span></p>
                {/if}
                <ol class="legs" aria-label="Étapes">
                    {#each chosen.trip.legs as leg, i (i)}
                        <li>
                            <RouteIcon kind={leg.route.kind} size={20} />
                            <span class="leg">
                                <span class="leg-name">{leg.route.name || ROUTE_LABELS[leg.route.kind]}</span>
                                <small class="muted">
                                    {leg.route.name ? ROUTE_LABELS[leg.route.kind] : ""}{leg.route.name && leg.route.pace !== 1 ? " · " : ""}{leg.route.pace !== 1
                                        ? `allure ${paceLabel(leg.route.pace).toLowerCase()}`
                                        : ""}
                                </small>
                            </span>
                            <span class="leg-time">{leg.estimated ? "≈ " : ""}{isAdmin ? `${formatKm(leg.km)} · ` : ""}{formatDays(leg.days)}</span>
                        </li>
                    {/each}
                </ol>
            {/if}
        {/if}

        <!-- Les longueurs des chemins sont choisies par le MJ ; le vol d'oiseau, lui, vient de l'échelle
             de la carte : il ne sert que s'il n'y a pas de chemin, ou pour ceux qui volent. -->
        {#if crow !== null && isAdmin && (!found || airModes.length > 0)}
            <p class="crow">
                À vol d'oiseau, d'après l'échelle de la carte : <strong>≈ {formatKm(crow)}</strong>
                {#each airModes as m (m.id)}
                    <span class="air">· {m.name} : {formatDays(crow / m.speed)}</span>
                {/each}
            </p>
        {:else if crow !== null && airModes.length > 0}
            <p class="crow">
                À vol d'oiseau
                {#each airModes as m, i (m.id)}
                    <span class="air">{i ? "·" : ":"} {m.name} : ≈ {formatDays(crow / m.speed)}</span>
                {/each}
            </p>
        {/if}
        {#if chosen?.trip?.estimated}
            <p class="muted note">
                {#if isAdmin}
                    ≈ : longueur de chemin pas encore fixée par le MJ, estimée d'après l'échelle de la carte.
                {:else}
                    ≈ : durée approximative, ce chemin n'a pas encore été mesuré par le MJ.
                {/if}
            </p>
        {/if}
        <p class="muted note">Durées en journées de voyage ordinaires.</p>
    {/if}

    {#if isAdmin && onSaveSettings}
        <details class="settings" bind:open={settingsOpen}>
            <summary>Réglages des trajets</summary>
            <form onsubmit={submitSettings}>
                <label for="{uid}-width">Largeur d'Arthera, d'ouest en est (km)</label>
                <input id="{uid}-width" name="widthKm" type="number" step="any" min={MIN_WIDTH_KM} max={MAX_WIDTH_KM} bind:value={widthKm} required />
                <p class="muted hint">
                    Soit {formatKm(((Number(widthKm) || 0) / MAP_WIDTH) * 100)} pour 100 px du dessin. Mesure une distance connue
                    sur la carte (deux villes) pour la régler.
                </p>

                <fieldset>
                    <legend>Modes de transport</legend>
                    <p class="muted hint">Vitesse en km par journée de voyage. La terre suit les routes et les chemins, l'eau les voies maritimes et fluviales, les airs vont tout droit.</p>
                    {#each modes as m, i (m.key)}
                        <div class="mode-row">
                            <input type="hidden" name="mode_id" value={m.id} />
                            <input name="mode_name" type="text" bind:value={m.name} maxlength={MAX_MODE_NAME} required aria-label="Nom du mode n°{i + 1}" placeholder="À dos de griffon" />
                            <input
                                name="mode_speed"
                                type="number"
                                step="any"
                                min="0.1"
                                max={MAX_SPEED}
                                bind:value={m.speed}
                                required
                                aria-label="Vitesse du mode n°{i + 1}, en km par jour"
                            />
                            <select name="mode_on" bind:value={m.on} aria-label="Le mode n°{i + 1} voyage">
                                <option value="terre">Terre</option>
                                <option value="eau">Eau</option>
                                <option value="air">Airs</option>
                            </select>
                            <button
                                type="button"
                                class="remove"
                                onclick={() => modes.splice(i, 1)}
                                disabled={modes.length < 2}
                                aria-label="Retirer le mode n°{i + 1}">✕</button
                            >
                        </div>
                    {/each}
                    <button type="button" class="btn btn-small add" onclick={addMode} disabled={modes.length >= MAX_MODES}>+ Ajouter un mode</button>
                </fieldset>

                {#if error}
                    <p class="message-error" role="alert">{error}</p>
                {/if}
                <button type="submit" class="btn btn-accent" disabled={busy}>Enregistrer les réglages</button>
            </form>
        </details>
    {/if}
</section>

<style>
    .trip {
        display: flex;
        flex-direction: column;
        gap: 0.9rem;
    }

    h2 {
        font-family: var(--titleFont);
        font-size: 2rem;
        line-height: 1.05;
    }

    /* Départ et arrivée l'un sous l'autre, l'échange à leur droite : les durées restent en vue sur téléphone. */
    .ends {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 0.45rem 0.5rem;
    }

    .end.from {
        grid-column: 1;
        grid-row: 1;
    }

    .end.to {
        grid-column: 1;
        grid-row: 2;
    }

    .swap {
        grid-column: 2;
        grid-row: 1 / 3;
        align-self: center;
        margin-top: 1.2rem;
        width: 2.2rem;
        height: 2.2rem;
        border: 1px solid var(--border);
        border-radius: 50%;
        background: #1b1b1b;
        color: var(--foreground);
        font-size: 1.1rem;
        cursor: pointer;
    }

    .swap:hover:not(:disabled),
    .swap:focus-visible {
        border-color: var(--accent);
        color: var(--accent);
    }

    .swap:disabled {
        opacity: 0.4;
        cursor: default;
    }

    .hint,
    .note {
        font-size: 0.85rem;
        line-height: 1.4;
    }

    .none {
        font-style: italic;
        line-height: 1.45;
    }

    .modes {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
    }

    .mode {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 1rem;
        padding: 0.55rem 0.8rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: rgba(27, 27, 27, 0.6);
        color: var(--foreground);
        font: inherit;
        text-align: left;
        cursor: pointer;
        transition: var(--transition);
    }

    .mode strong {
        font-family: var(--titleFont);
        font-size: 1.15rem;
        font-weight: normal;
        white-space: nowrap;
    }

    .mode:hover:not(:disabled),
    .mode:focus-visible {
        border-color: var(--accent);
    }

    .mode.on {
        border-color: var(--accent);
        background: rgba(229, 184, 204, 0.12);
    }

    .mode.on strong {
        color: var(--accent);
    }

    .mode:disabled {
        opacity: 0.5;
        cursor: default;
    }

    .water {
        display: flex;
        align-items: center;
        gap: 0.6rem;
        font-size: 0.9rem;
    }

    .water select {
        width: auto;
        flex: 1;
    }

    .total {
        font-size: 0.95rem;
    }

    .legs {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        padding: 0;
        list-style: none;
    }

    .legs li {
        display: flex;
        align-items: center;
        gap: 0.55rem;
        padding: 0.35rem 0;
        border-bottom: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
        font-size: 0.92rem;
    }

    .leg {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
    }

    .leg-name {
        overflow-wrap: anywhere;
    }

    .leg small {
        font-size: 0.75rem;
    }

    .leg small:empty {
        display: none;
    }

    .leg-time {
        white-space: nowrap;
        font-size: 0.85rem;
        color: var(--secondary);
    }

    .crow {
        font-size: 0.92rem;
        line-height: 1.5;
    }

    .crow strong {
        font-weight: normal;
        color: var(--secondary);
    }

    .settings {
        margin-top: 0.5rem;
        padding-top: 0.9rem;
        border-top: 1px solid var(--border);
    }

    summary {
        cursor: pointer;
        font-size: 0.95rem;
        color: var(--secondary);
    }

    .settings form {
        display: flex;
        flex-direction: column;
        gap: 0.55rem;
        margin-top: 0.8rem;
    }

    .settings label {
        font-size: 0.9rem;
    }

    fieldset {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        margin-top: 0.3rem;
    }

    legend {
        font-size: 0.9rem;
        margin-bottom: 0.3rem;
    }

    .mode-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 5rem 5.2rem auto;
        gap: 0.35rem;
        align-items: center;
    }

    .mode-row input,
    .mode-row select {
        min-width: 0;
    }

    .remove {
        width: 2rem;
        height: 2rem;
        border: 0;
        border-radius: 50%;
        background: none;
        color: var(--muted);
        cursor: pointer;
    }

    .remove:hover:not(:disabled),
    .remove:focus-visible {
        color: var(--danger);
    }

    .remove:disabled {
        opacity: 0.35;
        cursor: default;
    }

    .add {
        align-self: flex-start;
    }

    @media (max-width: 760px) {
        h2 {
            font-size: 1.5rem;
        }

        .trip {
            gap: 0.75rem;
        }

        .mode-row {
            grid-template-columns: minmax(0, 1fr) 4.2rem auto;
        }

        .mode-row select {
            grid-column: 1 / 3;
        }
    }
</style>
