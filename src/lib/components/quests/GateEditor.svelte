<script lang="ts">
    // Condition pour passer une étape, côté MJ : continuer, choix, cartes à montrer, énigme, fin.
    // Chaque flèche désigne une étape du même chapitre.
    import CriteriaEditor from "$lib/components/cards/creator/CriteriaEditor.svelte";
    import { emptyCriteria } from "$lib/cards/criteria";
    import type { SetOption, TemplateOption } from "$lib/cards/pickers";
    import { defaultGate, GATE_KINDS, QUEST_LIMITS, type Gate, type GateKind } from "$lib/quests/types";

    type Sibling = { id: number; title: string; position: number };

    let {
        gate = $bindable(),
        siblings,
        currentId,
        templates,
        sets,
        facts = [],
    }: {
        gate: Gate;
        siblings: Sibling[];
        currentId: number;
        templates: TemplateOption[];
        sets: SetOption[];
        facts?: { label: string; values: string[] }[];
    } = $props();

    /** Changer de sorte de condition garde l'étape suivante quand c'est possible. */
    function setKind(kind: GateKind) {
        if (kind === gate.kind) return;
        const keep = "next" in gate ? gate.next : gate.kind === "choix" ? (gate.options[0]?.next ?? null) : null;
        const next = defaultGate(kind);
        if ("next" in next) next.next = keep;
        if (next.kind === "choix") next.options[0].next = keep;
        gate = next;
    }

    const num = (v: string) => (v === "" ? null : Number(v));
    const stepLabel = (s: Sibling, i: number) => `${i + 1}. ${s.title}${s.id === currentId ? " (cette étape)" : ""}`;
</script>

