<script lang="ts">
    // Éditeur d'une mission d'expédition. Pensé pour l'ordinateur : la fiche à gauche, en cinq
    // étapes (le lieu, l'équipe, les prérequis, la durée et le butin, la fréquence), l'aperçu du
    // joueur à droite, mis à jour en direct. Sur téléphone, l'aperçu passe dans un onglet.
    //
    // Rien ne se perd : une copie du travail en cours reste dans le navigateur jusqu'à
    // l'enregistrement, et quitter une page modifiée demande confirmation.
    import { untrack } from "svelte";
    import { beforeNavigate } from "$app/navigation";
    import { enhance } from "$app/forms";
    import CriteriaEditor from "$lib/components/cards/creator/CriteriaEditor.svelte";
    import ImageInput from "$lib/components/cards/creator/ImageInput.svelte";
    import Icon from "$lib/components/ui/Icon.svelte";
    import LotsEditor from "$lib/components/quests/LotsEditor.svelte";
    import MarkupTextarea from "$lib/components/quests/MarkupTextarea.svelte";
    import MissionOrder from "$lib/components/quests/MissionOrder.svelte";
    import { emptyCriteria, type CardCriteria } from "$lib/cards/criteria";
    import { countryEmblem, lineageInk, slotLabel } from "$lib/expeditions/look";
    import {
        COUNTRIES,
        COUNTRY_LABELS,
        EXPEDITION_LIMITS as L,
        FREQUENCIES,
        drawsFor,
        formatMinutes,
        lotChances,
        minutesFor,
        totalSlots,
        type Country,
        type Lot,
        type Mission,
        type MissionPlan,
    } from "$lib/expeditions/rules";
    import { DRAGONS, type Dragon } from "$lib/game/labels";

    let { data } = $props();

    // ─── La fiche en cours d'écriture ───
    type Line = CardCriteria & { count: number };
    type Group = { reserved: boolean; line: Line };
    type Goal = { line: Line; points: number };
    type Draft = {
        name: string;
        published: boolean;
        weight: number;
        country: Country | null;
        text: string;
        image: string | null;
        groups: Group[];
        goals: Goal[];
        randomObjectives: number;
        bonus: "aucun" | "hasard" | Dragon;
        bonusPoints: number;
        minMinutes: number;
        maxMinutes: number;
        drawsMin: number;
        drawsMax: number;
        ownLots: boolean;
        lots: Lot[];
    };

    const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
    const strip = ({ count: _count, ...criteria }: Line): CardCriteria => criteria;

    function fromRecord(): Draft {
        const m = data.mission;
        const p = m.plan;
        return clone({
            name: m.name,
            published: m.published,
            weight: m.weight,
            country: p.country,
            text: p.text,
            image: p.image,
            groups: p.groups.map((g) => ({ reserved: !!g.criteria, line: { ...(g.criteria ?? emptyCriteria()), count: g.count } })),
            goals: p.objectives.map((o) => ({ line: { ...o.criteria, count: o.count }, points: o.points })),
            randomObjectives: p.randomObjectives,
            bonus: p.bonus ? p.bonus.lineage : "aucun",
            bonusPoints: p.bonus?.points ?? 5,
            minMinutes: p.minMinutes,
            maxMinutes: p.maxMinutes,
            drawsMin: p.drawsMin,
            drawsMax: p.drawsMax,
            ownLots: !!p.lots,
            lots: p.lots ?? [],
        });
    }

    function planOf(d: Draft): MissionPlan {
        return {
            country: d.country,
            text: d.text,
            image: d.image,
            groups: d.groups.map((g) => ({ count: g.line.count, criteria: g.reserved ? strip(g.line) : null })),
            objectives: d.goals.map((o) => ({ criteria: strip(o.line), count: o.line.count, points: o.points })),
            randomObjectives: d.randomObjectives,
            bonus: d.bonus === "aucun" ? null : { lineage: d.bonus, points: d.bonusPoints },
            minMinutes: d.minMinutes,
            maxMinutes: d.maxMinutes,
            drawsMin: d.drawsMin,
            drawsMax: d.drawsMax,
            lots: d.ownLots ? d.lots : null,
        };
    }

    const payloadOf = (d: Draft) => JSON.stringify({ name: d.name, published: d.published, weight: d.weight, plan: planOf(d) });

    let draft = $state<Draft>(untrack(fromRecord));
    let saved = $state(untrack(() => payloadOf(fromRecord())));
    let current = $derived(payloadOf(draft));
    let dirty = $derived(current !== saved);
    let savedAt = $state<string | null>(null);
    let error = $state("");
    let saving = $state(false);
    let tab = $state<"ecrire" | "apercu">("ecrire");
    let formEl: HTMLFormElement | undefined = $state();

    // ─── Copie de secours dans le navigateur ───
    const KEY = untrack(() => `expedition-mission-${data.mission.id}`);
    let restorable = $state<{ at: string; draft: Draft } | null>(null);

    $effect(() => {
        try {
            const raw = localStorage.getItem(KEY);
            if (!raw) return;
            const stored = JSON.parse(raw) as { at: string; draft: Draft };
            if (payloadOf(stored.draft) !== untrack(() => saved) && stored.at > untrack(() => data.mission.updatedAt)) restorable = stored;
            else localStorage.removeItem(KEY);
        } catch {
            /* stockage indisponible */
        }
    });

    $effect(() => {
        const value = JSON.stringify(draft);
        if (!dirty) return;
        const timer = setTimeout(() => {
            try {
                localStorage.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), draft: JSON.parse(value) }));
            } catch {
                /* stockage plein ou bloqué : l'alerte avant de quitter reste */
            }
        }, 800);
        return () => clearTimeout(timer);
    });

    function restore() {
        if (!restorable) return;
        draft = clone(restorable.draft);
        restorable = null;
    }

    function forget() {
        restorable = null;
        try {
            localStorage.removeItem(KEY);
        } catch {
            /* rien */
        }
    }

    beforeNavigate(({ cancel, willUnload }) => {
        if (!dirty || saving) return;
        if (willUnload) {
            cancel();
            return;
        }
        if (!confirm("Des modifications ne sont pas enregistrées. Quitter quand même ?")) cancel();
    });

    function keydown(e: KeyboardEvent) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            if (!saving) formEl?.requestSubmit();
        }
    }

    // ─── Équipe ───
    let slots = $derived(totalSlots(draft.groups.map((g) => ({ count: Number(g.line.count) || 0, criteria: null }))));
    const PALETTE = ["#e5b8cc", "#8fc1e3", "#b9d98a", "#e3c27f", "#c4a3e8", "#e39a8f"];
    let strip_ = $derived(
        draft.groups.flatMap((g, gi) =>
            Array.from({ length: Math.max(0, Number(g.line.count) || 0) }, () => ({
                gi,
                reserved: g.reserved,
                label: !g.reserved ? "Libre" : hasCriteria(g.line) ? slotLabel(strip(g.line), names) : "Réservée : à préciser",
            })),
        ),
    );
    const groupStart = (gi: number) => draft.groups.slice(0, gi).reduce((s, g) => s + (Number(g.line.count) || 0), 0) + 1;
    const hasCriteria = (line: Line) => slotLabel(strip(line)) !== "Libre";

    /**
     * Des places réservées viennent en tête (« places 1 à 3 : Chasseur ») et sont prises sur les
     * places libres quand il y en a assez : l'équipe garde sa taille. Des places libres vont à la fin.
     */
    function addGroup(reserved: boolean) {
        const want = reserved ? 2 : 1;
        const free = draft.groups.findLast((g) => !g.reserved);
        const taken = reserved && free && (Number(free.line.count) || 0) > want;
        const count = taken ? want : Math.min(want, Math.max(1, L.slots[1] - slots));
        if (taken && free) free.line.count = (Number(free.line.count) || 0) - count;
        const group = { reserved, line: { ...emptyCriteria(), count } };
        if (!reserved) return void draft.groups.push(group);
        const at = draft.groups.findIndex((g) => !g.reserved);
        draft.groups.splice(at < 0 ? draft.groups.length : at, 0, group);
    }

    function step(g: Group, delta: number) {
        g.line.count = Math.min(L.slots[1], Math.max(1, (Number(g.line.count) || 1) + delta));
    }

    // ─── Durées saisies en heures (décimales permises), gardées en minutes ───
    const hours = (m: number) => Math.round((m / 60) * 100) / 100;
    function setHours(key: "minMinutes" | "maxMinutes", v: string) {
        const n = Number(v.replace(",", "."));
        if (Number.isFinite(n) && n > 0) draft[key] = Math.min(L.minutes[1], Math.max(1, Math.round(n * 60)));
    }

    // ─── Aperçu ───
    let names = $derived({
        template: (id: number) => data.templates.find((t) => t.id === id)?.name,
        set: (id: number) => data.sets.find((s) => s.id === id)?.name,
    });
    let plan = $derived(planOf(draft));
    let preview = $derived<Mission>({
        missionId: data.mission.id,
        name: draft.name,
        text: plan.text,
        image: plan.image,
        country: plan.country,
        slots: totalSlots(plan.groups),
        groups: plan.groups,
        objectives: plan.objectives,
        bonus: plan.bonus && plan.bonus.lineage !== "hasard" ? { lineage: plan.bonus.lineage, points: plan.bonus.points } : null,
        minMinutes: Math.min(plan.minMinutes, plan.maxMinutes),
        maxMinutes: Math.max(plan.minMinutes, plan.maxMinutes),
        drawsMin: Math.min(plan.drawsMin, plan.drawsMax),
        drawsMax: Math.max(plan.drawsMin, plan.drawsMax),
        lots: null,
    });
    let pending = $derived({ objectives: draft.randomObjectives, bonus: draft.bonus === "hasard" });
    let previewLots = $derived(draft.ownLots && draft.lots.length ? lotChances(draft.lots) : null);
    let lineages = $derived(Object.keys(data.catalog.lineages).length);

    let chance = $derived.by(() => {
        const total = data.otherWeights.reduce((s, w) => s + w, 0) + draft.weight;
        return total ? draft.weight / total : 0;
    });
