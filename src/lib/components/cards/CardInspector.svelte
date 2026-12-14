<script lang="ts">
    // Vue détaillée d'une carte, en plein écran : on la manipule au doigt (ou en inclinant le
    // téléphone), un toucher ou un glissé sur le côté la retourne, et on passe d'un exemplaire à
    // l'autre quand on en a plusieurs. Pas de bouton pour ce que les gestes font déjà.
    import type { Snippet } from "svelte";
    import { onMount } from "svelte";
    import { requestGyro } from "$lib/cards/gyro.svelte";
    import { lockScroll } from "$lib/scrollLock";
    import { formatSerial, formatWear, rarityLabel, wearTier, type CopyView, type TemplateView } from "$lib/cards/types";
    import CollectibleCard from "./CollectibleCard.svelte";
    import ArtistLink from "$lib/components/personnages/ArtistLink.svelte";

    let {
        template,
        copies,
        selected = $bindable(0),
        onclose,
        actions,
    }: {
        template: TemplateView;
        copies: CopyView[];
        selected?: number;
        onclose: () => void;
        actions?: Snippet<[CopyView]>;
    } = $props();

    let copy = $derived(copies[selected] ?? copies[0] ?? null);

    // Au-delà, les boutons d'exemplaires prendraient trop de lignes (trois environ) : une liste
    // déroulante les remplace. Un téléphone en met moins par ligne.
    let narrow = $state(false);
    let maxChips = $derived(narrow ? 12 : 24);

    // La page derrière ne défile pas tant que la fenêtre est ouverte. Une fois la fenêtre apparue,
    // elle n'est plus dessinée du tout (le fond la couvre déjà) : ses cartes, ses calques et ses
    // animations sans fin étaient sinon réassemblés à chaque image de la carte qu'on manipule.
    onMount(() => {
        const phone = matchMedia("(max-width: 600px)");
        const fit = () => (narrow = phone.matches);
        fit();
        phone.addEventListener("change", fit);
        const unlock = lockScroll();
        const root = document.documentElement;
        const hide = setTimeout(() => root.classList.add("card-inspecting"), 260);
        return () => {
            phone.removeEventListener("change", fit);
            unlock();
            clearTimeout(hide);
            root.classList.remove("card-inspecting");
        };
    });
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && onclose()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
    class="inspector"
    role="dialog"
    aria-modal="true"
    aria-label={template.name}
    tabindex="-1"
    style="--rarity: var(--rarity-{template.rarity})"
    onclick={(e) => e.target === e.currentTarget && onclose()}
    onpointerdowncapture={requestGyro}
>
    <button type="button" class="close btn btn-small" onclick={onclose} aria-label="Fermer">✕</button>

    <div class="card">
        <CollectibleCard card={template} {copy} tilt="full" glow={template.rarity >= 3} label={template.name} />
    </div>

    <div class="info">
        <strong>{template.name}</strong>
        <span class="rarity">{rarityLabel(template.rarity)}{template.set ? ` · ${template.set.name}` : ""}</span>
        {#if template.artist}
            <span class="artist">Artiste : <ArtistLink href={template.artist} /></span>
        {/if}
        {#if copy}
            <span class="muted">
                {formatSerial(copy.serial, template.maxPrints)} · {wearTier(copy.wear).label} · {formatWear(copy.wear)}
            </span>
        {/if}
    </div>

    {#if copies.length > maxChips}
        <!-- Beaucoup d'exemplaires : une liste déroulante, avec de quoi passer au voisin. -->
        <div class="copy-picker">
            <button type="button" class="btn btn-small" disabled={selected <= 0} onclick={() => (selected -= 1)} aria-label="Exemplaire précédent">‹</button>
            <select aria-label="Exemplaire" value={selected} onchange={(e) => (selected = Number(e.currentTarget.value))}>
                {#each copies as c, i (c.id)}
                    <option value={i}>{formatSerial(c.serial, template.maxPrints)} · {wearTier(c.wear).label} · {formatWear(c.wear).slice(0, 5)}</option>
                {/each}
            </select>
            <button type="button" class="btn btn-small" disabled={selected >= copies.length - 1} onclick={() => (selected += 1)} aria-label="Exemplaire suivant">›</button>
            <span class="muted">{selected + 1} / {copies.length}</span>
        </div>
    {:else if copies.length > 1}
        <div class="copies" role="radiogroup" aria-label="Exemplaires">
            {#each copies as c, i (c.id)}
                <button type="button" role="radio" aria-checked={i === selected} class:on={i === selected} onclick={() => (selected = i)}>
                    {formatSerial(c.serial, template.maxPrints)}
                    <small>{formatWear(c.wear).slice(0, 5)}</small>
                </button>
            {/each}
        </div>
    {/if}

    <div class="tools">
        {#if copy}
            <a class="btn btn-small" href="/cartes/carte/{copy.id}">Historique</a>
            {@render actions?.(copy)}
        {/if}
    </div>
</div>

<style>
    .inspector {
        position: fixed;
        inset: 0;
        z-index: 10000;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: safe center;
        gap: 0.9rem;
        padding: 1rem;
        background:
            radial-gradient(circle at 50% 40%, color-mix(in srgb, var(--rarity) 22%, transparent), transparent 60%),
            rgb(8, 8, 10);
        overflow: auto;
        animation: appear 0.25s ease-out;
    }

    /* Page masquée sous la fenêtre ouverte (voir onMount) ; la fenêtre reste visible. */
    :global(html.card-inspecting body) {
        visibility: hidden;
    }

    .inspector {
        visibility: visible;
    }

    .close {
        position: fixed;
        top: 1rem;
        right: 1rem;
    }

    .card {
        width: min(78vw, 360px, calc(62dvh * 63 / 88));
        animation: rise 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.1);
    }

    .info {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 0.1rem;
    }

    .info strong {
        font-family: var(--titleFont);
        font-size: 1.4rem;
    }

    .rarity {
        color: var(--rarity);
        font-size: 0.8rem;
        letter-spacing: 0.1em;
        text-transform: uppercase;
    }

    .artist {
        font-size: 0.8rem;
    }

    .info .muted {
        font-size: 0.75rem;
        font-variant-numeric: tabular-nums;
    }

    /* Les exemplaires passent à la ligne (trois lignes environ avant de laisser place à la liste). */
    .copies {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.35rem;
        width: min(36rem, 100%);
        flex-shrink: 0;
    }

    .copy-picker {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        max-width: 100%;
        flex-shrink: 0;
    }

    .copy-picker select {
        min-width: 0;
        max-width: 18rem;
        padding: 0.3rem 0.5rem;
        border: 1px solid var(--rarity);
        border-radius: var(--radius);
        background: rgb(16, 16, 20);
        color: var(--foreground);
        font-size: 0.8rem;
        font-variant-numeric: tabular-nums;
    }

    .copy-picker .muted {
        font-size: 0.75rem;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
    }

    .copies button {
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 0.25rem 0.6rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: none;
        color: var(--foreground);
        font-size: 0.75rem;
        font-variant-numeric: tabular-nums;
    }

    .copies button.on {
        border-color: var(--rarity);
        background: color-mix(in srgb, var(--rarity) 18%, transparent);
    }

    .copies small {
        opacity: 0.6;
    }

    .tools {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.4rem;
    }

    @keyframes appear {
        from {
            opacity: 0;
        }
    }

    @keyframes rise {
        from {
            transform: translateY(30px) scale(0.92);
            opacity: 0;
        }
    }
</style>
