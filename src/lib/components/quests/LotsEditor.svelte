<script lang="ts">
    // Table de lots d'expédition (générale ou propre à une mission) : chaque lot a un nom, un poids
    // de tirage et un contenu. Revérifiée par le serveur (parseConfig / parseMission).
    import RewardEditor from "$lib/components/cards/creator/RewardEditor.svelte";
    import { emptyReward, rewardItems, type ShopNames } from "$lib/cards/shop";
    import type { SetOption, TemplateOption } from "$lib/cards/pickers";
    import { EXPEDITION_LIMITS as L, type Lot } from "$lib/expeditions/rules";

    let { lots = $bindable(), templates, sets }: { lots: Lot[]; templates: TemplateOption[]; sets: SetOption[] } = $props();

    let names = $derived<ShopNames>({
        template: (id) => templates.find((t) => t.id === id)?.name,
        set: (id) => sets.find((s) => s.id === id)?.name,
    });
    let total = $derived(lots.reduce((s, l) => s + (Number(l.weight) || 0), 0));
    let open = $state<number | null>(null);
</script>

<div class="lots">
    {#each lots as lot, i (i)}
        {@const items = rewardItems(lot.reward, names)}
        <div class="lot" class:open={open === i}>
            <div class="row">
                <span class="chest" aria-hidden="true"></span>
                <input bind:value={lot.name} maxlength={L.lotName} placeholder="Coffre de contrebandier" aria-label="Nom du lot {i + 1}" />
                <label class="weight" title="Poids de tirage">Poids <input type="number" min={L.weight[0]} max={L.weight[1]} bind:value={lot.weight} /></label>
                <span class="chance" title="Chance à chaque tirage">{total ? Math.round((100 * (Number(lot.weight) || 0)) / total) : 0} %</span>
                <button type="button" class="btn btn-small btn-danger" onclick={() => lots.splice(i, 1)} aria-label="Retirer le lot {lot.name || i + 1}">✕</button>
            </div>
            <button type="button" class="content" onclick={() => (open = open === i ? null : i)} aria-expanded={open === i}>
                <span class={items.length ? "" : "empty"}>{items.map((x) => x.label).join(" · ") || "Ce lot ne donne encore rien : choisis son contenu"}</span>
                <span class="toggle">{open === i ? "Fermer" : "Modifier le contenu"}</span>
            </button>
            {#if open === i}
                <RewardEditor bind:reward={lot.reward} {templates} {sets} legend="Contenu du lot" />
            {/if}
        </div>
    {:else}
        <p class="warn">Aucun lot : ces expéditions ne rapporteront rien.</p>
    {/each}
    {#if lots.length < L.lots}
        <button
            type="button"
            class="add"
            onclick={() => {
                lots.push({ name: "", weight: 10, reward: emptyReward() });
                open = lots.length - 1;
            }}>+ Un lot</button
        >
    {/if}
</div>

<style>
    .lots {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .lot {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        padding: 0.55rem 0.65rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: rgba(255, 255, 255, 0.02);
    }

    .lot.open {
        border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
    }

    .row {
        display: flex;
        align-items: flex-end;
        gap: 0.5rem;
    }

    .chest {
        width: 1.4rem;
        height: 1.4rem;
        margin-bottom: 0.45rem;
        flex: none;
        background: #d2b674;
        mask: url("/objets/categories/Coffre.svg") center / contain no-repeat;
    }

    .row > input {
        flex: 1;
        min-width: 0;
        height: 36px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    .weight {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.7rem;
        color: var(--muted);
    }

    .weight input {
        width: 4.6rem;
        height: 36px;
        font-size: 15px;
        padding: 0 0.4rem;
    }

    .chance {
        min-width: 2.8rem;
        padding-bottom: 0.5rem;
        font-size: 0.8rem;
        color: var(--secondary);
        font-variant-numeric: tabular-nums;
        text-align: right;
    }

    .content {
        display: flex;
        justify-content: space-between;
        gap: 0.6rem;
        padding: 0.35rem 0.5rem;
        border: 1px dashed var(--border);
        border-radius: var(--radius);
        background: none;
        color: var(--foreground);
        font-size: 0.8rem;
        text-align: left;
        cursor: pointer;
    }

    .content:hover {
        border-color: var(--accent);
    }

    .content .empty {
        color: var(--secondary);
    }

    .toggle {
        flex: none;
        color: var(--primary);
        font-size: 0.75rem;
    }

    .add {
        align-self: flex-start;
        padding: 0.4rem 0.9rem;
        border: 1px dashed var(--border);
        border-radius: var(--radius);
        background: none;
        color: var(--primary);
        font-size: 0.85rem;
        cursor: pointer;
    }

    .add:hover {
        border-color: var(--primary);
    }

    .warn {
        margin: 0;
        color: var(--secondary);
        font-size: 0.85rem;
    }
</style>
