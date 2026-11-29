<script lang="ts">
    // Verrou collectif d'un chapitre, côté MJ : aucun, des cartes que la communauté doit montrer
    // (exemplaires différents, gardés par leurs propriétaires), ou un nombre de joueurs au bout du
    // chapitre. Tant qu'il n'est pas levé, le chapitre suivant reste fermé.
    import CriteriaEditor from "$lib/components/cards/creator/CriteriaEditor.svelte";
    import RewardEditor from "$lib/components/cards/creator/RewardEditor.svelte";
    import { emptyCriteria } from "$lib/cards/criteria";
    import type { SetOption, TemplateOption } from "$lib/cards/pickers";
    import { emptyReward } from "$lib/cards/shop";
    import { LOCK_KINDS, QUEST_LIMITS, type Lock } from "$lib/quests/types";
    import MarkupTextarea from "./MarkupTextarea.svelte";

    let {
        lock = $bindable(),
        templates,
        sets,
        facts = [],
    }: {
        lock: Lock | null;
        templates: TemplateOption[];
        sets: SetOption[];
        facts?: { label: string; values: string[] }[];
    } = $props();

    function setKind(kind: "" | Lock["kind"]) {
        if (!kind) {
            lock = null;
            return;
        }
        if (lock?.kind === kind) return;
        const base = { title: lock?.title ?? "Événement collectif", text: lock?.text ?? "", reward: lock?.reward ?? emptyReward() };
        lock = kind === "cartes" ? { kind, ...base, lines: [{ ...emptyCriteria(), target: 10 }] } : { kind, ...base, count: 5 };
    }
</script>

<div class="lock-editor">
    <div class="kinds" role="radiogroup" aria-label="Verrou du chapitre">
        <button type="button" role="radio" aria-checked={!lock} class:on={!lock} onclick={() => setKind("")}>Aucun verrou</button>
        {#each Object.entries(LOCK_KINDS) as [kind, label] (kind)}
            <button type="button" role="radio" aria-checked={lock?.kind === kind} class:on={lock?.kind === kind} onclick={() => setKind(kind as Lock["kind"])}>{label}</button>
        {/each}
    </div>

    {#if lock}
        <label class="field">Titre de l’événement <input bind:value={lock.title} maxlength={QUEST_LIMITS.chapterTitle} /></label>
        <div class="field">
            Texte qui présente l’événement aux joueurs
            <MarkupTextarea bind:value={lock.text} max={QUEST_LIMITS.lockText} label="Texte de l’événement collectif" placeholder="La porte du sanctuaire ne s’ouvrira que si…" minRows={3} />
        </div>
        {#if lock.kind === "cartes"}
            <p class="muted small">Chaque exemplaire ne compte qu’une fois. Les cartes restent à leurs propriétaires.</p>
            {#each lock.lines as _, i (i)}
                <CriteriaEditor
                    bind:line={lock.lines[i]}
                    countKey="target"
                    countMax={QUEST_LIMITS.lockTarget}
                    countLabel="à réunir"
                    {templates}
                    {sets}
                    {facts}
                    onremove={lock.lines.length > 1 ? () => lock?.kind === "cartes" && lock.lines.splice(i, 1) : undefined}
                />
            {/each}
            {#if lock.lines.length < QUEST_LIMITS.lockLines}
                <button type="button" class="btn btn-small" onclick={() => lock?.kind === "cartes" && lock.lines.push({ ...emptyCriteria(), target: 10 })}>+ Une ligne</button>
            {/if}
        {:else}
            <label class="field inline">
                <input type="number" min="1" max={QUEST_LIMITS.lockTarget} bind:value={lock.count} />
                joueurs doivent finir le parcours de ce chapitre
            </label>
        {/if}
        <RewardEditor bind:reward={lock.reward} {templates} {sets} legend="Chaque participant reçoit, à la levée" />
    {/if}
</div>

<style>
    .lock-editor {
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

    .field.inline {
        flex-direction: row;
        align-items: center;
        gap: 0.5rem;
        color: var(--foreground);
        font-size: 0.85rem;
    }

    input {
        height: 36px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    input[type="number"] {
        width: 6rem;
    }

    .small {
        font-size: 0.75rem;
        margin: 0;
    }
</style>
