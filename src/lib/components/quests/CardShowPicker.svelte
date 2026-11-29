<script lang="ts">
    // Choisir les cartes à montrer, ligne par ligne. Les cartes conviennent ou non aux critères ;
    // celles déjà montrées ici sont grisées (un exemplaire ne sert qu'une fois par étape et par
    // verrou). `exact` : il faut exactement le nombre demandé (mission) ; sinon, de 0 au maximum
    // (contribution à un verrou).
    import CollectibleCard from "$lib/components/cards/CollectibleCard.svelte";
    import { criteriaLineLabel, matchesCriteria, type CardCriteria, type CopyFacts, type CriteriaNames } from "$lib/cards/criteria";
    import { formatSerial, formatWear, type CopyView, type TemplateView } from "$lib/cards/types";

    let {
        lines,
        exact,
        picks = $bindable(),
        copies,
        views,
        templates,
        excluded,
        names,
    }: {
        lines: (CardCriteria & { need: number })[];
        exact: boolean;
        picks: number[][];
        copies: CopyFacts[];
        views: Map<number, CopyView>;
        templates: Record<number, TemplateView>;
        excluded: ReadonlySet<number>;
        names: CriteriaNames;
    } = $props();

    function toggle(i: number, id: number) {
        const list = picks[i] ?? [];
        const need = lines[i].need;
        if (list.includes(id)) picks[i] = list.filter((x) => x !== id);
        else if (list.length < need) picks[i] = [...list, id];
        else if (exact) picks[i] = [...list.slice(1), id];
    }

    const usedElsewhere = (i: number, id: number) => picks.some((list, j) => j !== i && list.includes(id));

    /** Cartes qui conviennent : utilisables d'abord (hors vitrine, puis les plus usées), déjà montrées à la fin. */
    function candidates(line: CardCriteria) {
        return copies
            .filter((c) => matchesCriteria(line, c))
            .sort((a, b) => Number(excluded.has(a.id)) - Number(excluded.has(b.id)) || Number(!!a.pinned) - Number(!!b.pinned) || b.wear - a.wear);
    }
</script>

<div class="picker">
    {#each lines as line, i (i)}
        {@const list = candidates(line)}
        {@const usable = list.filter((c) => !excluded.has(c.id)).length}
        <section class="line">
            <h3>
                {criteriaLineLabel({ ...line, count: line.need }, names)}
                <span class="count" class:done={exact ? picks[i]?.length === line.need : (picks[i]?.length ?? 0) > 0}>
                    {picks[i]?.length ?? 0}/{line.need}
                </span>
            </h3>
            {#if !list.length}
                <p class="muted none">Tu n’as aucune carte qui convient pour l’instant.</p>
            {:else}
                {#if usable < (exact ? line.need : 1)}
                    <p class="muted none">
                        {usable === 0 ? "Toutes tes cartes qui conviennent ont déjà servi ici." : `Il te manque ${line.need - usable} carte${line.need - usable > 1 ? "s" : ""} qui n’ait pas déjà servi ici.`}
                    </p>
                {/if}
                <div class="grid">
                    {#each list as c (c.id)}
                        {@const copy = views.get(c.id)}
                        {@const t = templates[c.templateId]}
                        {@const on = picks[i]?.includes(c.id)}
                        {@const used = excluded.has(c.id)}
                        {#if copy && t}
                            <button
                                type="button"
                                class="pick"
                                class:on
                                aria-pressed={on}
                                disabled={used || (!on && usedElsewhere(i, c.id))}
                                onclick={() => toggle(i, c.id)}
                                title={used ? "Déjà montrée ici" : t.name}
                            >
                                <CollectibleCard card={t} {copy} lite label={t.name} />
                                <small>{formatSerial(copy.serial, t.maxPrints)} · {formatWear(copy.wear).slice(0, 6)}</small>
                                {#if used}<span class="tag">Déjà montrée</span>{:else if copy.pinned}<span class="tag">Vitrine</span>{/if}
                                {#if on}<span class="check" aria-hidden="true">✓</span>{/if}
                            </button>
                        {/if}
                    {/each}
                </div>
            {/if}
        </section>
    {/each}
    <p class="muted keep">Tu gardes tes cartes : elles sont seulement montrées.</p>
</div>

<style>
    .picker {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .line {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    h3 {
        margin: 0;
        display: flex;
        justify-content: space-between;
        gap: 0.6rem;
        font-size: 1rem;
    }

    .count {
        align-self: flex-start;
        font-family: var(--textFont);
        font-size: 0.8rem;
        padding: 0 0.5rem;
        border-radius: 999px;
        border: 1px solid var(--border);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
    }

    .count.done {
        border-color: var(--accent);
        color: var(--accent);
    }

    .none {
        margin: 0;
        font-size: 0.8rem;
    }

    .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(5.4rem, 1fr));
        gap: 0.5rem;
        max-height: 50dvh;
        overflow-y: auto;
        padding: 0.2rem;
    }

    .pick {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.2rem;
        padding: 0.25rem;
        border: 2px solid transparent;
        border-radius: var(--radius);
        background: none;
        color: var(--foreground);
    }

    .pick.on {
        border-color: var(--accent);
        background: color-mix(in srgb, var(--accent) 12%, transparent);
    }

    .pick:disabled {
        opacity: 0.35;
    }

    .pick small {
        font-size: 0.62rem;
        font-variant-numeric: tabular-nums;
        color: var(--muted);
    }

    .tag {
        position: absolute;
        top: 0.3rem;
        left: 0.3rem;
        padding: 0 0.3rem;
        border-radius: 999px;
        background: rgba(0, 0, 0, 0.8);
        font-size: 0.55rem;
    }

    .check {
        position: absolute;
        top: 0.2rem;
        right: 0.2rem;
        width: 1.3rem;
        height: 1.3rem;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: var(--accent);
        color: var(--background);
        font-size: 0.8rem;
        font-weight: 700;
    }

    .keep {
        margin: 0;
        font-size: 0.75rem;
    }
</style>
