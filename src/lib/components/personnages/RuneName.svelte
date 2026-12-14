<script lang="ts">
    // Nom d'un personnage ou d'un monstre écrit en Artrish. La « signature » est le nom tel qu'il
    // s'écrit dans cette écriture (« Filia » pour Phillia) ; vide, c'est le nom lui-même.
    // Purement décoratif : le nom latin est toujours affiché à côté, d'où `aria-hidden`.
    import { runeName } from "$lib/game/labels";

    let {
        name,
        signature = null,
        vertical = false,
        class: className = "",
    }: {
        name: string;
        signature?: string | null;
        /** Écrit de haut en bas (colonne), comme le manuscrit de la transcription. */
        vertical?: boolean;
        class?: string;
    } = $props();
</script>

<span class="rune-name {className}" class:vertical aria-hidden="true">{runeName(name, signature)}</span>

<style>
    .rune-name {
        font-family: var(--runeFont);
        font-style: normal;
        font-weight: 400;
        letter-spacing: normal;
        text-transform: none;
        line-height: 1;
        white-space: nowrap;
        user-select: none;
    }

    .vertical {
        writing-mode: vertical-lr;
    }
</style>
