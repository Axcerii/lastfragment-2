<script lang="ts">
    // Récompense donnée au joueur (boutique, étape de quête, verrou collectif) : fragments,
    // boosters de réserve, boosters d'une série, cartes précises ou au hasard. Revérifiée par le
    // serveur (parseReward dans cards/shop.ts).
    import { untrack } from "svelte";
    import { SHOP_LIMITS, WEAR_KEYS, type ShopReward } from "$lib/cards/shop";
    import { groupTemplates, templateText, type SetOption, type TemplateOption } from "$lib/cards/pickers";
    import { RARITIES, WEAR_TIERS } from "$lib/cards/types";

    let {
        reward = $bindable(),
        templates,
        sets,
        legend = "Le joueur reçoit",
    }: {
        reward: ShopReward;
        templates: TemplateOption[];
        sets: SetOption[];
        legend?: string;
    } = $props();

    let randomCard = $state<boolean[]>(untrack(() => reward.cards.map((c) => c.templateId === null)));
    let groups = $derived(groupTemplates(templates, sets));
    const num = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));

    function addRewardCard() {
        reward.cards.push({ count: 1, templateId: null, setId: null, rarity: null, wear: null });
        randomCard.push(true);
    }

    function removeRewardCard(i: number) {
        reward.cards.splice(i, 1);
        randomCard.splice(i, 1);
    }

    function setRandom(i: number, value: boolean) {
        randomCard[i] = value;
        const card = reward.cards[i];
        if (value) card.templateId = null;
        else {
            card.setId = null;
            card.rarity = null;
            card.templateId = templates.find((t) => t.status !== "brouillon")?.id ?? templates[0]?.id ?? null;
        }
    }

    function addHeld() {
        const first = sets.find((s) => !reward.held.some((h) => h.setId === s.id));
        if (first) reward.held.push({ setId: first.id, count: 1 });
    }
</script>

<fieldset>
    <legend>{legend}</legend>
    <div class="row">
        <label class="inline">
            Fragments
            <input type="number" min="0" max={SHOP_LIMITS.points} bind:value={reward.points} />
        </label>
        <label class="inline">
            Boosters de réserve
            <input type="number" min="0" max={SHOP_LIMITS.boosters} bind:value={reward.boosters} />
        </label>
    </div>

    {#each reward.held as held, i (i)}
        <div class="line line-row">
            <input type="number" min="1" max={SHOP_LIMITS.heldCount} bind:value={held.count} aria-label="Nombre de boosters" />
            <span>booster{held.count > 1 ? "s" : ""}</span>
            <select bind:value={held.setId} aria-label="Série du booster">
                {#each sets as s (s.id)}<option value={s.id}>{s.name}{s.special ? " (spécial)" : ""}</option>{/each}
            </select>
            <button type="button" class="btn btn-small btn-danger" onclick={() => reward.held.splice(i, 1)} aria-label="Retirer">✕</button>
        </div>
    {/each}
    {#if reward.held.length < SHOP_LIMITS.held && sets.length}
        <button type="button" class="btn btn-small" onclick={addHeld}>+ Des boosters d’une série</button>
    {/if}

    {#each reward.cards as card, i (i)}
        <div class="line">
            <div class="line-head">
                <label class="inline">
                    <input type="number" min="1" max={SHOP_LIMITS.rewardCount} bind:value={card.count} aria-label="Nombre de cartes" />
                    carte{card.count > 1 ? "s" : ""}
                </label>
                <div class="toggle" role="group" aria-label="Sorte de carte">
                    <button type="button" aria-pressed={randomCard[i]} class:on={randomCard[i]} onclick={() => setRandom(i, true)}>Au hasard</button>
                    <button type="button" aria-pressed={!randomCard[i]} class:on={!randomCard[i]} onclick={() => setRandom(i, false)}>Carte précise</button>
                </div>
                <button type="button" class="btn btn-small btn-danger" onclick={() => removeRewardCard(i)} aria-label="Retirer la ligne">✕</button>
            </div>
            {#if randomCard[i]}
                <div class="criteria">
                    <select value={card.rarity ?? ""} onchange={(e) => (card.rarity = num(e.currentTarget.value))} aria-label="Rareté">
                        <option value="">Rareté selon les taux des boosters</option>
                        {#each RARITIES as r, ri (r)}<option value={ri + 1}>{r}</option>{/each}
                    </select>
                    <select value={card.setId ?? ""} onchange={(e) => (card.setId = num(e.currentTarget.value))} aria-label="Série">
                        <option value="">Toute série</option>
                        {#each sets as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
                    </select>
                </div>
            {:else}
                <select bind:value={card.templateId} aria-label="Carte">
                    {#each groups as g (g.label)}
                        <optgroup label={g.label}>
                            {#each g.list as t (t.id)}<option value={t.id}>{templateText(t)}</option>{/each}
                        </optgroup>
                    {/each}
                </select>
            {/if}
            <select
                value={card.wear ?? ""}
                onchange={(e) => {
                    const v = e.currentTarget.value;
                    card.wear = (WEAR_KEYS as string[]).includes(v) ? (v as typeof card.wear) : null;
                }}
                aria-label="État de l’exemplaire"
            >
                <option value="">État tiré comme dans un booster</option>
                {#each WEAR_TIERS as w (w.key)}<option value={w.key}>Toujours {w.label}</option>{/each}
            </select>
        </div>
    {/each}
    {#if reward.cards.length < SHOP_LIMITS.rewardLines}
        <button type="button" class="btn btn-small" onclick={addRewardCard}>+ Des cartes</button>
    {/if}
</fieldset>

<style>
    fieldset {
        display: flex;
        flex-direction: column;
        gap: 0.55rem;
        min-width: 0;
        padding: 0.75rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
    }

    legend {
        padding: 0 0.4rem;
        font-family: var(--titleFont);
        font-size: 1.1rem;
        color: var(--accent);
    }

    .line {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        padding: 0.5rem;
        border-radius: var(--radius);
        background: rgba(255, 255, 255, 0.04);
    }

    .line-head,
    .line-row,
    .criteria,
    .row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.4rem;
    }

    .line-head .btn-danger,
    .line-row .btn-danger {
        margin-left: auto;
    }

    .line-row select,
    .criteria select {
        flex: 1;
        min-width: 8rem;
    }

    select,
    input[type="number"] {
        height: 34px;
        font-size: 15px;
        padding: 0 0.4rem;
    }

    input[type="number"] {
        width: 5rem;
    }

    .line-head input[type="number"],
    .line-row input[type="number"] {
        width: 3.6rem;
    }

    .inline {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.85rem;
    }

    .toggle {
        display: inline-flex;
        border: 1px solid var(--border);
        border-radius: 999px;
        overflow: hidden;
    }

    .toggle button {
        padding: 0.2rem 0.55rem;
        border: none;
        background: none;
        color: var(--muted);
        font-size: 0.8rem;
    }

    .toggle button.on {
        background: var(--primary);
        color: var(--background);
    }
</style>
