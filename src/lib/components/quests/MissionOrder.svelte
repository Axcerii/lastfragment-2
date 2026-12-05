<script lang="ts">
    // Ordre de mission sur parchemin : le pays, le texte, l'équipe (places libres et réservées), les
    // prérequis, la durée et le butin. Même rendu côté joueur et dans l'aperçu de l'éditeur du MJ.
    import "$lib/components/quests/quest-ui.css";
    import type { Snippet } from "svelte";
    import Icon from "$lib/components/ui/Icon.svelte";
    import Story from "$lib/components/quests/Story.svelte";
    import type { CriteriaNames } from "$lib/cards/criteria";
    import { missionEmblem, objectiveLook, slotGroupText, slotIcon, slotLabel } from "$lib/expeditions/look";
    import { COUNTRY_LABELS, formatMinutes, maxPoints, type Mission } from "$lib/expeditions/rules";

    const NO_NAMES: CriteriaNames = { template: () => undefined, set: () => undefined };

    let {
        mission: m,
        lots = null,
        names = NO_NAMES,
        pending = { objectives: 0, bonus: false },
        missing = null,
        index = 0,
        still = false,
        children,
    }: {
        mission: Mission;
        /** Butin propre à la mission, avec ses chances ; null : la table générale. */
        lots?: { name: string; chance: number }[] | null;
        names?: CriteriaNames;
        /** Aperçu du MJ : ce qui sera tiré au hasard pour chaque joueur. */
        pending?: { objectives: number; bonus: boolean };
        /** Cartes qui manquent au joueur, groupe par groupe. */
        missing?: number[] | null;
        index?: number;
        /** Sans inclinaison ni animation (aperçu). */
        still?: boolean;
        children?: Snippet;
    } = $props();

    let reserved = $derived(m.groups.some((g) => g.criteria));
    let lacking = $derived(missing ? missing.reduce((s, n) => s + n, 0) : 0);
    let pips = $derived(m.groups.flatMap((g, gi) => Array.from({ length: g.count }, () => ({ gi, look: slotIcon(g.criteria), label: slotLabel(g.criteria, names) }))));
    const percent = (r: number) => `${Math.round(r * 100)} %`;
</script>

