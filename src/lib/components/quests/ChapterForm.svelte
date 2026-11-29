<script lang="ts">
    // Réglages d'un chapitre, côté MJ : titre, date d'ouverture, étape de départ, verrou collectif.
    // Le verrou se suit en direct (« 37 / 50 cartes ») et peut être levé ou remis à la main.
    import { untrack } from "svelte";
    import { enhance } from "$app/forms";
    import DateTimeInput from "$lib/components/cards/creator/DateTimeInput.svelte";
    import { criteriaLineLabel } from "$lib/cards/criteria";
    import type { SetOption, TemplateOption } from "$lib/cards/pickers";
    import type { AdminChapter } from "$lib/server/quests/manage";
    import { QUEST_LIMITS, type Lock } from "$lib/quests/types";
    import LockEditor from "./LockEditor.svelte";

    let {
        chapter,
        count,
        templates,
        sets,
        facts = [],
    }: {
        chapter: AdminChapter;
        /** Nombre de chapitres de l'aventure. */
        count: number;
        templates: TemplateOption[];
        sets: SetOption[];
        facts?: { label: string; values: string[] }[];
    } = $props();

    const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
    let title = $state(untrack(() => chapter.title));
    let startStepId = $state<number | null>(untrack(() => chapter.startStepId));
    let lock = $state<Lock | null>(untrack(() => clone(chapter.lock)));
    let opensAt = $state(untrack(() => chapter.opensAt));
    let saved = $state(untrack(() => JSON.stringify({ title: chapter.title, startStepId: chapter.startStepId, lock: chapter.lock })));
    let dirty = $derived(JSON.stringify({ title, startStepId, lock }) !== saved);
    let error = $state("");
    let message = $state("");
    let saving = $state(false);

    let names = $derived({
        template: (id: number) => templates.find((t) => t.id === id)?.name,
        set: (id: number) => sets.find((s) => s.id === id)?.name,
    });

    const result = () =>
        async ({ result, update }: { result: { type: string; data?: Record<string, unknown> }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
            if (result.type === "failure") error = String(result.data?.error ?? "Action impossible.");
            else error = "";
            await update({ reset: false });
        };
</script>

<div class="chapter-form">
    <form
        method="POST"
        action="?/saveChapter"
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
                saved = JSON.stringify({ title, startStepId, lock });
                message = "Chapitre enregistré.";
                await update({ reset: false });
            };
        }}
    >
        <input type="hidden" name="chapterId" value={chapter.id} />
        <input type="hidden" name="lock" value={JSON.stringify(lock)} />
        <div class="fields">
            <label class="wide">Titre <input name="title" bind:value={title} maxlength={QUEST_LIMITS.chapterTitle} required /></label>
            <label>
                S’ouvre le
                <DateTimeInput name="opensAt" value={opensAt} />
                <small class="muted">Vide : dès que le chapitre précédent le permet.</small>
            </label>
            <label>
                Étape de départ
                <select name="startStepId" bind:value={startStepId}>
                    <option value={null}>— À choisir —</option>
                    {#each chapter.steps as s, i (s.id)}<option value={s.id}>{i + 1}. {s.title}</option>{/each}
                </select>
            </label>
        </div>

        <fieldset>
            <legend>Événement collectif (verrou)</legend>
            <p class="muted small">
                Visible de tous dès l’ouverture du chapitre. Tant qu’il n’est pas levé, le chapitre suivant reste fermé, même après sa date.
            </p>
            <LockEditor bind:lock {templates} {sets} {facts} />
        </fieldset>

        {#if error}<p class="message-error" role="alert">{error}</p>{/if}
        {#if message && !dirty}<p class="message-success" role="status">{message}</p>{/if}
        <div class="foot">
            <button class="btn btn-accent" disabled={saving}>{saving ? "Enregistrement…" : dirty ? "Enregistrer le chapitre" : "Enregistrer le chapitre"}</button>
            {#if dirty}<span class="dirty">Modifications non enregistrées</span>{/if}
        </div>
    </form>

    {#if chapter.lock}
        <section class="live" aria-label="Suivi de l’événement collectif">
            <h4>
                {chapter.lock.title}
                {#if chapter.lockFilledAt}<span class="ok">levé le {new Date(chapter.lockFilledAt).toLocaleString("fr-FR")}</span>
                {:else if !chapter.state.open}<span class="muted">chapitre pas encore ouvert</span>
                {:else}<span class="muted">en cours</span>{/if}
            </h4>
            {#if chapter.lock.kind === "cartes"}
                {#each chapter.lock.lines as line, i (i)}
                    <div class="progress">
                        <span>{criteriaLineLabel({ ...line, count: line.target }, names)}</span>
                        <span class="bar"><span style="width: {Math.min(100, (100 * (chapter.lockDone[i] ?? 0)) / line.target)}%"></span></span>
                        <span class="num">{chapter.lockDone[i] ?? 0} / {line.target}</span>
                    </div>
                {/each}
            {:else}
                <div class="progress">
                    <span>Joueurs au bout du chapitre</span>
                    <span class="bar"><span style="width: {Math.min(100, (100 * chapter.finishers) / chapter.lock.count)}%"></span></span>
                    <span class="num">{chapter.finishers} / {chapter.lock.count}</span>
                </div>
            {/if}
            <form method="POST" action="?/lock" use:enhance={result}>
                <input type="hidden" name="chapterId" value={chapter.id} />
                {#if chapter.lockFilledAt}
                    <input type="hidden" name="filled" value="0" />
                    <button class="btn btn-small" onclick={(e) => { if (!confirm("Remettre le verrou ? Le chapitre suivant se refermera pour ceux qui n’y sont pas encore entrés.")) e.preventDefault(); }}>Remettre le verrou</button>
                {:else}
                    <input type="hidden" name="filled" value="1" />
                    <button class="btn btn-small btn-players" onclick={(e) => { if (!confirm("Lever le verrou maintenant, sans attendre la communauté ? Aucune récompense n’est donnée.")) e.preventDefault(); }}>Lever maintenant (sans récompense)</button>
                {/if}
            </form>
        </section>
    {/if}

    <div class="chapter-tools">
        <form method="POST" action="?/moveChapter" use:enhance={result}>
            <input type="hidden" name="chapterId" value={chapter.id} />
            <input type="hidden" name="dir" value="up" />
            <button class="btn btn-small" disabled={chapter.position === 1}>Monter le chapitre</button>
        </form>
        <form method="POST" action="?/moveChapter" use:enhance={result}>
            <input type="hidden" name="chapterId" value={chapter.id} />
            <input type="hidden" name="dir" value="down" />
            <button class="btn btn-small" disabled={chapter.position === count}>Descendre</button>
        </form>
        <form method="POST" action="?/deleteChapter" use:enhance={result}>
            <input type="hidden" name="chapterId" value={chapter.id} />
            <button class="btn btn-small btn-danger" disabled={count <= 1} onclick={(e) => { if (!confirm(`Supprimer « ${chapter.title} » et toutes ses étapes ?`)) e.preventDefault(); }}>Supprimer le chapitre</button>
        </form>
    </div>
</div>

<style>
    .chapter-form {
        display: flex;
        flex-direction: column;
        gap: 0.8rem;
    }

    form {
        display: flex;
        flex-direction: column;
        gap: 0.7rem;
    }

    .fields {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.6rem;
    }

    .fields label {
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
    .fields select,
    .fields :global(input) {
        height: 38px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    fieldset {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        min-width: 0;
        padding: 0.7rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
    }

    legend {
        padding: 0 0.4rem;
        font-family: var(--titleFont);
        font-size: 1.05rem;
        color: var(--accent);
    }

    .small {
        font-size: 0.72rem;
        margin: 0;
    }

    .foot {
        display: flex;
        align-items: center;
        gap: 0.8rem;
        flex-wrap: wrap;
    }

    .dirty {
        font-size: 0.8rem;
        color: var(--secondary);
    }

    .live {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        padding: 0.7rem;
        border: 1px solid var(--players);
        border-radius: var(--radius);
        background: var(--players-soft);
    }

    h4 {
        margin: 0;
        display: flex;
        flex-wrap: wrap;
        gap: 0.6rem;
        align-items: baseline;
        font-size: 1rem;
    }

    h4 span {
        font-family: var(--textFont);
        font-size: 0.75rem;
    }

    .ok {
        color: var(--players);
    }

    .progress {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 8rem auto;
        gap: 0.6rem;
        align-items: center;
        font-size: 0.78rem;
    }

    .bar {
        height: 6px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.1);
        overflow: hidden;
    }

    .bar span {
        display: block;
        height: 100%;
        background: var(--players);
    }

    .num {
        font-variant-numeric: tabular-nums;
    }

    .chapter-tools {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .chapter-tools form {
        display: contents;
    }

    @media (max-width: 600px) {
        .fields {
            grid-template-columns: 1fr;
        }

        .progress {
            grid-template-columns: 1fr auto;
        }

        .progress > span:first-child {
            grid-column: 1 / -1;
        }
    }
</style>
