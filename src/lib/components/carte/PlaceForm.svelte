<script lang="ts">
    // Fiche MJ d'un lieu de la carte, en création ou en modification. La position d'un jeton et les
    // sommets d'un territoire se règlent sur la carte (le brouillon `draft`) ; le reste ici.
    import { untrack } from "svelte";
    import RelationsEditor from "$lib/components/admin/RelationsEditor.svelte";
    import SignatureInput from "$lib/components/admin/SignatureInput.svelte";
    import type { Option } from "$lib/admin/fields";
    import { vignette } from "$lib/images";
    import {
        DEFAULT_INK,
        KIND_LABELS,
        MAX_PLACE_NAME,
        POINT_KINDS,
        SYMBOL_COLORS,
        ZONE_SWATCHES,
        isPointKind,
        markerStyle,
        symbolColorName,
    } from "$lib/carte/kinds";
    import type { MapPlaceView, PlaceDraft } from "$lib/carte/types";
    import { ZONE_COLORS } from "$lib/carte/zones";
    import CountryEmblem from "./CountryEmblem.svelte";
    import MarkerIcon from "./MarkerIcon.svelte";

    let {
        place = null,
        draft,
        characters,
        busy = false,
        error = "",
        onSubmit,
        onCancel,
        onDelete,
        onKind,
        onInk,
    }: {
        /** Lieu modifié ; `null` pour une création. */
        place?: MapPlaceView | null;
        draft: PlaceDraft;
        characters: Option[];
        busy?: boolean;
        error?: string;
        onSubmit: (form: FormData) => void;
        onCancel: () => void;
        onDelete?: () => void;
        /** La sorte d'un jeton change (son icône suit sur la carte). */
        onKind?: (kind: PlaceDraft["kind"]) => void;
        /** La couleur du symbole change (la carte la montre tout de suite). */
        onInk?: (ink: string | null) => void;
    } = $props();

    const uid = $props.id();
    let kind = $derived(draft.kind);
    let isZone = $derived(kind === "pays" || kind === "territoire");
    let defaultColor = $derived(kind === "pays" && place?.zone ? (ZONE_COLORS[place.zone] ?? "") : "");
    let dropImage = $state(false);
    // La fiche est recréée pour chaque lieu : sa couleur de départ suffit.
    let ink = $state<string>(untrack(() => place?.ink ?? ""));
    let inkName = $derived(symbolColorName(ink || null));

    function chooseInk(value: string) {
        ink = value;
        onInk?.(value || null);
    }

    function submit(event: SubmitEvent) {
        event.preventDefault();
        const form = new FormData(event.currentTarget as HTMLFormElement);
        form.set("kind", draft.kind);
        form.set("x", String(draft.x));
        form.set("y", String(draft.y));
        if (draft.kind === "territoire") form.set("shape", JSON.stringify(draft.points));
        onSubmit(form);
    }
</script>

