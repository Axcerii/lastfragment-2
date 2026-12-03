<script lang="ts">
    // Expéditions, côté MJ : les missions en vignettes (une fiche par mission, à ouvrir pour la
    // modifier), puis les réglages généraux, la table de lots générale et les expéditions en cours.
    import { untrack } from "svelte";
    import { beforeNavigate } from "$app/navigation";
    import { enhance } from "$app/forms";
    import Icon from "$lib/components/ui/Icon.svelte";
    import LotsEditor from "$lib/components/quests/LotsEditor.svelte";
    import { countryEmblem, slotIcon, slotLabel } from "$lib/expeditions/look";
    import { COUNTRY_LABELS, EXPEDITION_LIMITS as L, FREQUENCIES, formatMinutes, totalSlots, type ExpeditionConfig } from "$lib/expeditions/rules";

    let { data, form } = $props();

    const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
    let config = $state<ExpeditionConfig>(untrack(() => clone(data.config)));
    let saved = $state(untrack(() => JSON.stringify(data.config)));
    let dirty = $derived(JSON.stringify(config) !== saved);
    let error = $state("");
    let message = $state("");
    let saving = $state(false);
    let filter = $state<"toutes" | "publiees" | "brouillons">("toutes");

    let published = $derived(data.missions.filter((m) => m.published));
    let shown = $derived(data.missions.filter((m) => filter === "toutes" || (filter === "publiees") === m.published));
    const frequency = (w: number) => FREQUENCIES.find((f) => f.weight === w)?.label ?? `Poids ${w}`;
    const names = $derived({
        template: (id: number) => data.templates.find((t) => t.id === id)?.name,
        set: (id: number) => data.sets.find((s) => s.id === id)?.name,
    });

    beforeNavigate(({ cancel, willUnload }) => {
        if (!dirty || saving) return;
        if (willUnload) return cancel();
        if (!confirm("Des réglages ne sont pas enregistrés. Quitter quand même ?")) cancel();
    });

    const plain = () =>
        async ({ result, update }: { result: { type: string; data?: Record<string, unknown> }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
            error = result.type === "failure" ? String(result.data?.error ?? "Action impossible.") : "";
            await update({ reset: false });
        };
</script>

<svelte:head>
    <title>Expéditions : Espace MJ</title>
</svelte:head>

<main>
    <nav class="crumbs" aria-label="Fil d’Ariane"><a href="/admin/cartes">Cartes</a> › <span>Expéditions</span></nav>

    <header class="hero">
        <span class="map" aria-hidden="true"></span>
        <div class="hero-text">
            <p class="kicker">Espace MJ</p>
            <h1>Expéditions</h1>
            <p class="lede">Écris des missions : chaque joueur en reçoit quelques-unes, tirées parmi celles que tu publies, et y envoie une équipe de cartes. Mieux elle remplit les prérequis, plus elle rentre vite et plus elle rapporte.</p>
        </div>
        <div class="hero-stats">
            <span class="badge" class:on={data.config.enabled}>{data.config.enabled ? "Ouvertes aux joueurs" : "Fermées aux joueurs"}</span>
            <div class="stats">
                <span><strong>{published.length}</strong> publiée{published.length > 1 ? "s" : ""}</span>
                <span><strong>{data.running.length}</strong> en route</span>
                <span><strong>{data.claimed}</strong> rentrée{data.claimed > 1 ? "s" : ""}</span>
            </div>
        </div>
    </header>

    {#if error}<p class="message-error" role="alert">{error}</p>{/if}
    {#if form && "renewed" in form}<p class="message-success" role="status">{form.renewed} mission{form.renewed === 1 ? "" : "s"} retirée{form.renewed === 1 ? "" : "s"} : chacun en recevra de nouvelles à sa prochaine visite.</p>{/if}
    {#if form && "examples" in form}<p class="message-success" role="status">{form.examples} missions d’exemple créées en brouillon : ouvre-les pour les adapter, puis publie-les.</p>{/if}

    <!-- ─── Missions ─── -->
    <section class="missions" aria-labelledby="missions-titre">
        <div class="section-head">
            <h2 id="missions-titre">Missions <small>{data.missions.length}</small></h2>
            {#if data.missions.length}
                <div class="chips" role="group" aria-label="Missions affichées">
                    <button type="button" class:on={filter === "toutes"} onclick={() => (filter = "toutes")}>Toutes</button>
                    <button type="button" class:on={filter === "publiees"} onclick={() => (filter = "publiees")}>Publiées · {published.length}</button>
                    <button type="button" class:on={filter === "brouillons"} onclick={() => (filter = "brouillons")}>Brouillons · {data.missions.length - published.length}</button>
                </div>
            {/if}
        </div>

        {#if data.missions.length}
            <div class="tiles">
                <form method="POST" action="?/create" class="tile-form">
                    <button class="tile new">
                        <span class="plus" aria-hidden="true">+</span>
                        <span>Nouvelle mission</span>
                        <small>Pays, équipe, prérequis, durée, butin</small>
                    </button>
                </form>
                {#each shown as m (m.id)}
                    {@const p = m.plan}
                    {@const reserved = p.groups.filter((g) => g.criteria).reduce((s, g) => s + g.count, 0)}
                    <a class="tile" class:draft={!m.published} href="/admin/cartes/expeditions/{m.id}">
                        <span class="status" class:pub={m.published}>{m.published ? "Publiée" : "Brouillon"}</span>
                        <span class="emblem"><Icon src={countryEmblem(p.country)} color="var(--qx-gold, #d2b674)" size="2.3rem" /></span>
                        <h3>{m.name}</h3>
                        <p class="where">{p.country ? COUNTRY_LABELS[p.country] : "Contrée inconnue"} · {frequency(m.weight)}</p>
                        <div class="pips" aria-label="{totalSlots(p.groups)} cartes, dont {reserved} réservées">
                            {#each p.groups as g, gi (gi)}
                                {@const look = slotIcon(g.criteria)}
                                {#each Array.from({ length: g.count }) as _, i (i)}
                                    <span class="pip" class:reserved={!!look} title={slotLabel(g.criteria, names)}>{#if look}<Icon src={look.icon} color={look.ink} size="0.8rem" />{/if}</span>
                                {/each}
                            {/each}
                        </div>
                        <ul class="facts">
                            <li><svg class="hg" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h12M6 22h12M7 2c0 5 10 7 10 10S7 17 7 22M17 2c0 5-10 7-10 10s10 5 10 10" /></svg>{formatMinutes(p.minMinutes)} – {formatMinutes(p.maxMinutes)}</li>
                            <li><Icon src="/objets/categories/Coffre.svg" color="var(--muted)" size="0.9rem" />{p.drawsMin === p.drawsMax ? p.drawsMin : `${p.drawsMin} à ${p.drawsMax}`} lot{p.drawsMax > 1 ? "s" : ""}{p.lots ? " · butin propre" : ""}</li>
                            <li><span class="dot" aria-hidden="true">✦</span>{p.objectives.length} prérequis{p.randomObjectives ? ` + ${p.randomObjectives} au hasard` : ""}</li>
                        </ul>
                    </a>
                {:else}
                    <p class="muted empty-filter">Aucune mission dans cette liste.</p>
                {/each}
            </div>
        {:else}
            <div class="empty">
                <Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold, #d2b674)" size="3.4rem" />
                <h3>Aucune mission pour l’instant</h3>
                <p class="muted">Écris ta première mission, ou pars des sept missions d’exemple (une par pays), créées en brouillon pour que tu les adaptes.</p>
                <div class="empty-actions">
                    <form method="POST" action="?/create"><button class="btn btn-accent">Écrire ma première mission</button></form>
                    <form method="POST" action="?/examples" use:enhance={plain}><button class="btn">Partir des 7 exemples</button></form>
                </div>
            </div>
        {/if}
        {#if data.missions.length && !published.length}
            <p class="hint">Aucune mission publiée : les joueurs n’en reçoivent aucune. Ouvre une mission et passe-la en « Publiée ».</p>
        {/if}
    </section>

    <div class="lower">
        <!-- ─── Réglages généraux et butin général ─── -->
        <form
            method="POST"
            action="?/save"
            class="panel settings"
            use:enhance={() => {
                saving = true;
                error = "";
                message = "";
                return async ({ result, update }) => {
                    saving = false;
                    if (result.type === "failure") {
                        error = String(result.data?.error ?? "Enregistrement impossible.");
                        return;
                    }
                    saved = JSON.stringify(config);
                    message = "Réglages enregistrés.";
                    await update({ reset: false });
                };
            }}
        >
            <input type="hidden" name="config" value={JSON.stringify(config)} />
            <h2>Réglages généraux</h2>
            <label class="switch">
                <input type="checkbox" bind:checked={config.enabled} />
                <span class="track" aria-hidden="true"><span class="knob"></span></span>
                <span><strong>Expéditions ouvertes aux joueurs</strong><br /><small class="muted">Fermées, toi seul peux en lancer, pour essayer. Les équipes en route rentrent quand même.</small></span>
            </label>
            <div class="grid">
                <label>Missions proposées à chacun <input type="number" min={L.offers[0]} max={L.offers[1]} bind:value={config.offers} /></label>
                <label>Renouvelées toutes les (heures) <input type="number" min={L.refreshHours[0]} max={L.refreshHours[1]} bind:value={config.refreshHours} /></label>
                <label>Équipes en route en même temps <input type="number" min={L.simultaneous[0]} max={L.simultaneous[1]} bind:value={config.simultaneous} /></label>
            </div>
            <p class="summary">
                Chaque joueur voit <strong>{config.offers} mission{config.offers > 1 ? "s" : ""}</strong> à la fois, tirées parmi tes {published.length} mission{published.length > 1 ? "s" : ""} publiée{published.length > 1 ? "s" : ""} et remplacées toutes les {config.refreshHours} h si elles ne sont pas choisies. Il peut avoir {config.simultaneous} équipe{config.simultaneous > 1 ? "s" : ""} en route à la fois.
            </p>

            <h2 class="sub">Butin général</h2>
            <p class="muted small">Pour les missions qui n’ont pas de butin propre. Chaque lot est tiré selon son poids, avec remise : un même lot peut sortir deux fois.</p>
            <LotsEditor bind:lots={config.lots} templates={data.templates} sets={data.sets} />

            <div class="savebar">
                <span class="state" role="status">
                    {#if error}<span class="message-error">{error}</span>{:else if saving}Enregistrement…{:else if dirty}<span class="dirty">Modifications non enregistrées</span>{:else if message}{message}{:else}Tout est enregistré{/if}
                </span>
                <button class="btn btn-accent" disabled={saving || !dirty}>Enregistrer les réglages</button>
            </div>
        </form>

        <!-- ─── En cours ─── -->
        <section class="panel running-panel" aria-labelledby="cours-titre">
            <h2 id="cours-titre">En route</h2>
            {#if data.running.length}
                <ul class="running">
                    {#each data.running as e (e.id)}
                        <li class:back={e.back}>
                            <span class="who"><strong>{e.player}</strong> · {e.name}</span>
                            <span class="muted small">{Math.round(e.score * 100)} % · {e.cards} cartes · {e.back ? "rentrée, butin pas encore récupéré" : `retour le ${new Date(e.endsAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`}</span>
                            {#if !e.back}
                                <form method="POST" action="?/finish" use:enhance={plain}>
                                    <button name="id" value={e.id} class="btn btn-small">Faire rentrer</button>
                                </form>
                            {/if}
                        </li>
                    {/each}
                </ul>
            {:else}
                <p class="muted small">Aucune équipe en route.</p>
            {/if}
            <form
                method="POST"
                action="?/renew"
                use:enhance={({ cancel }) => {
                    if (!confirm("Retirer toutes les missions proposées ? Chacun en recevra de nouvelles à sa prochaine visite.")) cancel();
                    return plain();
                }}
            >
                <button class="btn btn-small">Renouveler toutes les missions proposées</button>
            </form>
            <p class="muted small">{data.offers} mission{data.offers > 1 ? "s" : ""} proposée{data.offers > 1 ? "s" : ""} en ce moment. Utile après avoir modifié une mission : celles déjà proposées gardent l’ancienne version jusqu’à leur renouvellement.</p>
        </section>
    </div>
</main>

<style>
    main {
        width: min(1400px, 96%);
        margin: 0 auto;
        padding: 1.5rem 0 0;
        display: flex;
        flex-direction: column;
        gap: 1.2rem;
    }

    .crumbs {
        font-size: 0.75rem;
        color: var(--muted);
    }

    .crumbs a {
        color: var(--primary);
    }

    /* ─── En-tête ─── */

    .hero {
        position: relative;
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-end;
        gap: 1rem;
        padding: 1.6rem 1.6rem 1.4rem;
        border: 1px solid color-mix(in srgb, #d2b674 35%, var(--border));
        border-radius: var(--radius);
        background: linear-gradient(135deg, #1d1a15, #120f0b);
        overflow: hidden;
    }

    .map {
        position: absolute;
        inset: 0;
        background: #d2b674;
        mask: url("/flux/carte.webp") center / cover no-repeat;
        opacity: 0.09;
        pointer-events: none;
    }

    .hero-text,
    .hero-stats {
        position: relative;
    }

    .kicker {
        margin: 0;
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.2em;
        text-transform: uppercase;
        color: #d2b674;
    }

    h1 {
        margin: 0.1rem 0 0.3rem;
        font-size: 2.4rem;
    }

    .lede {
        margin: 0;
        max-width: 70ch;
        font-size: 0.9rem;
        color: var(--muted);
    }

    .hero-stats {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 0.6rem;
    }

    .badge {
        padding: 0.25rem 0.75rem;
        border-radius: 999px;
        border: 1px solid var(--border);
        font-size: 0.75rem;
        color: var(--muted);
    }

    .badge.on {
        border-color: color-mix(in srgb, var(--players) 60%, transparent);
        background: var(--players-soft);
        color: var(--foreground);
    }

    .stats {
        display: flex;
        gap: 1.1rem;
        font-size: 0.82rem;
        color: var(--muted);
    }

    .stats strong {
        color: var(--foreground);
        font-size: 1.3rem;
    }

    /* ─── Missions ─── */

    .section-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 0.6rem;
        margin-bottom: 0.8rem;
    }

    h2 {
        margin: 0;
        font-size: 1.35rem;
        color: var(--accent);
    }

    h2 small {
        font-size: 0.8rem;
        color: var(--muted);
        font-weight: 400;
    }

    .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem;
    }

    .chips button {
        padding: 0.3rem 0.8rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: none;
        color: var(--muted);
        font-size: 0.8rem;
        cursor: pointer;
    }

    .chips button.on {
        border-color: var(--accent);
        color: var(--foreground);
        background: color-mix(in srgb, var(--accent) 14%, transparent);
    }

    .tiles {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 15.5rem), 1fr));
        gap: 0.9rem;
    }

    .tile-form {
        display: contents;
    }

    .tile {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.35rem;
        padding: 1.1rem 0.9rem 0.9rem;
        border: 1px solid color-mix(in srgb, #d2b674 30%, var(--border));
        border-radius: var(--radius);
        background: linear-gradient(180deg, #221e18, #17140f);
        color: var(--foreground);
        text-align: center;
        text-decoration: none;
        transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
    }

    .tile:hover,
    .tile:focus-visible {
        transform: translateY(-3px);
        border-color: #d2b674;
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45), 0 0 18px rgba(210, 182, 116, 0.15);
    }

    .tile.draft {
        background: linear-gradient(180deg, #1b1a19, #141312);
        border-style: dashed;
    }

    .tile.new {
        justify-content: center;
        min-height: 15rem;
        border: 2px dashed color-mix(in srgb, var(--accent) 50%, var(--border));
        background: none;
        font: inherit;
        font-size: 1.05rem;
        cursor: pointer;
    }

    .tile.new small {
        color: var(--muted);
        font-size: 0.75rem;
    }

    .plus {
        display: grid;
        place-items: center;
        width: 3rem;
        height: 3rem;
        border-radius: 50%;
        background: color-mix(in srgb, var(--accent) 18%, transparent);
        color: var(--accent);
        font-size: 1.8rem;
        line-height: 1;
    }

    .status {
        position: absolute;
        top: 0.55rem;
        right: 0.55rem;
        padding: 0.1rem 0.5rem;
        border-radius: 999px;
        border: 1px solid var(--border);
        font-size: 0.65rem;
        color: var(--muted);
    }

    .status.pub {
        border-color: color-mix(in srgb, var(--players) 60%, transparent);
        background: var(--players-soft);
        color: var(--foreground);
    }

    .emblem {
        display: grid;
        place-items: center;
        width: 3.6rem;
        height: 3.6rem;
        border-radius: 50%;
        border: 1px solid color-mix(in srgb, #d2b674 45%, transparent);
        background: radial-gradient(circle, rgba(210, 182, 116, 0.12), transparent 70%);
    }

    .tile h3 {
        margin: 0.15rem 0 0;
        font-size: 1.15rem;
        line-height: 1.15;
        overflow-wrap: anywhere;
    }

    .where {
        margin: 0;
        font-size: 0.75rem;
        color: var(--muted);
    }

    .pips {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.25rem;
        margin: 0.25rem 0;
    }

    .pip {
        display: grid;
        place-items: center;
        width: 1.15rem;
        height: 1.5rem;
        border-radius: 2px;
        border: 1px dashed color-mix(in srgb, var(--muted) 60%, transparent);
    }

    .pip.reserved {
        border-style: solid;
        border-color: var(--accent);
        background: color-mix(in srgb, var(--accent) 14%, transparent);
    }

    .facts {
        list-style: none;
        margin: 0;
        padding: 0.45rem 0 0;
        width: 100%;
        border-top: 1px solid var(--border);
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.76rem;
        color: var(--muted);
    }

    .facts li {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.35rem;
    }

    .hg {
        width: 0.9rem;
        height: 0.9rem;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
    }

    .dot {
        color: #d2b674;
    }

    .empty-filter {
        align-self: center;
    }

    .empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.6rem;
        padding: 2.4rem 1rem;
        border: 2px dashed var(--border);
        border-radius: var(--radius);
        text-align: center;
    }

    .empty h3 {
        margin: 0;
        font-size: 1.3rem;
    }

    .empty p {
        max-width: 55ch;
        margin: 0;
    }

    .empty-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.5rem;
    }

    .hint {
        margin: 0.8rem 0 0;
        padding: 0.55rem 0.75rem;
        border-left: 3px solid var(--secondary);
        background: rgba(255, 255, 255, 0.03);
        font-size: 0.85rem;
    }

    /* ─── Réglages, en route ─── */

    .lower {
        display: grid;
        grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
        gap: 1.2rem;
        align-items: start;
    }

    .panel {
        display: flex;
        flex-direction: column;
        gap: 0.7rem;
    }

    h2.sub {
        margin-top: 0.8rem;
    }

    .switch {
        display: flex;
        align-items: flex-start;
        gap: 0.7rem;
        cursor: pointer;
        font-size: 0.9rem;
    }

    .switch input {
        position: absolute;
        opacity: 0;
        width: 1px;
        height: 1px;
    }

    .track {
        flex: none;
        position: relative;
        width: 2.8rem;
        height: 1.55rem;
        margin-top: 0.1rem;
        border-radius: 999px;
        background: var(--border);
        transition: background 0.2s ease;
    }

    .knob {
        position: absolute;
        top: 0.18rem;
        left: 0.2rem;
        width: 1.2rem;
        height: 1.2rem;
        border-radius: 50%;
        background: var(--foreground);
        transition: transform 0.2s ease;
    }

    .switch input:checked + .track {
        background: var(--players);
    }

    .switch input:checked + .track .knob {
        transform: translateX(1.2rem);
    }

    .switch input:focus-visible + .track {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
    }

    .grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.5rem 0.8rem;
    }

    .grid label {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.75rem;
        color: var(--muted);
    }

    input[type="number"] {
        height: 36px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    .small {
        font-size: 0.75rem;
        margin: 0;
    }

    .summary {
        margin: 0;
        font-size: 0.85rem;
        padding: 0.55rem 0.75rem;
        border-left: 3px solid var(--accent);
        background: rgba(255, 255, 255, 0.03);
    }

    .running {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .running li {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        padding: 0.5rem 0.6rem;
        border-left: 3px solid var(--players);
        background: var(--players-soft);
    }

    .running li.back {
        border-left-color: #d2b674;
    }

    .running li .btn {
        align-self: flex-start;
    }

    .who {
        font-size: 0.9rem;
    }

    .savebar {
        position: sticky;
        bottom: 0;
        z-index: 20;
        display: flex;
        justify-content: flex-end;
        align-items: center;
        gap: 1rem;
        padding: 0.7rem 0 calc(0.7rem + env(safe-area-inset-bottom));
        background: linear-gradient(to bottom, transparent, var(--background) 35%);
    }

    .state {
        font-size: 0.85rem;
        color: var(--muted);
    }

    .dirty {
        color: var(--secondary);
    }

    @media (max-width: 1000px) {
        .lower {
            grid-template-columns: minmax(0, 1fr);
        }
    }

    @media (max-width: 600px) {
        .hero {
            padding: 1.2rem 1rem;
        }

        h1 {
            font-size: 1.9rem;
        }

        .hero-stats {
            align-items: flex-start;
        }

        .grid {
            grid-template-columns: minmax(0, 1fr);
        }
    }
</style>