</script>

<svelte:window onkeydown={keydown} />

<svelte:head>
    <title>{draft.name || "Mission"} · Expéditions : Espace MJ</title>
</svelte:head>

<main>
    <nav class="crumbs" aria-label="Fil d’Ariane">
        <a href="/admin/cartes">Cartes</a> › <a href="/admin/cartes/expeditions">Expéditions</a> › <span>{draft.name || "Mission"}</span>
    </nav>

    <header class="head">
        <label class="title">
            <span class="kicker">Mission d’expédition</span>
            <input bind:value={draft.name} maxlength={L.name} placeholder="Chasse aux ours" aria-label="Nom de la mission" />
        </label>
        <div class="actions">
            <div class="publish" role="group" aria-label="Publication">
                <button type="button" class:on={!draft.published} aria-pressed={!draft.published} onclick={() => (draft.published = false)}>Brouillon</button>
                <button type="button" class:on={draft.published} class="pub" aria-pressed={draft.published} onclick={() => (draft.published = true)}>Publiée</button>
            </div>
            <form method="POST" action="?/duplicate">
                <button class="btn btn-small" disabled={dirty} title={dirty ? "Enregistre d’abord" : "Créer une copie en brouillon"}>Dupliquer</button>
            </form>
            <form
                method="POST"
                action="?/delete"
                use:enhance={({ cancel }) => {
                    if (!confirm(`Supprimer « ${draft.name} » ? Les équipes déjà parties rentreront normalement.`)) return cancel();
                    saving = true;
                    forget();
                }}
            >
                <button class="btn btn-small btn-danger">Supprimer</button>
            </form>
        </div>
    </header>

    <p class="live muted">
        {draft.published ? "Publiée : tirée pour les joueurs." : "Brouillon : toi seul la vois, elle n’est tirée pour personne."}
        {#if data.offered}Proposée en ce moment à {data.offered} joueur{data.offered > 1 ? "s" : ""} (ancienne version jusqu’au renouvellement).{/if}
        {#if data.running}{data.running} équipe{data.running > 1 ? "s" : ""} en route sur cette mission.{/if}
    </p>

    {#if restorable}
        <div class="restore" role="status">
            Une version non enregistrée de cette mission est restée dans ton navigateur ({new Date(restorable.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}).
            <button type="button" class="btn btn-small btn-accent" onclick={restore}>La reprendre</button>
            <button type="button" class="btn btn-small" onclick={forget}>L’oublier</button>
        </div>
    {/if}

    <div class="tabs" role="tablist" aria-label="Affichage">
        <button type="button" role="tab" aria-selected={tab === "ecrire"} class:on={tab === "ecrire"} onclick={() => (tab = "ecrire")}>Écrire</button>
        <button type="button" role="tab" aria-selected={tab === "apercu"} class:on={tab === "apercu"} onclick={() => (tab = "apercu")}>Aperçu joueur</button>
    </div>

    <div class="layout">
        <div class="sheet" class:hidden={tab !== "ecrire"}>
            <!-- 1. Le lieu -->
            <section class="card">
                <h2><span class="num">1</span> Le lieu</h2>
                <p class="label">Pays de la mission <small>(son emblème sur l’ordre de mission)</small></p>
                <div class="countries">
                    {#each COUNTRIES as c (c)}
                        <button type="button" class="country" class:on={draft.country === c} aria-pressed={draft.country === c} onclick={() => (draft.country = c)}>
                            <Icon src={countryEmblem(c)} color={draft.country === c ? "#d2b674" : "var(--muted)"} size="2rem" />
                            <span>{COUNTRY_LABELS[c]}</span>
                        </button>
                    {/each}
                    <button type="button" class="country" class:on={draft.country === null} aria-pressed={draft.country === null} onclick={() => (draft.country = null)}>
                        <Icon src={countryEmblem(null)} color={draft.country === null ? "#d2b674" : "var(--muted)"} size="2rem" />
                        <span>Contrée inconnue</span>
                    </button>
                </div>
                <MarkupTextarea bind:value={draft.text} max={L.text} label="Texte de la mission" placeholder="Un ours énorme terrorise les bûcherons du col…" minRows={3} />
                <ImageInput name="image" bind:value={draft.image} label="Illustration (facultative)" />
            </section>

            <!-- 2. L'équipe -->
            <section class="card">
                <h2><span class="num">2</span> L’équipe <small>{slots} carte{slots > 1 ? "s" : ""}</small></h2>
                <p class="muted small">Découpe l’équipe en places : libres (n’importe quelle carte) ou réservées à certaines cartes, par exemple « 3 places : Métier : Chasseur ». Le joueur doit remplir toutes les places pour partir.</p>
                <div class="slot-strip" aria-label="Places de l’équipe">
                    {#each strip_ as s, i (i)}
                        <span class="slot" class:reserved={s.reserved} style="--c: {PALETTE[s.gi % PALETTE.length]}" title={s.label}>
                            <b>{i + 1}</b>
                            <small>{s.label}</small>
                        </span>
                    {/each}
                </div>
                {#if slots > L.slots[1]}<p class="warn">Une équipe compte {L.slots[1]} cartes au plus : retire des places.</p>{/if}

                {#each draft.groups as g, gi (gi)}
                    {@const from = groupStart(gi)}
                    {@const to = from + (Number(g.line.count) || 1) - 1}
                    <div class="group" style="--c: {PALETTE[gi % PALETTE.length]}">
                        <div class="group-head">
                            <span class="swatch" aria-hidden="true"></span>
                            <strong>{from === to ? `Place ${from}` : `Places ${from} à ${to}`}</strong>
                            <div class="seg" role="group" aria-label="Sorte de places">
                                <button type="button" class:on={!g.reserved} aria-pressed={!g.reserved} onclick={() => (g.reserved = false)}>Libres</button>
                                <button type="button" class:on={g.reserved} aria-pressed={g.reserved} onclick={() => (g.reserved = true)}>Réservées</button>
                            </div>
                            {#if !g.reserved}
                                <div class="stepper">
                                    <button type="button" onclick={() => step(g, -1)} aria-label="Une place de moins">−</button>
                                    <span>{g.line.count}</span>
                                    <button type="button" onclick={() => step(g, 1)} aria-label="Une place de plus">+</button>
                                </div>
                            {/if}
                            {#if draft.groups.length > 1}
                                <button type="button" class="btn btn-small btn-danger" onclick={() => draft.groups.splice(gi, 1)} aria-label="Retirer ces places">✕</button>
                            {/if}
                        </div>
                        {#if g.reserved}
                            <CriteriaEditor bind:line={g.line} countKey="count" countMax={L.slots[1]} countLabel="réservées à :" templates={data.templates} sets={data.sets} facts={data.facts} />
                            {#if !hasCriteria(g.line)}<p class="warn small">Choisis au moins un critère (une ligne du verso comme « Métier : Chasseur », une lignée, un type…), sinon ces places restent libres.</p>{/if}
                        {/if}
                    </div>
                {/each}
                {#if draft.groups.length < L.groups}
                    <div class="row-actions">
                        <button type="button" class="add" onclick={() => addGroup(true)}>+ Des places réservées</button>
                        <button type="button" class="add" onclick={() => addGroup(false)}>+ Des places libres</button>
                    </div>
                {/if}
            </section>

            <!-- 3. Les prérequis -->
            <section class="card">
                <h2><span class="num">3</span> Les prérequis</h2>
                <p class="muted small">Chaque prérequis rempli rapporte ses points ; il compte toutes les cartes de l’équipe, places réservées comprises. Plus l’équipe marque de points, plus elle rentre vite et plus elle rapporte.</p>
                {#each draft.goals as o, oi (oi)}
                    <div class="goal">
                        <CriteriaEditor bind:line={o.line} countKey="count" countMax={Math.max(1, slots)} countLabel="dans l’équipe" templates={data.templates} sets={data.sets} facts={data.facts} onremove={() => draft.goals.splice(oi, 1)} />
                        <label class="points">Points <input type="number" min={L.points[0]} max={L.points[1]} bind:value={o.points} /></label>
                    </div>
                {/each}
                {#if draft.goals.length < L.objectives}
                    <button type="button" class="add" onclick={() => draft.goals.push({ line: { ...emptyCriteria(), count: 1 }, points: 10 })}>+ Un prérequis</button>
                {/if}

                <p class="label">Prérequis tirés au hasard en plus <small>(différents pour chaque joueur)</small></p>
                <div class="chips" role="group" aria-label="Prérequis au hasard">
                    {#each Array.from({ length: L.randomObjectives[1] + 1 }) as _, n (n)}
                        <button type="button" class:on={draft.randomObjectives === n} aria-pressed={draft.randomObjectives === n} onclick={() => (draft.randomObjectives = n)}>{n === 0 ? "Aucun" : n}</button>
                    {/each}
                </div>
                <p class="muted small">Lignée, type, rareté ou usure, seulement parmi les cartes déjà sorties des boosters ({lineages} lignée{lineages > 1 ? "s" : ""} connue{lineages > 1 ? "s" : ""}) : rien n’est dévoilé.</p>

                <p class="label">Élément mis en avant <small>(des points pour chaque carte de cette lignée)</small></p>
                <div class="chips elements" role="group" aria-label="Élément mis en avant">
                    <button type="button" class:on={draft.bonus === "aucun"} aria-pressed={draft.bonus === "aucun"} onclick={() => (draft.bonus = "aucun")}>Aucun</button>
                    <button type="button" class:on={draft.bonus === "hasard"} aria-pressed={draft.bonus === "hasard"} onclick={() => (draft.bonus = "hasard")}>Au hasard</button>
                    {#each DRAGONS as d (d)}
                        <button type="button" class="dragon" class:on={draft.bonus === d} aria-pressed={draft.bonus === d} onclick={() => (draft.bonus = d)} title={d}>
                            <Icon src="/dragons/normal/{d}.svg" color={lineageInk(d)} size="1.1rem" />{d}
                        </button>
                    {/each}
                </div>
                {#if draft.bonus !== "aucun"}
                    <label class="inline">Points par carte <input type="number" min={L.bonusPoints[0]} max={L.bonusPoints[1]} bind:value={draft.bonusPoints} /></label>
                {/if}
            </section>

            <!-- 4. Durée et butin -->
            <section class="card">
                <h2><span class="num">4</span> Durée et butin</h2>
                <div class="grid">
                    <label>Durée d’une équipe parfaite (h) <input type="text" inputmode="decimal" value={hours(draft.minMinutes)} onchange={(e) => setHours("minMinutes", e.currentTarget.value)} /></label>
                    <label>Durée si rien n’est rempli (h) <input type="text" inputmode="decimal" value={hours(draft.maxMinutes)} onchange={(e) => setHours("maxMinutes", e.currentTarget.value)} /></label>
                    <label>Lots tirés à 0 % <input type="number" min={L.draws[0]} max={L.draws[1]} bind:value={draft.drawsMin} /></label>
                    <label>Lots tirés à 100 % <input type="number" min={L.draws[0]} max={L.draws[1]} bind:value={draft.drawsMax} /></label>
                </div>
                <table class="sim">
                    <caption>Selon le score de l’équipe</caption>
                    <thead><tr><th scope="col">Score</th><th scope="col">Durée</th><th scope="col">Lots</th></tr></thead>
                    <tbody>
                        {#each [0, 0.5, 1] as r (r)}
                            <tr>
                                <th scope="row">{Math.round(r * 100)} %</th>
                                <td>{formatMinutes(minutesFor(preview, r))}</td>
                                <td>{drawsFor(preview, r)}</td>
                            </tr>
                        {/each}
                    </tbody>
                </table>

                <p class="label">Butin</p>
                <div class="seg big" role="group" aria-label="Butin">
                    <button type="button" class:on={!draft.ownLots} aria-pressed={!draft.ownLots} onclick={() => (draft.ownLots = false)}>Table générale</button>
                    <button type="button" class:on={draft.ownLots} aria-pressed={draft.ownLots} onclick={() => (draft.ownLots = true)}>Butin propre à cette mission</button>
                </div>
                {#if draft.ownLots}
                    <LotsEditor bind:lots={draft.lots} templates={data.templates} sets={data.sets} />
                {:else}
                    <p class="muted small">
                        {data.generalLots.length ? data.generalLots.map((l) => l.name).join(" · ") : "La table générale est vide."}
                        <a href="/admin/cartes/expeditions">Modifier la table générale</a>
                    </p>
                {/if}
            </section>

            <!-- 5. Fréquence -->
            <section class="card">
                <h2><span class="num">5</span> Fréquence</h2>
                <div class="chips" role="group" aria-label="Fréquence">
                    {#each FREQUENCIES as f (f.weight)}
                        <button type="button" class:on={draft.weight === f.weight} aria-pressed={draft.weight === f.weight} onclick={() => (draft.weight = f.weight)}>{f.label}</button>
                    {/each}
                </div>
                <p class="muted small">
                    {draft.published ? "Elle sort" : "Publiée, elle sortirait"} dans environ {Math.round(chance * 100)} % des tirages, parmi {data.otherWeights.length + 1} mission{data.otherWeights.length ? "s" : ""} publiée{data.otherWeights.length ? "s" : ""}. Un joueur ne reçoit jamais deux fois la même mission en même temps, s’il y en a assez.
                </p>
            </section>
        </div>

        <aside class="preview" class:hidden={tab !== "apercu"} aria-label="Aperçu joueur">
            <p class="preview-title">Aperçu joueur</p>
            <MissionOrder mission={preview} lots={previewLots} {names} {pending} still>
                <span class="fake-btn qx-btn" aria-hidden="true">Former l’équipe</span>
            </MissionOrder>
            {#if pending.objectives || pending.bonus}<p class="muted small">Les « ? » sont tirés au hasard pour chaque joueur, au moment où la mission lui est proposée.</p>{/if}
        </aside>
    </div>

    <form
        method="POST"
        action="?/save"
        bind:this={formEl}
        class="savebar"
        use:enhance={() => {
            saving = true;
            error = "";
            const sent = current;
            return async ({ result, update }) => {
                saving = false;
                if (result.type === "failure") {
                    error = String(result.data?.error ?? "Enregistrement impossible.");
                    return;
                }
                if (result.type === "success") {
                    saved = sent;
                    savedAt = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
                    forget();
                }
                await update({ reset: false, invalidateAll: true });
            };
        }}
    >
        <input type="hidden" name="mission" value={current} />
        <span class="state" role="status">
            {#if error}<span class="message-error">{error}</span>{:else if saving}Enregistrement…{:else if dirty}<span class="dirty">Modifications non enregistrées</span>{:else if savedAt}Enregistré à {savedAt}{:else}Tout est enregistré{/if}
        </span>
        <button class="btn btn-accent" disabled={saving || !dirty}>Enregistrer <kbd>Ctrl S</kbd></button>
    </form>
</main>

<style>
    main {
        width: min(1400px, 96%);
        margin: 0 auto;
        padding: 1.5rem 0 0;
        display: flex;
        flex-direction: column;
        gap: 0.9rem;
    }

    .crumbs {
        font-size: 0.75rem;
        color: var(--muted);
    }

    .crumbs a {
        color: var(--primary);
    }

    .head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-end;
        gap: 1rem;
    }

    .title {
        flex: 1 1 22rem;
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
    }

    .kicker {
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.2em;
        text-transform: uppercase;
        color: #d2b674;
    }

    .title input {
        height: auto;
        padding: 0.2rem 0.4rem;
        font-family: var(--titleFont);
        font-size: 2rem;
        background: transparent;
        border: 1px solid transparent;
        border-bottom-color: var(--border);
    }

    .title input:hover,
    .title input:focus {
        border-color: var(--border);
    }

    .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
    }

    .publish,
    .seg {
        display: inline-flex;
        border: 1px solid var(--border);
        border-radius: 999px;
        overflow: hidden;
    }

    .publish button,
    .seg button {
        padding: 0.35rem 0.9rem;
        border: none;
        background: none;
        color: var(--muted);
        font-size: 0.82rem;
        cursor: pointer;
    }

    .publish button.on {
        background: color-mix(in srgb, var(--muted) 22%, transparent);
        color: var(--foreground);
    }

    .publish button.pub.on {
        background: var(--players);
        color: var(--background);
        font-weight: 700;
    }

    .seg button.on {
        background: color-mix(in srgb, var(--accent) 22%, transparent);
        color: var(--foreground);
    }

    .seg.big button {
        padding: 0.45rem 1rem;
        font-size: 0.85rem;
    }

    .live {
        margin: -0.4rem 0 0;
        font-size: 0.8rem;
    }

    .restore {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
        padding: 0.6rem 0.8rem;
        border-left: 3px solid var(--secondary);
        background: rgba(255, 255, 255, 0.04);
        font-size: 0.85rem;
    }

    .tabs {
        display: none;
    }

    .layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(19rem, 25rem);
        gap: 1.4rem;
        align-items: start;
    }

    .sheet {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .card {
        display: flex;
        flex-direction: column;
        gap: 0.65rem;
        padding: 1rem 1.1rem 1.1rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: rgba(255, 255, 255, 0.02);
    }

    h2 {
        display: flex;
        align-items: center;
        gap: 0.55rem;
        margin: 0;
        font-size: 1.25rem;
        color: var(--accent);
    }

    h2 small {
        margin-left: auto;
        font-size: 0.8rem;
        font-weight: 400;
        color: var(--muted);
    }

    .num {
        display: grid;
        place-items: center;
        width: 1.7rem;
        height: 1.7rem;
        border-radius: 50%;
        background: linear-gradient(180deg, #e8d29a, #b58f45);
        color: #2a2017;
        font-size: 0.9rem;
        font-weight: 700;
    }

    .label {
        margin: 0.3rem 0 0;
        font-size: 0.85rem;
        font-weight: 600;
    }

    .label small {
        font-weight: 400;
        color: var(--muted);
    }

    .small {
        margin: 0;
        font-size: 0.75rem;
    }

    .warn {
        margin: 0;
        color: var(--secondary);
        font-size: 0.82rem;
    }

    /* Pays */
    .countries {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(6.2rem, 1fr));
        gap: 0.45rem;
    }

    .country {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.3rem;
        padding: 0.6rem 0.3rem 0.5rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: none;
        color: var(--muted);
        font-size: 0.78rem;
        cursor: pointer;
        transition: border-color 0.15s ease, background 0.15s ease;
    }

    .country:hover {
        border-color: color-mix(in srgb, #d2b674 60%, var(--border));
    }

    .country.on {
        border-color: #d2b674;
        background: radial-gradient(circle at 50% 30%, rgba(210, 182, 116, 0.18), transparent 70%);
        color: var(--foreground);
        font-weight: 600;
    }

    /* Équipe */
    .slot-strip {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        padding: 0.6rem;
        border-radius: var(--radius);
        background: rgba(0, 0, 0, 0.25);
    }

    .slot {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        width: 4.6rem;
        height: 6.2rem;
        padding: 0.35rem;
        border: 1.5px dashed color-mix(in srgb, var(--muted) 70%, transparent);
        border-radius: 6px;
        font-size: 0.68rem;
        color: var(--muted);
    }

    .slot b {
        font-size: 0.95rem;
        color: var(--foreground);
    }

    .slot small {
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 3;
        line-clamp: 3;
        -webkit-box-orient: vertical;
        line-height: 1.15;
    }

    .slot.reserved {
        border-style: solid;
        border-color: var(--c);
        background: color-mix(in srgb, var(--c) 14%, transparent);
        color: var(--foreground);
    }

    .group {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        padding: 0.6rem 0.7rem;
        border-left: 3px solid var(--c);
        border-radius: 0 var(--radius) var(--radius) 0;
        background: rgba(255, 255, 255, 0.02);
    }

    .group-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.6rem;
    }

    .swatch {
        width: 0.8rem;
        height: 0.8rem;
        border-radius: 2px;
        background: var(--c);
    }

    .stepper {
        display: inline-flex;
        align-items: center;
        border: 1px solid var(--border);
        border-radius: var(--radius);
    }

    .stepper button {
        width: 2rem;
        height: 2rem;
        border: none;
        background: none;
        color: var(--foreground);
        font-size: 1.1rem;
        cursor: pointer;
    }

    .stepper span {
        min-width: 1.6rem;
        text-align: center;
        font-variant-numeric: tabular-nums;
    }

    .group-head .btn-danger {
        margin-left: auto;
    }

    .row-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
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

    /* Prérequis */
    .goal {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
        padding: 0.55rem 0.65rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
    }

    .points,
    .inline {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.82rem;
        color: var(--muted);
    }

    .points input,
    .inline input {
        width: 5.5rem;
        height: 34px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem;
    }

    .chips button {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        padding: 0.3rem 0.75rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: none;
        color: var(--muted);
        font-size: 0.8rem;
        cursor: pointer;
    }

    .chips button.on {
        border-color: var(--accent);
        background: color-mix(in srgb, var(--accent) 16%, transparent);
        color: var(--foreground);
        font-weight: 600;
    }

    /* Durée */
    .grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.5rem 0.8rem;
    }

    .grid label {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.75rem;
        color: var(--muted);
    }

    .grid input {
        height: 36px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    .sim {
        width: 100%;
        max-width: 26rem;
        border-collapse: collapse;
        font-size: 0.82rem;
    }

    .sim caption {
        text-align: left;
        font-size: 0.75rem;
        color: var(--muted);
        padding-bottom: 0.2rem;
    }

    .sim th,
    .sim td {
        padding: 0.25rem 0.5rem;
        border-bottom: 1px solid var(--border);
        text-align: left;
        font-variant-numeric: tabular-nums;
    }

    .sim thead th {
        color: var(--muted);
        font-weight: 500;
    }

    /* Aperçu */
    .preview {
        position: sticky;
        top: 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.8rem;
        padding-top: 0.6rem;
    }

    .preview-title {
        margin: 0;
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.18em;
        text-transform: uppercase;
        color: var(--muted);
    }

    .fake-btn {
        pointer-events: none;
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

    kbd {
        margin-left: 0.4rem;
        padding: 0 0.3rem;
        border: 1px solid currentColor;
        border-radius: 3px;
        font-size: 0.65rem;
        opacity: 0.7;
    }

    @media (max-width: 900px) {
        .layout {
            grid-template-columns: minmax(0, 1fr);
        }

        .tabs {
            display: flex;
            gap: 0.3rem;
        }

        .tabs button {
            flex: 1;
            padding: 0.5rem;
            border: 1px solid var(--border);
            border-radius: var(--radius);
            background: none;
            color: var(--muted);
            cursor: pointer;
        }

        .tabs button.on {
            border-color: var(--accent);
            color: var(--foreground);
        }

        .hidden {
            display: none;
        }

        .preview {
            position: static;
        }
    }

    @media (max-width: 500px) {
        .title input {
            font-size: 1.5rem;
        }

        .grid {
            grid-template-columns: minmax(0, 1fr);
        }

        kbd {
            display: none;
        }
    }
</style>
