<script lang="ts">
    import { tick } from "svelte";
    import { fade, fly, scale } from "svelte/transition";
    import { MediaQuery } from "svelte/reactivity";
    import { CHARADES, COUNTRIES, MAP_SYMBOL_SIZE, NEUTRAL_MASK, type Country } from "$lib/flux/discovery";

    // Seconde énigme de /flux : la carte du monde. Chaque terre connue en désigne une autre,
    // qu'on révèle en devinant son nom (vérifié par le serveur).
    let {
        found,
        onFound,
        mapEl = $bindable(null),
    }: {
        found: Record<string, string>;
        onFound: (id: string, description: string) => void;
        mapEl?: HTMLElement | null;
    } = $props();

    // La carte remplit l'écran. En portrait, elle garde la hauteur et défile de côté ; sur
    // téléphone, la fiche du pays monte du bas de l'écran.
    const narrow = new MediaQuery("max-width: 760px");

    let selectedId = $state<string | null>(null);
    let guess = $state("");
    let wrong = $state(false);
    let busy = $state(false);
    let justFound = $state<string | null>(null);
    let charadeShown = $state(false);
    let message = $state("");
    let scroller = $state<HTMLElement | null>(null);
    let input = $state<HTMLInputElement | null>(null);

    let selected = $derived(COUNTRIES.find((c) => c.id === selectedId) ?? null);
    const descriptionOf = (c: Country) => c.description ?? found[c.id] ?? null;

    // Quand la carte déborde (écran en portrait), on part de son milieu, recentré si l'écran tourne.
    $effect(() => {
        if (!scroller) return;
        const el = scroller;
        let lastWidth = 0;
        const center = () => {
            if (el.scrollWidth === lastWidth) return;
            lastWidth = el.scrollWidth;
            el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
            el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
        };
        center();
        const observer = new ResizeObserver(center);
        observer.observe(el);
        return () => observer.disconnect();
    });

    async function select(country: Country) {
        selectedId = selectedId === country.id ? null : country.id;
        guess = "";
        wrong = false;
        message = "";
        charadeShown = false;
        if (selectedId && !narrow.current && !descriptionOf(country)) {
            await tick();
            input?.focus();
        }
    }

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (!selected || busy || !guess.trim()) return;
        busy = true;
        message = "";
        try {
            const res = await fetch("/flux/essai", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ type: "country", id: selected.id, guess: guess.trim() }),
            });
            if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? "");
            const result: { found: boolean; description?: string } = await res.json();
            if (result.found && result.description) {
                justFound = selected.id;
                onFound(selected.id, result.description);
                guess = "";
                setTimeout(() => (justFound = null), 1600);
            } else {
                wrong = true;
                setTimeout(() => (wrong = false), 800);
            }
        } catch (e) {
            message = (e as Error).message || "La carte reste muette. Réessaie.";
        } finally {
            busy = false;
        }
    }

    // Fiche ancrée au point : elle s'ouvre du côté où il reste de la place.
    function anchor(c: Country) {
        const h = c.x > 65 ? "right" : c.x < 35 ? "left" : "center";
        const v = c.y > 55 ? "above" : "below";
        return `${h} ${v}`;
    }
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && (selectedId = null)} />

