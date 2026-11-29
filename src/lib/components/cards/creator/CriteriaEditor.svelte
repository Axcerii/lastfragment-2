<script lang="ts">
    // Une ligne de cartes demandées (mission de quête, verrou collectif) : combien, et lesquelles.
    // Carte précise, ou critères : rareté, type, lignée de dragon, série, usure exacte, n° d'exemplaire.
    // Revérifiée par le serveur (readCriteria dans cards/criteria.ts).
    import { untrack } from "svelte";
    import { criteriaLineLabel, emptyCriteria, factKey, formatWearBound, type CardCriteria } from "$lib/cards/criteria";
    import { groupTemplates, templateText, type SetOption, type TemplateOption } from "$lib/cards/pickers";
    import { CARD_TYPE_KEYS, CARD_TYPES, RARITIES, WEAR_TIERS, type CardType } from "$lib/cards/types";
    import { DRAGONS, type Dragon } from "$lib/game/labels";

    type Line = CardCriteria & { count?: number; target?: number };

    let {
        line = $bindable(),
        countKey,
        countMax,
        countLabel,
        templates,
        sets,
        facts = [],
        onremove,
    }: {
        line: Line;
        countKey: "count" | "target";
        countMax: number;
        /** « à montrer », « à réunir ». */
        countLabel: string;
        templates: TemplateOption[];
        sets: SetOption[];
        /** Lignes du verso déjà écrites sur les cartes, proposées en suggestions. */
        facts?: { label: string; values: string[] }[];
        onremove?: () => void;
    } = $props();

    const uid = $props.id();
    let factValues = $derived(facts.find((f) => factKey(f.label) === factKey(line.fact?.label ?? ""))?.values ?? []);

    function setFact(key: "label" | "value", text: string) {
        const next = { label: line.fact?.label ?? "", value: line.fact?.value ?? "", [key]: text };
        if (!next.label.trim() && !next.value.trim()) delete line.fact;
        else line.fact = next;
    }

    let precise = $state(untrack(() => line.templateId !== null));
    let groups = $derived(groupTemplates(templates, sets));
    let names = $derived({
        template: (id: number) => templates.find((t) => t.id === id)?.name,
        set: (id: number) => sets.find((s) => s.id === id)?.name,
    });
    let label = $derived(criteriaLineLabel({ ...line, count: line[countKey] ?? 1 }, names));

    const num = (v: string) => (v === "" ? null : Number(v));

    function setPrecise(value: boolean) {
        precise = value;
        if (value) {
            const keep = line[countKey];
            Object.assign(line, emptyCriteria(), { templateId: templates.find((t) => t.status !== "brouillon")?.id ?? templates[0]?.id ?? null });
            line[countKey] = keep;
            for (const k of ["type", "lineage", "serialMax", "fact"] as const) delete line[k];
        } else line.templateId = null;
    }

    function setLineage(d: Dragon) {
        if (line.lineage === d) delete line.lineage;
        else line.lineage = d;
    }

    // Raccourcis d'usure : ils remplissent les bornes exactes (modifiables ensuite à la main).
    const PRESETS = [
        ...WEAR_TIERS.map((t) => ({ label: t.label, min: t.min === 0 ? null : t.min, max: t.max === 1 ? null : Math.round((t.max - 0.000001) * 1e6) / 1e6 })),
        { label: "≥ 0,90", min: 0.9, max: null },
    ];

    function setBound(key: "wearMin" | "wearMax", raw: string) {
        const v = raw.replace(",", ".").trim();
        if (!v) delete line[key];
        else {
            const n = Number(v);
            if (Number.isFinite(n)) line[key] = Math.min(1, Math.max(0, n));
        }
    }

    function preset(p: { min: number | null; max: number | null }) {
        line.wear = null;
        line.wearUp = false;
        if (p.min === null) delete line.wearMin;
        else line.wearMin = p.min;
        if (p.max === null) delete line.wearMax;
        else line.wearMax = p.max;
    }

    const presetOn = (p: { min: number | null; max: number | null }) => (line.wearMin ?? null) === p.min && (line.wearMax ?? null) === p.max && (p.min !== null || p.max !== null);
