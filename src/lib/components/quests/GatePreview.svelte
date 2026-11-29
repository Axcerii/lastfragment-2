<script lang="ts">
    // Aperçu de la condition d'une étape, telle que le joueur la verra (boutons inactifs).
    import { criteriaLineLabel, type CriteriaNames } from "$lib/cards/criteria";
    import { gateView, type Gate } from "$lib/quests/types";

    let { gate, names }: { gate: Gate; names: CriteriaNames } = $props();
    let view = $derived(gateView(gate));
</script>

<div class="gate-preview" aria-label="Aperçu de la condition">
    {#if view.kind === "suite" || view.kind === "fin"}
        <button type="button" class="btn btn-accent" disabled>{view.label}</button>
    {:else if view.kind === "choix"}
        <div class="choices">
            {#each view.options as o, i (i)}<button type="button" class="btn" disabled>{o || `Choix ${i + 1}`}</button>{/each}
        </div>
    {:else if view.kind === "cartes"}
        <p class="ask">Pour continuer, montre :</p>
        <ul>
            {#each view.lines as l, i (i)}<li>{criteriaLineLabel(l, names)}</li>{/each}
        </ul>
        <button type="button" class="btn btn-accent" disabled>{view.label}</button>
    {:else if view.kind === "enigme"}
        {#if view.hint}<p class="hint">Indice : {view.hint}</p>{/if}
        <div class="answer">
            <input disabled placeholder="Ta réponse" aria-label="Réponse" />
            <button type="button" class="btn btn-accent" disabled>Répondre</button>
        </div>
    {/if}
</div>

<style>
    .gate-preview {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        padding-top: 0.8rem;
        border-top: 1px solid var(--border);
    }

    .choices {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    .choices .btn {
        justify-content: flex-start;
        text-align: left;
    }

    .btn:disabled {
        opacity: 0.85;
        cursor: default;
    }

    .ask,
    .hint {
        margin: 0;
        font-size: 0.85rem;
        color: var(--muted);
    }

    ul {
        margin: 0;
        padding-left: 1.1rem;
        font-size: 0.85rem;
    }

    .answer {
        display: flex;
        gap: 0.4rem;
    }

    input {
        height: 40px;
        font-size: 16px;
    }
</style>
