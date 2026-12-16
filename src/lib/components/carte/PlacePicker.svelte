<script lang="ts">
    // Choix d'un lieu par son nom (départ ou arrivée d'un trajet). On peut aussi le toucher sur la carte.
    import { KIND_LABELS } from "$lib/carte/kinds";
    import type { MapPlaceView } from "$lib/carte/types";
    import PlaceIcon from "./PlaceIcon.svelte";

    let {
        label,
        places,
        value,
        active = false,
        onPick,
    }: {
        label: string;
        places: MapPlaceView[];
        value: number | null;
        /** Le prochain lieu touché sur la carte ira ici. */
        active?: boolean;
        onPick: (id: number | null) => void;
    } = $props();

    const uid = $props.id();
    let query = $state("");
    let open = $state(false);
    let current = $derived(places.find((p) => p.id === value) ?? null);

    const fold = (s: string) =>
        s
            .normalize("NFD")
            .replace(/\p{Diacritic}/gu, "")
            .toLowerCase();

    let matches = $derived.by(() => {
        const q = fold(query.trim());
        return (q ? places.filter((p) => fold(p.name).includes(q)) : places).slice(0, 8);
    });

    function pick(id: number) {
        onPick(id);
        query = "";
        open = false;
    }
</script>

<div class="picker" class:active>
    <label for={uid}>{label}</label>
    <div class="field">
        {#if current}
            <span class="icon"><PlaceIcon place={current} size={20} /></span>
        {/if}
        <input
            id={uid}
            type="text"
            class:has-icon={!!current}
            value={open ? query : (current?.name ?? "")}
            placeholder={current ? current.name : "Choisir un lieu…"}
            autocomplete="off"
            role="combobox"
            aria-expanded={open && matches.length > 0}
            aria-controls="{uid}-list"
            oninput={(e) => (query = e.currentTarget.value)}
            onfocus={() => {
                open = true;
                query = "";
            }}
            onblur={() => setTimeout(() => (open = false), 150)}
            onkeydown={(e) => {
                if (e.key === "Enter" && matches[0]) {
                    e.preventDefault();
                    pick(matches[0].id);
                    e.currentTarget.blur();
                }
            }}
        />
        {#if current && !open}
            <button type="button" class="clear" onclick={() => onPick(null)} aria-label="Effacer : {label}">✕</button>
        {/if}
        {#if open && matches.length > 0}
            <ul class="options" id="{uid}-list" role="listbox">
                {#each matches as p (p.id)}
                    <li role="option" aria-selected={p.id === value}>
                        <button type="button" onmousedown={(e) => e.preventDefault()} onclick={() => pick(p.id)}>
                            <PlaceIcon place={p} size={20} />
                            <span>{p.name}</span>
                            <small>{KIND_LABELS[p.kind]}</small>
                        </button>
                    </li>
                {/each}
            </ul>
        {/if}
    </div>
</div>

<style>
    .picker {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        --marker-fill: #1b1b1b;
        --marker-ink: var(--secondary);
    }

    label {
        font-size: 0.8rem;
        color: var(--muted);
        text-transform: uppercase;
        letter-spacing: 0.08em;
    }

    .active label {
        color: var(--accent);
    }

    .field {
        position: relative;
    }

    .icon {
        position: absolute;
        left: 0.6rem;
        top: 50%;
        transform: translateY(-50%);
        display: flex;
        pointer-events: none;
    }

    input {
        width: 100%;
        height: 40px;
        padding: 0 2.2rem 0 0.8rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: #1b1b1b;
        color: var(--foreground);
        font-size: 1rem;
    }

    input.has-icon {
        padding-left: 2.2rem;
    }

    input::placeholder {
        color: var(--muted);
    }

    .active input {
        border-color: var(--accent);
    }

    input:focus {
        outline: none;
        border-color: var(--accent);
    }

    .clear {
        position: absolute;
        right: 0.3rem;
        top: 50%;
        transform: translateY(-50%);
        width: 1.8rem;
        height: 1.8rem;
        border: 0;
        border-radius: 50%;
        background: none;
        color: var(--muted);
        cursor: pointer;
    }

    .clear:hover,
    .clear:focus-visible {
        color: var(--accent);
    }

    .options {
        position: absolute;
        z-index: 2;
        top: calc(100% + 0.25rem);
        left: 0;
        right: 0;
        max-height: 16rem;
        overflow-y: auto;
        padding: 0.3rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: #1b1b1b;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
    }

    .options button {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.4rem 0.5rem;
        border: 0;
        border-radius: var(--radius);
        background: none;
        color: var(--foreground);
        font: inherit;
        text-align: left;
        cursor: pointer;
    }

    .options button:hover,
    .options button:focus-visible {
        background: rgba(229, 184, 204, 0.12);
    }

    .options span {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .options small {
        font-size: 0.75rem;
        color: var(--muted);
    }
</style>
