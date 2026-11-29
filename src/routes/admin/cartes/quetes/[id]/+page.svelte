<script lang="ts">
    // Une aventure, côté MJ. Sur ordinateur : à gauche les réglages et les chapitres, à droite la
    // carte des étapes du chapitre choisi (flèches, alertes, joueurs arrêtés). Sur téléphone, les
    // deux colonnes s'empilent.
    import { untrack } from "svelte";
    import { enhance } from "$app/forms";
    import ImageInput from "$lib/components/cards/creator/ImageInput.svelte";
    import ChapterForm from "$lib/components/quests/ChapterForm.svelte";
    import MarkupTextarea from "$lib/components/quests/MarkupTextarea.svelte";
    import { criteriaLineLabel } from "$lib/cards/criteria";
    import { fragmentsLabel, type ShopReward } from "$lib/cards/shop";
    import { QUEST_LIMITS, QUEST_STATUSES, type Gate } from "$lib/quests/types";

    let { data, form } = $props();

    let selectedId = $state<number | null>(null);
    let selected = $derived(data.chapters.find((c) => c.id === selectedId) ?? data.chapters[0] ?? null);

    // Réglages de l'aventure
    let title = $state(untrack(() => data.quest.title));
    let slug = $state(untrack(() => data.quest.slug));
    let summary = $state(untrack(() => data.quest.summary));
    let cover = $state<string | null>(untrack(() => data.quest.cover));
    let status = $state(untrack(() => data.quest.status));
    let sortOrder = $state(untrack(() => data.quest.sortOrder));
    let settingsError = $state("");
    let settingsSaved = $state(false);
    let error = $state("");

    let names = $derived({
        template: (id: number) => data.templates.find((t) => t.id === id)?.name,
        set: (id: number) => data.sets.find((s) => s.id === id)?.name,
    });

    let totalErrors = $derived(data.chapters.reduce((n, c) => n + c.issues.filter((i) => i.level === "erreur").length, 0));

    const stepName = (id: number | null) => {
        if (id === null) return "— à choisir —";
        const i = selected?.steps.findIndex((s) => s.id === id) ?? -1;
        return i >= 0 ? `${i + 1}. ${selected?.steps[i].title}` : "étape supprimée";
    };

    function rewardText(r: ShopReward | null) {
        if (!r) return "";
        const parts = [];
        if (r.points) parts.push(fragmentsLabel(r.points));
        if (r.boosters) parts.push(`${r.boosters} booster${r.boosters > 1 ? "s" : ""}`);
        if (r.held.length) parts.push(`${r.held.reduce((s, h) => s + h.count, 0)} booster(s) de série`);
        if (r.cards.length) parts.push(`${r.cards.reduce((s, c) => s + c.count, 0)} carte(s)`);
        return parts.join(", ");
    }

    function gateLines(g: Gate): { text: string; to?: number | null }[] {
        switch (g.kind) {
            case "suite":
                return [{ text: `« ${g.label} »`, to: g.next }];
            case "choix":
                return g.options.map((o, i) => ({ text: `${String.fromCharCode(65 + i)}. ${o.label || "(sans texte)"}`, to: o.next }));
            case "cartes":
                return [{ text: `Montrer : ${g.lines.map((l) => criteriaLineLabel(l, names)).join(" + ") || "(rien)"}`, to: g.next }];
            case "enigme":
                return [{ text: `Énigme (${g.answers.length} réponse${g.answers.length > 1 ? "s" : ""} acceptée${g.answers.length > 1 ? "s" : ""})`, to: g.next }];
            case "fin":
                return [{ text: "Fin du parcours du chapitre" }];
        }
    }

    const after = () =>
        async ({ result, update }: { result: { type: string; data?: Record<string, unknown> }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
            error = result.type === "failure" ? String(result.data?.error ?? "Action impossible.") : "";
            await update({ reset: false });
        };
</script>

<svelte:head>
    <title>{data.quest.title} : Quêtes · Espace MJ</title>
</svelte:head>

<main>
    <nav class="crumbs" aria-label="Fil d’Ariane">
        <a href="/admin/cartes">Cartes</a> › <a href="/admin/cartes/quetes">Quêtes</a> › <span>{data.quest.title}</span>
    </nav>

    <header class="head">
        <div>
            <h1>{data.quest.title}</h1>
            <p class="muted">
                <span class="status {data.quest.status}">{QUEST_STATUSES[data.quest.status]}</span>
                {data.chapters.length} chapitre{data.chapters.length > 1 ? "s" : ""} · {data.players} joueur{data.players > 1 ? "s" : ""} · {data.finished} au bout
                {#if totalErrors}· <span class="errors">{totalErrors} erreur{totalErrors > 1 ? "s" : ""} à corriger avant publication</span>{/if}
            </p>
        </div>
        <div class="actions">
            <a class="btn" href="/cartes/quetes/{data.quest.slug}" target="_blank" rel="noopener">Tester comme un joueur</a>
            <form method="POST" action="?/reset" use:enhance={after}>
                <button class="btn" onclick={(e) => { if (!confirm("Effacer ta propre avancée dans cette aventure (et les cartes que tu as montrées) pour la rejouer ?")) e.preventDefault(); }}>Recommencer mon test</button>
            </form>
        </div>
    </header>
    {#if error}<p class="message-error" role="alert">{error}</p>{/if}

    <div class="layout">
        <div class="left">
            <details class="panel settings" open={data.quest.status === "brouillon" && !data.quest.summary}>
                <summary><h2>Réglages de l’aventure</h2></summary>
                <form
                    method="POST"
                    action="?/saveQuest"
                    use:enhance={() => {
                        settingsError = "";
                        settingsSaved = false;
                        return async ({ result, update }) => {
                            if (result.type === "failure") settingsError = String(result.data?.error ?? "Enregistrement impossible.");
                            else {
                                settingsSaved = true;
                                if (result.type === "success" && typeof result.data?.slug === "string") slug = result.data.slug;
                            }
                            await update({ reset: false });
                        };
                    }}
                >
                    <div class="fields">
                        <label class="wide">Titre <input name="title" bind:value={title} maxlength={QUEST_LIMITS.title} required /></label>
                        <label>Adresse <span class="slug">/cartes/quetes/<input name="slug" bind:value={slug} maxlength={QUEST_LIMITS.slug} /></span></label>
                        <label>
                            Statut
                            <select name="status" bind:value={status}>
                                {#each Object.entries(QUEST_STATUSES) as [k, label] (k)}<option value={k}>{label}</option>{/each}
                            </select>
                        </label>
                        <label>Ordre <input type="number" name="sortOrder" bind:value={sortOrder} min="0" max="9999" /></label>
                    </div>
                    <div class="field">
                        Résumé (sur la vignette et en tête du journal)
                        <MarkupTextarea bind:value={summary} max={QUEST_LIMITS.summary} label="Résumé de l’aventure" minRows={2} />
                        <input type="hidden" name="summary" value={summary} />
                    </div>
                    <ImageInput name="cover" bind:value={cover} label="Couverture" />
                    <p class="muted small">
                        Brouillon : toi seul la vois. Publiée : tous les joueurs du jeu de cartes la voient (il faut un parcours complet dans chaque chapitre).
                        Archivée : elle disparaît de la liste, les journaux restent lisibles.
                    </p>
                    {#if settingsError}<p class="message-error" role="alert">{settingsError}</p>{/if}
                    {#if settingsSaved && !settingsError}<p class="message-success" role="status">Réglages enregistrés.</p>{/if}
                    <div class="foot">
                        <button class="btn btn-accent">Enregistrer les réglages</button>
                    </div>
                </form>
                <form method="POST" action="?/deleteQuest" use:enhance={after} class="danger">
                    <button class="btn btn-small btn-danger" onclick={(e) => { if (!confirm(`Supprimer définitivement « ${data.quest.title} », ses chapitres et ses étapes ?`)) e.preventDefault(); }}>Supprimer l’aventure</button>
                </form>
            </details>

            <section class="chapters" aria-label="Chapitres">
                <h2>Chapitres</h2>
                {#each data.chapters as ch (ch.id)}
                    {@const errors = ch.issues.filter((i) => i.level === "erreur").length}
                    <article class="chapter" class:on={selected?.id === ch.id}>
                        <button type="button" class="chapter-head" aria-expanded={selected?.id === ch.id} onclick={() => (selectedId = ch.id)}>
                            <span class="pos">{ch.position}</span>
                            <span class="what">
                                <strong>{ch.title}</strong>
                                <small>
                                    {ch.steps.length} étape{ch.steps.length > 1 ? "s" : ""}
                                    · {ch.state.open ? "ouvert" : ch.state.waitingDate ? `s’ouvre le ${new Date(ch.state.waitingDate).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}` : "attend le verrou précédent"}
                                    {#if ch.lock}· verrou {ch.lockFilledAt ? "levé" : "en cours"}{/if}
                                    · {ch.finishers} au bout
                                </small>
                            </span>
                            {#if errors}<span class="badge err">{errors}</span>{/if}
                        </button>
                        {#if selected?.id === ch.id}
                            <div class="chapter-body">
                                {#key ch.id}
                                    <ChapterForm chapter={ch} count={data.chapters.length} templates={data.templates} sets={data.sets} facts={data.facts} />
                                {/key}
                            </div>
                        {/if}
                    </article>
                {/each}
                <form method="POST" action="?/addChapter" use:enhance={after}>
                    <button class="btn">+ Un chapitre</button>
                </form>
            </section>
        </div>

        <section class="map" aria-label="Étapes du chapitre choisi">
            {#if selected}
                <div class="map-head">
                    <h2>Chapitre {selected.position} : {selected.title}</h2>
                    <form method="POST" action="?/addStep" class="add-step">
                        <input type="hidden" name="chapterId" value={selected.id} />
                        <input name="title" maxlength={QUEST_LIMITS.stepTitle} placeholder="Titre de la nouvelle étape" aria-label="Titre de la nouvelle étape" />
                        <button class="btn btn-accent btn-small">+ Étape</button>
                    </form>
                </div>

                {#if selected.issues.length}
                    <ul class="issues">
                        {#each selected.issues as issue, i (i)}
                            <li class={issue.level}>
                                {issue.level === "erreur" ? "Erreur" : "À vérifier"} : {issue.message}
                                {#if issue.stepId}<a href="/admin/cartes/quetes/{data.quest.id}/etapes/{issue.stepId}">Ouvrir</a>{/if}
                            </li>
                        {/each}
                    </ul>
                {:else}
                    <p class="ok small">Parcours complet : chaque chemin mène à une fin.</p>
                {/if}

                <ol class="steps">
                    {#each selected.steps as step, i (step.id)}
                        <li class="step" class:start={selected.startStepId === step.id} id="etape-{step.id}">
                            <div class="step-head">
                                <span class="num">{i + 1}</span>
                                <a class="step-title" href="/admin/cartes/quetes/{data.quest.id}/etapes/{step.id}">{step.title}</a>
                                {#if selected.startStepId === step.id}<span class="tag start-tag">Départ</span>{/if}
                                {#if step.gate.kind === "fin"}<span class="tag end-tag">Fin</span>{/if}
                                {#if step.here}<span class="tag here">{step.here} joueur{step.here > 1 ? "s" : ""} ici</span>{/if}
                                {#if step.reward}<span class="tag reward" title={rewardText(step.reward)}>Récompense</span>{/if}
                            </div>
                            {#if step.preview}<p class="preview">{step.preview}</p>{:else}<p class="preview muted">Pas encore de texte.</p>{/if}
                            <ul class="arrows">
                                {#each gateLines(step.gate) as g, gi (gi)}
                                    <li>
                                        <span>{g.text}</span>
                                        {#if g.to !== undefined}
                                            <span class="to" class:missing={g.to === null}>→ {#if g.to}<a href="#etape-{g.to}">{stepName(g.to)}</a>{:else}{stepName(null)}{/if}</span>
                                        {/if}
                                    </li>
                                {/each}
                            </ul>
                            <div class="step-foot">
                                <span class="muted small">{step.words} mot{step.words > 1 ? "s" : ""} · {step.blocks} bloc{step.blocks > 1 ? "s" : ""}</span>
                                <span class="step-tools">
                                    <a class="btn btn-small btn-accent" href="/admin/cartes/quetes/{data.quest.id}/etapes/{step.id}">Écrire</a>
                                    <form method="POST" action="?/moveStep" use:enhance={after}>
                                        <input type="hidden" name="stepId" value={step.id} /><input type="hidden" name="dir" value="up" />
                                        <button class="btn btn-small" disabled={i === 0} aria-label="Monter l’étape">↑</button>
                                    </form>
                                    <form method="POST" action="?/moveStep" use:enhance={after}>
                                        <input type="hidden" name="stepId" value={step.id} /><input type="hidden" name="dir" value="down" />
                                        <button class="btn btn-small" disabled={i === selected.steps.length - 1} aria-label="Descendre l’étape">↓</button>
                                    </form>
                                    <form method="POST" action="?/duplicateStep" use:enhance={after}>
                                        <input type="hidden" name="stepId" value={step.id} />
                                        <button class="btn btn-small">Dupliquer</button>
                                    </form>
                                    <form method="POST" action="?/deleteStep" use:enhance={after}>
                                        <input type="hidden" name="stepId" value={step.id} />
                                        <button class="btn btn-small btn-danger" aria-label="Supprimer l’étape" onclick={(e) => { if (!confirm(`Supprimer l’étape « ${step.title} » ?`)) e.preventDefault(); }}>✕</button>
                                    </form>
                                </span>
                            </div>
                        </li>
                    {/each}
                </ol>
            {/if}
        </section>
    </div>
    {#if form && "error" in form && form.error && !error}<p class="message-error" role="alert">{form.error}</p>{/if}
</main>

<style>
    main {
        width: min(1500px, 96%);
        margin: 0 auto;
        padding: 1.5rem 0 4rem;
        display: flex;
        flex-direction: column;
        gap: 1rem;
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

    h1 {
        margin: 0;
        font-size: 2.2rem;
    }

    .head p {
        font-size: 0.85rem;
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        align-items: center;
    }

    .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
    }

    .status {
        padding: 0.05rem 0.5rem;
        border-radius: 999px;
        border: 1px solid var(--border);
        font-size: 0.75rem;
        color: var(--foreground);
    }

    .status.publiee {
        border-color: var(--players);
        color: var(--players);
    }

    .errors {
        color: #ff9c9c;
    }

    .layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
        gap: 1.2rem;
        align-items: start;
    }

    .left {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    h2 {
        margin: 0;
        font-size: 1.25rem;
        color: var(--accent);
    }

    .settings summary {
        cursor: pointer;
        list-style: revert;
    }

    .settings summary h2 {
        display: inline;
    }

    .settings form {
        display: flex;
        flex-direction: column;
        gap: 0.7rem;
        margin-top: 0.8rem;
    }

    .fields {
        display: grid;
        grid-template-columns: 1.6fr 1fr 0.6fr;
        gap: 0.6rem;
    }

    .fields label,
    .field {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.75rem;
        color: var(--muted);
    }

    .fields .wide {
        grid-column: 1 / -1;
    }

    .fields input,
    .fields select {
        height: 38px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    .slug {
        display: flex;
        align-items: center;
        gap: 0.2rem;
        color: var(--muted);
        font-size: 0.75rem;
    }

    .small {
        font-size: 0.72rem;
        margin: 0;
    }

    .foot {
        display: flex;
        gap: 0.6rem;
    }

    .danger {
        margin-top: 0.8rem;
        padding-top: 0.6rem;
        border-top: 1px dashed var(--border);
    }

    .chapters {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .chapter {
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: var(--surface);
    }

    .chapter.on {
        border-color: var(--accent);
    }

    .chapter-head {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 0.7rem;
        padding: 0.6rem 0.8rem;
        border: none;
        background: none;
        color: var(--foreground);
        text-align: left;
    }

    .pos {
        width: 1.9rem;
        height: 1.9rem;
        flex: none;
        display: grid;
        place-items: center;
        border-radius: 50%;
        border: 1px solid var(--secondary);
        font-family: var(--titleFont);
        color: var(--secondary);
    }

    .what {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1;
    }

    .what strong {
        font-family: var(--titleFont);
        font-size: 1.05rem;
    }

    .what small {
        font-size: 0.7rem;
        color: var(--muted);
    }

    .badge {
        min-width: 1.4rem;
        height: 1.4rem;
        padding: 0 0.3rem;
        display: grid;
        place-items: center;
        border-radius: 999px;
        font-size: 0.7rem;
    }

    .badge.err {
        background: var(--danger);
    }

    .chapter-body {
        padding: 0 0.8rem 0.8rem;
    }

    .map {
        position: sticky;
        top: 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.7rem;
        max-height: calc(100dvh - 2rem);
        overflow-y: auto;
        padding-right: 0.2rem;
    }

    .map-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.6rem;
    }

    .add-step {
        display: flex;
        gap: 0.4rem;
    }

    .add-step input {
        height: 32px;
        font-size: 14px;
        width: 15rem;
    }

    .issues {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
        font-size: 0.8rem;
    }

    .issues li {
        padding: 0.4rem 0.6rem;
        border-left: 3px solid var(--secondary);
        background: rgba(210, 182, 116, 0.08);
    }

    .issues li.erreur {
        border-left-color: var(--danger);
        background: rgba(202, 68, 68, 0.1);
    }

    .issues a {
        margin-left: 0.4rem;
        color: var(--primary);
    }

    .ok {
        color: var(--players);
    }

    .steps {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
    }

    .step {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        padding: 0.7rem 0.8rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: var(--surface);
        scroll-margin-top: 1rem;
    }

    .step.start {
        border-left: 3px solid var(--players);
    }

    .step:target {
        border-color: var(--accent);
    }

    .step-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.45rem;
    }

    .num {
        font-family: var(--titleFont);
        color: var(--secondary);
        min-width: 1.2rem;
    }

    .step-title {
        font-family: var(--titleFont);
        font-size: 1.05rem;
        color: var(--foreground);
        text-decoration: none;
    }

    .step-title:hover {
        color: var(--accent);
    }

    .tag {
        font-size: 0.65rem;
        padding: 0.05rem 0.45rem;
        border-radius: 999px;
        border: 1px solid var(--border);
    }

    .start-tag {
        border-color: var(--players);
        color: var(--players);
    }

    .end-tag {
        border-color: var(--accent);
        color: var(--accent);
    }

    .here {
        border-color: var(--secondary);
        color: var(--secondary);
    }

    .preview {
        margin: 0;
        font-family: var(--titleFont);
        font-size: 0.9rem;
        color: color-mix(in srgb, var(--foreground) 80%, transparent);
    }

    .arrows {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
        font-size: 0.78rem;
    }

    .arrows li {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .to a {
        color: var(--primary);
    }

    .to.missing {
        color: var(--secondary);
    }

    .step-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.4rem;
    }

    .step-tools {
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem;
    }

    .step-tools form {
        display: contents;
    }

    @media (max-width: 1000px) {
        .layout {
            grid-template-columns: minmax(0, 1fr);
        }

        .map {
            position: static;
            max-height: none;
            overflow: visible;
        }

        .fields {
            grid-template-columns: 1fr 1fr;
        }

        .add-step input {
            width: 100%;
        }

        .add-step {
            flex: 1;
            min-width: 100%;
        }
    }
</style>