</script>

<div class="criteria-line">
    <div class="head">
        <label class="inline">
            <input type="number" min="1" max={countMax} bind:value={line[countKey]} aria-label="Nombre de cartes" />
            carte{(line[countKey] ?? 1) > 1 ? "s" : ""} {countLabel}
        </label>
        <div class="toggle" role="group" aria-label="Sorte de carte">
            <button type="button" aria-pressed={!precise} class:on={!precise} onclick={() => setPrecise(false)}>Critères</button>
            <button type="button" aria-pressed={precise} class:on={precise} onclick={() => setPrecise(true)}>Carte précise</button>
        </div>
        {#if onremove}<button type="button" class="btn btn-small btn-danger" onclick={onremove} aria-label="Retirer la ligne">✕</button>{/if}
    </div>

    {#if precise}
        <select bind:value={line.templateId} aria-label="Carte">
            {#each groups as g (g.label)}
                <optgroup label={g.label}>
                    {#each g.list as t (t.id)}<option value={t.id}>{templateText(t)}</option>{/each}
                </optgroup>
            {/each}
        </select>
    {:else}
        <div class="grid">
            <label>
                Rareté
                <span class="with-check">
                    <select value={line.rarity ?? ""} onchange={(e) => { line.rarity = num(e.currentTarget.value); if (!line.rarity) line.rarityUp = false; }}>
                        <option value="">Toute rareté</option>
                        {#each RARITIES as r, ri (r)}<option value={ri + 1}>{r}</option>{/each}
                    </select>
                    {#if line.rarity && line.rarity < RARITIES.length}
                        <label class="check"><input type="checkbox" bind:checked={line.rarityUp} /> ou plus</label>
                    {/if}
                </span>
            </label>
            <label>
                Type
                <select
                    value={line.type ?? ""}
                    onchange={(e) => {
                        const v = e.currentTarget.value;
                        if (v) line.type = v as CardType;
                        else delete line.type;
                    }}
                >
                    <option value="">Tout type</option>
                    {#each CARD_TYPE_KEYS as k (k)}<option value={k}>{CARD_TYPES[k].label}</option>{/each}
                </select>
            </label>
            <label>
                Série
                <select value={line.setId ?? ""} onchange={(e) => (line.setId = num(e.currentTarget.value))}>
                    <option value="">Toute série</option>
                    {#each sets as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
                </select>
            </label>
            <label>
                N° d’exemplaire au plus
                <input
                    type="number"
                    min="1"
                    placeholder="Tous"
                    value={line.serialMax ?? ""}
                    oninput={(e) => {
                        const n = num(e.currentTarget.value);
                        if (n && n > 0) line.serialMax = Math.trunc(n);
                        else delete line.serialMax;
                    }}
                />
            </label>
        </div>

        <div class="lineage">
            <span class="sub">Lignée (élément)</span>
            <div class="dragons" role="group" aria-label="Lignée de dragon">
                {#each DRAGONS as d (d)}
                    <button type="button" class:on={line.lineage === d} aria-pressed={line.lineage === d} title={d} onclick={() => setLineage(d)}>
                        <img src="/dragons/normal/{d}.svg" alt="" class="primary-svg" />
                        <span>{d}</span>
                    </button>
                {/each}
            </div>
        </div>

        <div class="verso">
            <span class="sub">Au verso de la carte</span>
            <div class="verso-row">
                <input
                    type="text"
                    list="faits-{uid}"
                    placeholder="Pays"
                    maxlength="16"
                    value={line.fact?.label ?? ""}
                    oninput={(e) => setFact("label", e.currentTarget.value)}
                    aria-label="Libellé de la ligne du verso"
                />
                <span class="colon" aria-hidden="true">:</span>
                <input
                    type="text"
                    list="valeurs-{uid}"
                    placeholder="Augeaime"
                    maxlength="40"
                    value={line.fact?.value ?? ""}
                    oninput={(e) => setFact("value", e.currentTarget.value)}
                    aria-label="Valeur de la ligne du verso"
                />
                {#if line.fact}<button type="button" class="btn btn-small" onclick={() => delete line.fact} aria-label="Retirer la ligne du verso">✕</button>{/if}
            </div>
            <datalist id="faits-{uid}">{#each facts as f (f.label)}<option value={f.label}></option>{/each}</datalist>
            <datalist id="valeurs-{uid}">{#each factValues as v (v)}<option value={v}></option>{/each}</datalist>
            <span class="muted hint">Le libellé doit être le même, la valeur doit s’y trouver ; ni les majuscules ni les accents ne comptent.</span>
        </div>
    {/if}

    <div class="wear">
        <span class="sub">Usure</span>
        <div class="presets">
            {#each PRESETS as p (p.label)}
                <button type="button" class:on={presetOn(p)} onclick={() => preset(p)}>{p.label}</button>
            {/each}
            <button type="button" class:on={line.wearMin == null && line.wearMax == null && !line.wear} onclick={() => preset({ min: null, max: null })}>Toute usure</button>
        </div>
        <div class="bounds">
            <label>
                de
                <input type="text" inputmode="decimal" placeholder="0" value={line.wearMin != null ? formatWearBound(line.wearMin) : ""} onchange={(e) => setBound("wearMin", e.currentTarget.value)} aria-label="Usure minimale" />
            </label>
            <label>
                à
                <input type="text" inputmode="decimal" placeholder="1" value={line.wearMax != null ? formatWearBound(line.wearMax) : ""} onchange={(e) => setBound("wearMax", e.currentTarget.value)} aria-label="Usure maximale" />
            </label>
            <span class="muted hint">0 = neuve, 1 = marquée par le combat. Bornes comprises.</span>
        </div>
    </div>

    <p class="label">{label}</p>
</div>

<style>
    .criteria-line {
        display: flex;
        flex-direction: column;
        gap: 0.55rem;
        padding: 0.65rem;
        border-radius: var(--radius);
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.06);
    }

    .head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
    }

    .head .btn-danger {
        margin-left: auto;
    }

    .inline {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.85rem;
    }

    .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
        gap: 0.5rem;
    }

    .grid > label {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.75rem;
        color: var(--muted);
    }

    .with-check {
        display: flex;
        gap: 0.4rem;
        align-items: center;
    }

    select,
    input[type="number"],
    input[type="text"] {
        height: 34px;
        font-size: 15px;
        padding: 0 0.4rem;
    }

    .head input[type="number"] {
        width: 4.2rem;
    }

    .bounds input {
        width: 6.5rem;
    }

    .check {
        display: flex;
        align-items: center;
        gap: 0.3rem;
        font-size: 0.8rem;
        white-space: nowrap;
        color: var(--foreground);
    }

    .sub {
        font-size: 0.75rem;
        color: var(--muted);
    }

    .verso {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
    }

    .verso-row {
        display: flex;
        align-items: center;
        gap: 0.4rem;
    }

    .verso-row input {
        flex: 1;
        min-width: 0;
    }

    .colon {
        color: var(--muted);
    }

    .lineage,
    .wear {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
    }

    .dragons,
    .presets {
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem;
    }

    .dragons button,
    .presets button {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        min-height: 30px;
        padding: 0 0.5rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: none;
        color: var(--foreground);
        font-size: 0.72rem;
    }

    .dragons img {
        width: 16px;
        height: 16px;
    }

    .dragons button.on,
    .presets button.on {
        border-color: var(--accent);
        background: color-mix(in srgb, var(--accent) 18%, transparent);
    }

    .bounds {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.8rem;
    }

    .bounds label {
        display: flex;
        align-items: center;
        gap: 0.3rem;
    }

    .hint {
        font-size: 0.7rem;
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

    .label {
        margin: 0;
        font-size: 0.8rem;
        padding: 0.35rem 0.55rem;
        border-left: 3px solid var(--accent);
        background: rgba(255, 255, 255, 0.03);
    }
</style>