{#snippet target(value: number | null, onchange: (v: number | null) => void, label: string)}
    <select value={value ?? ""} onchange={(e) => onchange(num(e.currentTarget.value))} aria-label={label} class:missing={value === null}>
        <option value="">— Choisis l’étape suivante —</option>
        {#each siblings as s, i (s.id)}<option value={s.id}>{stepLabel(s, i)}</option>{/each}
    </select>
{/snippet}

<div class="gate-editor">
    <div class="kinds" role="radiogroup" aria-label="Pour passer cette étape">
        {#each Object.entries(GATE_KINDS) as [kind, label] (kind)}
            <button type="button" role="radio" aria-checked={gate.kind === kind} class:on={gate.kind === kind} onclick={() => setKind(kind as GateKind)}>{label}</button>
        {/each}
    </div>

    {#if gate.kind === "suite"}
        <label class="field">Texte du bouton <input bind:value={gate.label} maxlength={QUEST_LIMITS.label} /></label>
        <div class="field">Mène à {@render target(gate.next, (v) => gate.kind === "suite" && (gate.next = v), "Étape suivante")}</div>
    {:else if gate.kind === "fin"}
        <label class="field">Texte du bouton <input bind:value={gate.label} maxlength={QUEST_LIMITS.label} /></label>
        <p class="muted small">Le joueur termine le parcours de ce chapitre. Il passera au suivant quand celui-ci sera ouvert.</p>
    {:else if gate.kind === "choix"}
        {#each gate.options as option, i (i)}
            <div class="option">
                <span class="letter">{String.fromCharCode(65 + i)}</span>
                <input bind:value={option.label} maxlength={QUEST_LIMITS.label} placeholder="Suivre le ruisseau" aria-label="Texte du choix {i + 1}" />
                {@render target(option.next, (v) => (option.next = v), `Étape du choix ${i + 1}`)}
                <button
                    type="button"
                    class="btn btn-small btn-danger"
                    disabled={gate.options.length <= QUEST_LIMITS.choicesMin}
                    onclick={() => gate.kind === "choix" && gate.options.splice(i, 1)}
                    aria-label="Retirer le choix">✕</button
                >
            </div>
        {/each}
        {#if gate.options.length < QUEST_LIMITS.choicesMax}
            <button type="button" class="btn btn-small" onclick={() => gate.kind === "choix" && gate.options.push({ label: "", next: null })}>+ Un choix</button>
        {/if}
    {:else if gate.kind === "cartes"}
        <label class="field">Texte du bouton <input bind:value={gate.label} maxlength={QUEST_LIMITS.label} /></label>
        <p class="muted small">Le joueur montre ses cartes et les garde. Un même exemplaire ne sert qu’une fois pour cette étape, quel que soit son propriétaire.</p>
        {#each gate.lines as line, i (i)}
            <CriteriaEditor
                bind:line={gate.lines[i]}
                countKey="count"
                countMax={QUEST_LIMITS.gateCount}
                countLabel="à montrer"
                {templates}
                {sets}
                {facts}
                onremove={() => gate.kind === "cartes" && gate.lines.splice(i, 1)}
            />
        {/each}
        {#if gate.lines.length < QUEST_LIMITS.gateLines}
            <button type="button" class="btn btn-small" onclick={() => gate.kind === "cartes" && gate.lines.push({ ...emptyCriteria(), count: 1 })}>+ Des cartes à montrer</button>
        {/if}
        <div class="field">Puis mène à {@render target(gate.next, (v) => gate.kind === "cartes" && (gate.next = v), "Étape suivante")}</div>
    {:else if gate.kind === "enigme"}
        <p class="muted small">Pose la question dans le texte de l’étape. Les réponses sont comparées sans majuscules, accents ni ponctuation. Après une erreur, le joueur attend 30 s (10 essais par heure au plus).</p>
        <div class="field">
            Réponses acceptées
            {#each gate.answers as _, i (i)}
                <div class="answer">
                    <input bind:value={gate.answers[i]} maxlength={QUEST_LIMITS.answer} placeholder="la brume" aria-label="Réponse {i + 1}" />
                    <button type="button" class="btn btn-small btn-danger" onclick={() => gate.kind === "enigme" && gate.answers.splice(i, 1)} aria-label="Retirer la réponse">✕</button>
                </div>
            {/each}
            {#if gate.answers.length < QUEST_LIMITS.answers}
                <button type="button" class="btn btn-small" onclick={() => gate.kind === "enigme" && gate.answers.push("")}>+ Une réponse</button>
            {/if}
        </div>
        <label class="field">
            Indice affiché sous la question (facultatif)
            <textarea bind:value={gate.hint} maxlength={QUEST_LIMITS.hint} rows="2"></textarea>
        </label>
        <div class="field">Bonne réponse : mène à {@render target(gate.next, (v) => gate.kind === "enigme" && (gate.next = v), "Étape suivante")}</div>
    {/if}
</div>

<style>
    .gate-editor {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
    }

    .kinds {
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem;
    }

    .kinds button {
        min-height: 32px;
        padding: 0 0.7rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: none;
        color: var(--foreground);
        font-size: 0.75rem;
    }

    .kinds button.on {
        border-color: var(--accent);
        background: color-mix(in srgb, var(--accent) 20%, transparent);
    }

    .field {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        font-size: 0.75rem;
        color: var(--muted);
    }

    input,
    select {
        height: 36px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    textarea {
        min-height: 3.5rem;
        font-size: 15px;
        padding: 0.4rem 0.5rem;
    }

    select.missing {
        outline: 2px solid var(--secondary);
    }

    .option {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr) auto;
        gap: 0.35rem;
        align-items: center;
    }

    .letter {
        font-family: var(--titleFont);
        color: var(--accent);
        width: 1.2rem;
        text-align: center;
    }

    .answer {
        display: flex;
        gap: 0.35rem;
    }

    .small {
        font-size: 0.75rem;
        margin: 0;
    }

    @media (max-width: 600px) {
        .option {
            grid-template-columns: auto minmax(0, 1fr) auto;
        }

        .option select {
            grid-column: 2 / 3;
        }
    }
</style>