<article class="order qx-parchment" class:still style="--i: {index}; --tilt: {[-0.6, 0.5, -0.3][index % 3]}deg">
    {#if m.bonus}
        <div class="seal qx-seal" title="Élément {m.bonus.lineage}">
            <Icon src="/dragons/normal/{m.bonus.lineage}.svg" color="#f6e2c0" size="2rem" label="Élément {m.bonus.lineage}" />
        </div>
    {:else if pending.bonus}
        <div class="seal qx-seal" title="Élément tiré au hasard pour chaque joueur"><span class="mystery" aria-label="Élément tiré au hasard">?</span></div>
    {/if}
    {#if m.image}<img class="order-art" src={m.image} alt="" loading="lazy" />{/if}
    <header>
        <span class="ink-emblem"><Icon src={missionEmblem(m)} color="var(--qx-ink)" size="2.4rem" /></span>
        <div>
            <p class="order-kicker">{m.country ? `Ordre de mission · ${COUNTRY_LABELS[m.country]}` : "Ordre de mission"}</p>
            <h3>{m.name || "Mission sans nom"}</h3>
        </div>
    </header>
    {#if m.text}<div class="order-text"><Story text={m.text} reveal={!still} /></div>{/if}

    <p class="req-title">L’équipe · {m.slots} carte{m.slots > 1 ? "s" : ""}</p>
    <div class="pips" aria-hidden="true">
        {#each pips as p, i (i)}
            <span class="pip" class:reserved={!!p.look} title={p.label}>
                {#if p.look}<Icon src={p.look.icon} color="var(--qx-ink)" size="0.95rem" />{/if}
            </span>
        {/each}
    </div>
    {#if reserved}
        <ul class="groups">
            {#each m.groups as g, gi (gi)}
                <li class:free={!g.criteria}>
                    {slotGroupText(g, names)}
                    {#if missing && missing[gi]}<strong class="lack">· il t’en manque {missing[gi]}</strong>{/if}
                </li>
            {/each}
        </ul>
    {:else if lacking}
        <p class="lack">Il te manque {lacking} carte{lacking > 1 ? "s" : ""} disponible{lacking > 1 ? "s" : ""} pour former l’équipe.</p>
    {/if}

    {#if m.objectives.length || m.bonus || pending.objectives || pending.bonus}
        <p class="req-title">Prérequis</p>
        <ul class="reqs">
            {#each m.objectives as ob, i (i)}
                {@const look = objectiveLook(ob, names)}
                <li><span class="req-icon"><Icon src={look.icon} color="var(--qx-ink)" size="1.1rem" /></span><span>{look.text}</span><span class="qx-coin">+{ob.points}</span></li>
            {/each}
            {#each Array.from({ length: pending.objectives }) as _, i (i)}
                <li class="random"><span class="req-icon">?</span><span>Prérequis tiré au hasard pour chaque joueur</span><span class="qx-coin">+?</span></li>
            {/each}
            {#if m.bonus}
                <li class="bonus"><span class="req-icon"><Icon src="/dragons/normal/{m.bonus.lineage}.svg" color="var(--qx-wax)" size="1.1rem" /></span><span>Élément {m.bonus.lineage} : chaque carte de la lignée</span><span class="qx-coin">+{m.bonus.points}</span></li>
            {:else if pending.bonus}
                <li class="bonus random"><span class="req-icon">?</span><span>Élément tiré au hasard : chaque carte de la lignée</span><span class="qx-coin">+?</span></li>
            {/if}
        </ul>
    {/if}

    <div class="order-foot">
        <span title="Durée selon l’équipe"><svg class="hg" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h12M6 22h12M7 2c0 5 10 7 10 10S7 17 7 22M17 2c0 5-10 7-10 10s10 5 10 10" /></svg> {m.minMinutes === m.maxMinutes ? formatMinutes(m.minMinutes) : `${formatMinutes(m.minMinutes)} – ${formatMinutes(m.maxMinutes)}`}</span>
        <span title="Lots au retour"><Icon src="/objets/categories/Coffre.svg" color="var(--qx-ink)" size="1rem" /> {m.drawsMin === m.drawsMax ? m.drawsMin : `${m.drawsMin} à ${m.drawsMax}`} lot{m.drawsMax > 1 ? "s" : ""}</span>
        {#if maxPoints(m) || pending.objectives || pending.bonus}<span>{maxPoints(m)}{pending.objectives || pending.bonus ? " + ?" : ""} pts max</span>{/if}
    </div>
    {#if lots?.length}
        <p class="own-loot"><Icon src="/objets/categories/Coffre.svg" color="var(--qx-wax)" size="0.9rem" /> Butin de la mission : {lots.map((l) => `${l.name} (${percent(l.chance)})`).join(" · ")}</p>
    {/if}
    {@render children?.()}
</article>

<style>
    .order {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        padding: 1.4rem 1.3rem 1.2rem;
        transform: rotate(var(--tilt));
        animation: qx-rise 0.5s ease both;
        animation-delay: calc(var(--i) * 90ms);
        transition: transform 0.25s ease, box-shadow 0.25s ease;
    }

    .order:hover {
        transform: rotate(0) translateY(-4px);
        box-shadow:
            inset 0 0 40px rgba(120, 90, 40, 0.35),
            0 0 30px rgba(210, 182, 116, 0.25),
            0 18px 36px rgba(0, 0, 0, 0.6);
    }

    .order.still,
    .order.still:hover {
        transform: none;
        animation: none;
    }

    .seal {
        position: absolute;
        top: -0.9rem;
        right: -0.6rem;
        z-index: 1;
    }

    .mystery {
        font-family: var(--titleFont);
        font-size: 1.7rem;
        font-weight: 700;
        color: #f6e2c0;
    }

    .order-art {
        width: calc(100% + 2.6rem);
        margin: -1.4rem -1.3rem 0;
        aspect-ratio: 16 / 7;
        object-fit: cover;
        border-radius: 4px 4px 0 0;
        filter: sepia(0.35);
    }

    .order header {
        display: flex;
        align-items: center;
        gap: 0.8rem;
        padding-right: 2.4rem;
    }

    .ink-emblem {
        display: grid;
        place-items: center;
        width: 3.2rem;
        height: 3.2rem;
        flex: none;
        border-radius: 50%;
        border: 2px solid rgba(42, 32, 23, 0.55);
        box-shadow: inset 0 0 0 3px rgba(232, 220, 192, 0.6), inset 0 0 0 4px rgba(42, 32, 23, 0.3);
    }

    .order-kicker {
        margin: 0;
        font-size: 0.62rem;
        font-weight: 700;
        letter-spacing: 0.2em;
        text-transform: uppercase;
        color: var(--qx-wax);
    }

    .order h3 {
        margin: 0;
        font-size: 1.45rem;
        line-height: 1.1;
        color: var(--qx-ink);
        overflow-wrap: anywhere;
    }

    .order-text :global(.story) {
        font-size: 1rem;
        color: var(--qx-ink-soft);
        font-style: italic;
    }

    .order-text :global(.story strong) {
        color: var(--qx-ink);
    }

    .order-text :global(.story h3) {
        color: var(--qx-wax);
    }

    .order-text :global(.story blockquote) {
        color: var(--qx-ink-soft);
        border-left-color: var(--qx-wax);
    }

    .req-title {
        margin: 0.2rem 0 -0.3rem;
        font-family: var(--titleFont);
        font-size: 0.85rem;
        font-weight: 600;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--qx-ink-soft);
        border-bottom: 1px solid rgba(42, 32, 23, 0.25);
        padding-bottom: 0.25rem;
    }

    .pips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
    }

    .pip {
        display: grid;
        place-items: center;
        width: 1.7rem;
        height: 2.2rem;
        border-radius: 3px;
        border: 1.5px dashed rgba(42, 32, 23, 0.4);
        background: rgba(255, 255, 255, 0.15);
    }

    .pip.reserved {
        border-style: solid;
        border-color: rgba(142, 42, 42, 0.65);
        background: rgba(142, 42, 42, 0.12);
    }

    .groups {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.86rem;
        font-weight: 600;
        color: var(--qx-wax);
    }

    .groups li.free {
        color: var(--qx-ink-soft);
        font-weight: 500;
    }

    .lack {
        margin: 0;
        color: var(--qx-wax);
        font-size: 0.82rem;
        font-weight: 700;
    }

    .reqs {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    .reqs li {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        gap: 0.55rem;
        align-items: center;
        font-size: 0.92rem;
        font-weight: 600;
    }

    .req-icon {
        display: grid;
        place-items: center;
        width: 1.8rem;
        height: 1.8rem;
        border-radius: 50%;
        background: rgba(42, 32, 23, 0.1);
        border: 1px solid rgba(42, 32, 23, 0.3);
        font-weight: 700;
    }

    .reqs li.bonus {
        color: var(--qx-wax);
    }

    .reqs li.random {
        font-style: italic;
        font-weight: 500;
        opacity: 0.75;
    }

    .order-foot {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem 1rem;
        padding-top: 0.55rem;
        border-top: 1px dashed rgba(42, 32, 23, 0.35);
        font-size: 0.82rem;
        color: var(--qx-ink-soft);
    }

    .order-foot span {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
    }

    .hg {
        width: 1rem;
        height: 1rem;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
    }

    .own-loot {
        display: flex;
        align-items: baseline;
        gap: 0.35rem;
        margin: -0.3rem 0 0;
        font-size: 0.78rem;
        color: var(--qx-wax);
        font-weight: 600;
    }

    .order :global(.qx-btn) {
        align-self: stretch;
        margin-top: 0.2rem;
    }

    @media (max-width: 600px) {
        .order {
            transform: none;
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .order {
            animation: none;
        }
    }
</style>
