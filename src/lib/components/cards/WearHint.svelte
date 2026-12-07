<script lang="ts">
    // Sous le champ « Usure exacte » d'un don du MJ : ce que donnera la saisie (valeur gardée telle
    // quelle et son état), ou pourquoi elle est refusée, avec les tranches d'usure pour viser un état.
    import { formatWear, parseWear, WEAR_TIERS, wearTier } from "$lib/cards/types";

    let { text, id }: { text: string; id?: string } = $props();

    let check = $derived(parseWear(text));
    let value = $derived(check.ok ? check.value : null);
    const bound = (n: number) => String(n).replace(".", ",");
</script>

<div class="hint" {id} aria-live="polite">
    {#if !check.ok}
        <p class="bad">{check.error}</p>
    {:else if value === null}
        <p class="muted">Vide : usure tirée au hasard, comme dans un booster.</p>
    {:else}
        <p><b>{formatWear(value)}</b> · {wearTier(value).label}</p>
    {/if}
    <div class="scale" aria-hidden="true">
        {#each WEAR_TIERS as t (t.key)}
            <span class:on={value !== null && wearTier(value).key === t.key} style="flex: {t.max - t.min}" title="{t.label} : {bound(t.min)} à {bound(t.max)}"></span>
        {/each}
        {#if value !== null}<i style="left: {value * 100}%"></i>{/if}
    </div>
    <p class="tiers muted">
        {#each WEAR_TIERS as t, i (t.key)}{i ? " · " : ""}{t.label} {i === WEAR_TIERS.length - 1 ? `≥ ${bound(t.min)}` : `< ${bound(t.max)}`}{/each}
    </p>
</div>

<style>
    .hint {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
        font-size: 0.8rem;
    }

    .hint b {
        font-variant-numeric: tabular-nums;
        color: var(--accent);
    }

    .bad {
        color: var(--danger);
    }

    .scale {
        position: relative;
        display: flex;
        height: 6px;
        border-radius: 3px;
        overflow: visible;
    }

    /* Pas d'écart entre les tranches : le repère tombe pile à sa valeur. */
    .scale span {
        background: rgba(255, 255, 255, 0.18);
        box-shadow: inset -2px 0 var(--surface);
    }

    .scale span:first-child {
        border-radius: 3px 0 0 3px;
    }

    .scale span:last-of-type {
        border-radius: 0 3px 3px 0;
        box-shadow: none;
    }

    .scale span.on {
        background: var(--accent);
    }

    .scale i {
        position: absolute;
        top: -3px;
        width: 2px;
        height: 12px;
        margin-left: -1px;
        background: var(--foreground);
        border-radius: 1px;
    }

    .tiers {
        font-size: 0.72rem;
        line-height: 1.4;
    }
</style>
