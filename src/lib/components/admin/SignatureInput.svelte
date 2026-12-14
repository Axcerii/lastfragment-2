<script lang="ts">
    import RuneName from "$lib/components/personnages/RuneName.svelte";
    import { runeName } from "$lib/game/labels";

    // Signature en Artrish d'un personnage ou d'un monstre, avec son aperçu tel qu'il paraîtra :
    // en colonne comme sur la fiche, et sur une ligne comme dans les relations. Vide, c'est le nom
    // qui s'écrit ; l'aperçu suit alors ce que le MJ tape dans le champ du nom (`fallback`).
    let {
        id,
        name,
        value = "",
        fallback,
        required = false,
    }: {
        id: string;
        name: string;
        value?: string | null;
        /** Nom du champ du formulaire qui sert quand la signature est vide. */
        fallback: string;
        required?: boolean;
    } = $props();

    const initial = () => value ?? "";
    let text = $state(initial());
    let fallbackText = $state("");
    let root = $state<HTMLElement | null>(null);

    // Le champ du nom est ailleurs dans le même formulaire : on suit ce qu'on y tape.
    $effect(() => {
        const input = root?.closest("form")?.querySelector<HTMLInputElement>(`[name="${fallback}"]`);
        if (!input) return;
        const read = () => (fallbackText = input.value);
        read();
        input.addEventListener("input", read);
        return () => input.removeEventListener("input", read);
    });

    let written = $derived(runeName(fallbackText, text));
</script>

<div class="signature-input" bind:this={root}>
    <input {id} type="text" {name} bind:value={text} {required} maxlength="255" placeholder={fallbackText || "Nom en Artrish"} />

    <div class="preview" aria-label="Aperçu en Artrish">
        {#if written.trim()}
            <span class="column"><RuneName name={fallbackText} signature={text} vertical /></span>
            <div class="line">
                <RuneName name={fallbackText} signature={text} />
                <small class="muted">
                    {text.trim() ? "Signature" : "Pas de signature : le nom s'écrit tel quel"} · « {written} »
                </small>
            </div>
        {:else}
            <small class="muted">L'aperçu paraît dès que le nom ou la signature est rempli.</small>
        {/if}
    </div>
</div>

<style>
    .signature-input {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .preview {
        display: flex;
        align-items: center;
        gap: 1rem;
        min-height: 4rem;
        padding: 0.6rem 0.8rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background-color: #101010;
        color: var(--secondary);
    }

    .column {
        flex-shrink: 0;
        max-height: 9rem;
        overflow: hidden;
        font-size: 2rem;
    }

    .line {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
        min-width: 0;
        font-size: 1.6rem;
    }

    .line :global(.rune-name) {
        overflow: hidden;
        text-overflow: clip;
    }

    .line small {
        font-size: 0.75rem;
        overflow-wrap: anywhere;
    }
</style>