{#snippet sheet(country: Country)}
    {@const description = descriptionOf(country)}
    {#if description}
        <h3>
            {#if country.icon}
                <span class="sheet-icon" style="--icon: url('/icones/pays/{country.icon}.svg');"></span>
            {/if}
            {country.name}
        </h3>
        {#if justFound === country.id}
            <p class="revealed" in:scale={{ start: 0.8, duration: 400 }}>Terre révélée</p>
        {/if}
        <p class="description" in:fade={{ duration: 600 }}>{description}</p>
    {:else}
        <!-- Le symbole du pays, en indice : il dit déjà quelque chose de la terre. -->
        <h3>
            <span class="sheet-icon unknown" style="--icon: url('/icones/pays/{country.icon ?? 'Inconnu'}.svg');"></span>
            Terre inconnue
        </h3>
        {#if country.riddle}
            <p class="description">{country.riddle}</p>
        {/if}
        <p class="muted small">Le nom de cette fleur, ou celui de la terre, lève le voile.</p>
        <form onsubmit={submit} class:wrong>
            <input bind:this={input} bind:value={guess} maxlength="64" placeholder="Son nom…" autocomplete="off" aria-label="Nom de la terre" />
            <button class="btn" disabled={busy || !guess.trim()}>Révéler</button>
        </form>
        {#if wrong}
            <p class="message-error" transition:fade={{ duration: 200 }}>Ce nom ne lui dit rien.</p>
        {/if}
        {#if message}
            <p class="message-error" role="alert">{message}</p>
        {/if}
        <!-- La charade se joue sur le son du nom : un second indice, plus direct, à la demande. -->
        {#if CHARADES[country.id]}
            {#if charadeShown}
                <p class="charade" transition:fade={{ duration: 400 }} {@attach (el) => el.scrollIntoView({ block: "nearest", behavior: "smooth" })}>{CHARADES[country.id]}</p>
            {:else}
                <button type="button" class="follow-sound" onclick={() => (charadeShown = true)}>Suivre un son…</button>
            {/if}
        {/if}
    {/if}
{/snippet}

<div class="world">
    <div class="scroller" bind:this={scroller}>
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="map" bind:this={mapEl} onclick={(e) => e.target === e.currentTarget && (selectedId = null)}>
            <!-- Territoire neutre de Vulcain : le motif des pages personnages, découpé à sa forme. -->
            <div class="neutral" style="--mask: url('{NEUTRAL_MASK}');" aria-hidden="true"></div>
            <img src="/flux/carte.webp" alt="Carte du monde d'Arthera" draggable="false" />

            {#each COUNTRIES as country (country.id)}
                {@const known = !!descriptionOf(country)}
                <button
                    class="marker"
                    class:known
                    class:neutral-marker={!country.icon}
                    class:calling={!found[country.id]}
                    class:selected={selectedId === country.id}
                    class:burst={justFound === country.id}
                    style="left: {country.x}%; top: {country.y}%; --size: {MAP_SYMBOL_SIZE}%;"
                    aria-label={known ? country.name : "Terre inconnue"}
                    aria-expanded={selectedId === country.id}
                    onclick={() => select(country)}
                >
                    {#if country.icon}
                        {#key known}
                            <span class="marker-icon" in:scale={{ start: 0.4, duration: 700 }} style="--icon: url('/icones/pays/{country.icon}.svg');"></span>
                        {/key}
                    {/if}
                    {#if known}
                        <span class="label" in:fade={{ duration: 800 }}>{country.name}</span>
                    {/if}
                </button>
            {/each}

            {#if selected && !narrow.current}
                <div
                    class="popup {anchor(selected)}"
                    style="left: {selected.x}%; top: {selected.y}%; --y: {selected.y};"
                    transition:fade={{ duration: 180 }}
                >
                    {@render sheet(selected)}
                </div>
            {/if}
        </div>
    </div>

    {#if selected && narrow.current}
        <div class="panel-below" transition:fly={{ y: 40, duration: 220 }}>
            <button class="close" aria-label="Fermer" onclick={() => (selectedId = null)}>×</button>
            {@render sheet(selected)}
        </div>
    {/if}
</div>

<style>
    /* Toute la place du parent (l'écran) : la carte y tient en entier, centrée. */
    .world {
        position: absolute;
        inset: 0;
    }

    .scroller {
        width: 100%;
        height: 100%;
        display: flex;
        overflow: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: rgba(210, 182, 116, 0.35) transparent;
        background: radial-gradient(ellipse at center, rgba(210, 182, 116, 0.1), rgba(0, 0, 0, 0.45) 75%);
    }

    .map {
        position: relative;
        flex-shrink: 0;
        /* margin auto : centrée quand elle tient, défilable sans être rognée quand elle déborde. */
        margin: auto;
        width: min(100vw, 100svh * 16 / 9);
        aspect-ratio: 16 / 9;
        user-select: none;
    }

    /* Portrait : la carte garde de la hauteur et défile de côté (deux à trois écrans). */
    @media (max-aspect-ratio: 1 / 1) {
        .map {
            width: auto;
            height: min(100svh, 145vw);
        }
    }

    .neutral {
        position: absolute;
        inset: 0;
        background: url("/personnages/backgroundpattern.png") center / 32% repeat;
        mask: var(--mask) center / 100% 100% no-repeat;
        /* Le motif d'origine est presque noir : éclairci pour se lire sur la carte. */
        filter: brightness(2.2) sepia(0.35);
        opacity: 0.75;
        pointer-events: none;
    }

    img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        /* Traits noirs d'origine, passés en doré. */
        filter: invert(76%) sepia(57%) saturate(281%) hue-rotate(2deg) brightness(88%) contrast(87%);
        opacity: 0.85;
    }

    /* Chaque terre cliquable est cerclée de la couleur Accent, à la taille des symboles des dragons
       imprimés sur la carte. Une onde douce part des terres à deviner et des terres données
       (Augeaime, Vulcain, pour intriguer : les ouvrir n'est pas obligatoire) ; une terre trouvée
       se calme. */
    .marker {
        position: absolute;
        width: max(var(--size), 1.6rem);
        aspect-ratio: 1;
        transform: translate(-50%, -50%);
        display: grid;
        place-items: center;
        padding: 0;
        border: 1.5px solid var(--accent);
        border-radius: 50%;
        background: rgba(27, 27, 27, 0.9);
        box-shadow: 0 0 10px rgba(229, 184, 204, 0.35);
        transition:
            transform 0.25s ease,
            box-shadow 0.3s ease,
            border-color 0.3s ease;
    }

    .marker.calling::after {
        content: "";
        position: absolute;
        inset: -2px;
        border-radius: 50%;
        border: 1.5px solid var(--accent);
        animation: ping 2.8s ease-out infinite;
        pointer-events: none;
    }

    .marker:hover,
    .marker.selected {
        transform: translate(-50%, -50%) scale(1.15);
        box-shadow: 0 0 18px rgba(229, 184, 204, 0.65);
    }

    .marker-icon {
        width: 70%;
        height: 70%;
        background-color: var(--primary);
        mask: var(--icon) center / contain no-repeat;
    }

    /* Terre inconnue : son symbole en indice, couleur Accent, qui palpite. */
    .marker:not(.known) .marker-icon {
        background-color: var(--accent);
        animation: glimmer 2.8s ease-in-out infinite;
    }

    /* Territoire sans nation (Vulcain) : un point Accent, son nom dessous. */
    .marker.neutral-marker {
        width: 1.5rem;
        background: radial-gradient(circle, var(--accent) 0 22%, rgba(27, 27, 27, 0.9) 30%);
    }

    .marker.neutral-marker .label {
        font-style: italic;
        color: rgba(255, 255, 255, 0.8);
    }

    .marker.burst {
        animation: burst 1.2s ease-out;
    }

    .label {
        position: absolute;
        top: calc(100% + 0.2rem);
        left: 50%;
        transform: translateX(-50%);
        font-family: var(--titleFont);
        font-size: 0.8rem;
        color: var(--primary);
        white-space: nowrap;
        text-shadow: 0 0 6px var(--background), 0 0 6px var(--background);
        pointer-events: none;
    }

    .popup,
    .panel-below {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        padding: 1.1rem 1.25rem;
        border: 1px solid var(--secondary);
        border-radius: var(--radius);
        background: rgba(15, 15, 15, 0.96);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);
    }

    /* Téléphone : la fiche monte du bas de l'écran, par-dessus la carte et ses boutons. */
    .panel-below {
        position: fixed;
        left: 0.75rem;
        right: 0.75rem;
        bottom: max(0.75rem, env(safe-area-inset-bottom));
        z-index: 10;
        max-height: 60svh;
        overflow-y: auto;
        padding-right: 2.75rem;
    }

    .close {
        position: absolute;
        top: 0.5rem;
        right: 0.5rem;
        width: 2rem;
        height: 2rem;
        padding: 0;
        font-size: 1.4rem;
        line-height: 1;
        color: var(--muted);
        background: none;
        border: none;
    }

    .popup {
        position: absolute;
        z-index: 5;
        width: 20rem;
        --dx: -50%;
        --dy: 1.6rem;
        transform: translate(var(--dx), var(--dy));
        /* Jamais plus haute que la place qui reste sous le point (au-dessus pour .above). */
        box-sizing: border-box;
        max-height: calc((100 - var(--y)) * 1% - 2.4rem);
        overflow-y: auto;
        scrollbar-width: thin;
    }

    .popup.left {
        --dx: -1.2rem;
    }

    .popup.right {
        --dx: calc(-100% + 1.2rem);
    }

    .popup.above {
        --dy: calc(-100% - 1.6rem);
        max-height: calc(var(--y) * 1% - 2.4rem);
    }

    h3 {
        display: flex;
        align-items: center;
        gap: 0.6rem;
        font-size: 1.4rem;
        color: var(--primary);
    }

    .sheet-icon {
        width: 1.6rem;
        height: 1.6rem;
        flex-shrink: 0;
        background-color: var(--primary);
        mask: var(--icon) center / contain no-repeat;
    }

    .sheet-icon.unknown {
        background-color: var(--accent);
    }

    .revealed {
        font-family: var(--titleFont);
        letter-spacing: 0.2em;
        text-transform: uppercase;
        color: var(--secondary);
        text-shadow: 0 0 10px rgba(210, 182, 116, 0.6);
    }

    .small {
        font-size: 0.8rem;
    }

    .description {
        font-family: var(--titleFont);
        font-size: 1.05rem;
        line-height: 1.45;
        color: rgba(255, 255, 255, 0.85);
    }

    .charade {
        padding-left: 0.75rem;
        border-left: 2px solid var(--accent);
        font-family: var(--titleFont);
        font-style: italic;
        line-height: 1.45;
        color: rgba(255, 255, 255, 0.75);
    }

    .follow-sound {
        align-self: flex-start;
        padding: 0;
        font-family: var(--titleFont);
        font-size: 0.95rem;
        font-style: italic;
        color: var(--accent);
        background: none;
        border: none;
        border-bottom: 1px dashed currentColor;
        cursor: pointer;
    }

    .follow-sound:hover {
        text-shadow: 0 0 8px rgba(229, 184, 204, 0.6);
    }

    form {
        display: flex;
        gap: 0.5rem;
    }

    form input {
        height: 40px;
        font-size: 18px;
    }

    form.wrong input {
        border-color: var(--danger);
        animation: shake 0.4s ease-in-out;
    }

    @keyframes ping {
        0% {
            transform: scale(1);
            opacity: 0.5;
        }
        70%,
        100% {
            transform: scale(1.8);
            opacity: 0;
        }
    }

    @keyframes glimmer {
        50% {
            opacity: 0.65;
        }
    }

    @keyframes burst {
        0% {
            box-shadow: 0 0 0 0 rgba(207, 223, 196, 0.8);
        }
        100% {
            box-shadow: 0 0 0 2.5rem rgba(207, 223, 196, 0);
        }
    }

    @keyframes shake {
        25%,
        75% {
            transform: translateX(-4px);
        }
        50% {
            transform: translateX(4px);
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .marker.calling::after,
        .marker:not(.known) .marker-icon,
        .marker.burst,
        form.wrong input {
            animation: none;
        }
    }
</style>