<form class="place-form" onsubmit={submit}>
    <h2>{place ? `Modifier : ${place.name}` : `Nouveau lieu`}</h2>
    {#if place}
        <input type="hidden" name="id" value={place.id} />
    {/if}

    {#if isPointKind(kind)}
        <fieldset class="kinds">
            <legend>Type</legend>
            {#each POINT_KINDS as k (k)}
                <label class="kind" class:checked={kind === k}>
                    <input type="radio" name="kind-choice" value={k} checked={kind === k} onchange={() => onKind?.(k)} />
                    <MarkerIcon kind={k} size={22} />
                    <span>{KIND_LABELS[k]}</span>
                </label>
            {/each}
        </fieldset>
        <p class="muted hint">Glisse le jeton sur la carte pour le déplacer.</p>
    {:else if kind === "territoire"}
        <p class="muted hint">
            {draft.points.length} points. Glisse un point pour le déplacer, un petit rond pour en ajouter un, double-clic sur
            un point pour le retirer. Le bord peut déborder en mer : la côte le rogne.
        </p>
    {/if}

    <label for="{uid}-name">Nom</label>
    <input id="{uid}-name" name="name" type="text" required maxlength={MAX_PLACE_NAME} value={place?.name ?? ""} autocomplete="off" />

    <label for="{uid}-signature">Nom en Artrish</label>
    <SignatureInput id="{uid}-signature" name="signature" value={place?.signature ?? ""} fallback="name" />

    <label for="{uid}-description">Texte</label>
    <textarea id="{uid}-description" name="description" rows="7">{place?.description ?? ""}</textarea>

    <label for="{uid}-image">Illustration <span class="muted">(facultative)</span></label>
    {#if place?.image}
        <div class="current-image" class:dropped={dropImage}>
            <img src={vignette(place.image, 160)} alt="Illustration actuelle" />
            <label class="check">
                <input type="checkbox" name="image_remove" bind:checked={dropImage} />
                Retirer l'illustration
            </label>
        </div>
    {/if}
    <input id="{uid}-image" name="image" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
    <p class="muted hint">Montrée en petit sous le texte ; un appui l'agrandit. {place?.image ? "Une nouvelle image remplace l'actuelle." : ""}</p>

    {#if isZone}
        <fieldset class="colors">
            <legend>Teinte</legend>
            <label class="swatch none" title="Par défaut">
                <input type="radio" name="color" value="" checked={!place?.color} />
                <span style="--swatch: {defaultColor || 'transparent'}">Par défaut</span>
            </label>
            {#each ZONE_SWATCHES as color (color)}
                <label class="swatch" title={color}>
                    <input type="radio" name="color" value={color} checked={place?.color === color} />
                    <span style="--swatch: {color}"></span>
                </label>
            {/each}
        </fieldset>
    {/if}

    <fieldset class="colors inks">
        <legend>
            Couleur du symbole
            <span class="muted">· {inkName ?? (kind === "pays" ? "par défaut" : "Pura (par défaut)")}</span>
        </legend>
        <label class="swatch none" title="Par défaut">
            <input type="radio" name="ink" value="" checked={!ink} onchange={() => chooseInk("")} />
            <span style="--swatch: {kind === 'pays' ? place?.color || defaultColor || DEFAULT_INK : DEFAULT_INK}">Par défaut</span>
        </label>
        {#each SYMBOL_COLORS as c (c.hex)}
            <label class="swatch" title={c.name}>
                <input type="radio" name="ink" value={c.hex} checked={ink === c.hex} onchange={() => chooseInk(c.hex)} aria-label={c.name} />
                <span style="--swatch: {c.hex}"></span>
            </label>
        {/each}
        <span class="ink-preview" aria-hidden="true">
            {#if kind === "pays"}
                <CountryEmblem zone={place?.zone ?? null} color={ink || place?.color || defaultColor || DEFAULT_INK} size={26} />
            {:else if isPointKind(kind)}
                <span style={markerStyle(kind, ink || null)}><MarkerIcon {kind} size={28} /></span>
            {/if}
        </span>
    </fieldset>
    <p class="muted hint">
        {#if isPointKind(kind)}
            Couleur du jeton sur la carte et dans les listes.
        {:else if kind === "pays"}
            Couleur de l'emblème du pays et de son nom en Artrish sur la carte.
        {:else}
            Couleur du nom en Artrish du territoire sur la carte.
        {/if}
    </p>

    <label class="check">
        <input type="checkbox" name="visible" checked={place ? place.visible : true} />
        {#if kind === "pays"}
            Ouvert aux joueurs (fermé, il reste voilé avec tous ses lieux)
        {:else}
            Visible des joueurs
        {/if}
    </label>

    <fieldset>
        <legend>Personnages liés</legend>
        <RelationsEditor
            name="links"
            options={characters}
            value={(place?.links ?? []).map((l) => ({ other: l.id, info: l.info, back: "" }))}
            back={false}
            infoLabel="Rôle"
            placeholder="Maire, Protecteur, Criminelle, Habitant…"
            addLabel="+ Lier un personnage"
            emptyLabel="Aucun personnage lié."
        />
    </fieldset>

    {#if error}
        <p class="message-error" role="alert">{error}</p>
    {/if}

    <div class="actions">
        <button type="submit" class="btn btn-accent" disabled={busy}>Enregistrer</button>
        <button type="button" class="btn" onclick={onCancel} disabled={busy}>Annuler</button>
        {#if place && place.kind !== "pays" && onDelete}
            <button type="button" class="btn btn-danger delete" onclick={onDelete} disabled={busy}>Supprimer</button>
        {/if}
    </div>
</form>

<style>
    .place-form {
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

    fieldset {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        margin-top: 0.4rem;
    }

    legend {
        font-size: 0.9rem;
        margin-bottom: 0.4rem;
    }

    .hint {
        font-size: 0.85rem;
        line-height: 1.4;
    }

    .kinds {
        flex-direction: row;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    /* Les boutons radio cachés restent dans leur pastille : pris par le focus, ils ne font défiler
       que la fiche, jamais la carte derrière. */
    .kind,
    .swatch {
        position: relative;
    }

    .kind {
        display: flex;
        align-items: center;
        gap: 0.35rem;
        padding: 0.3rem 0.6rem 0.3rem 0.35rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        cursor: pointer;
        --marker-fill: #1b1b1b;
        --marker-ink: var(--secondary);
    }

    .kind input,
    .swatch input {
        position: absolute;
        inset: 0;
        margin: 0;
        opacity: 0;
        pointer-events: none;
    }

    .kind.checked {
        border-color: var(--accent);
        color: var(--accent);
        --marker-ink: var(--accent);
    }

    .kind:has(input:focus-visible) {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
    }

    textarea {
        resize: vertical;
        line-height: 1.45;
    }

    .colors {
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.35rem;
    }

    .swatch span {
        display: block;
        width: 1.7rem;
        height: 1.7rem;
        border-radius: 50%;
        border: 2px solid transparent;
        background: var(--swatch);
        box-shadow: 0 0 0 1px var(--border);
        cursor: pointer;
    }

    .swatch.none span {
        width: auto;
        height: 1.7rem;
        padding: 0 0.6rem;
        display: flex;
        align-items: center;
        border-radius: 999px;
        font-size: 0.8rem;
        background: linear-gradient(90deg, var(--swatch) 0 0.6rem, transparent 0.6rem);
        padding-left: 1rem;
    }

    .swatch input:checked + span {
        border-color: var(--accent);
        box-shadow: 0 0 0 2px #1b1b1b, 0 0 0 3px var(--accent);
    }

    .swatch input:focus-visible + span {
        outline: 2px solid var(--accent);
        outline-offset: 3px;
    }

    .ink-preview {
        display: inline-flex;
        margin-left: 0.4rem;
    }

    .current-image {
        display: flex;
        align-items: center;
        gap: 0.8rem;
    }

    .current-image img {
        width: 6rem;
        height: 4.2rem;
        object-fit: cover;
        border: 1px solid var(--border);
        border-radius: var(--radius);
    }

    .current-image.dropped img {
        opacity: 0.35;
    }

    .current-image .check {
        margin-top: 0;
    }

    .check {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        margin-top: 0.4rem;
        line-height: 1.3;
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
