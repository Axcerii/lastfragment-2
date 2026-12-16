<script lang="ts">
    // Jeton d'un lieu, dans le style des symboles de dragons du dessin : un sceau rond (un losange
    // pour un point d'intérêt) et un symbole au trait. Les couleurs viennent du parent
    // (--marker-ink pour le trait, --marker-fill pour le fond).
    import type { PlaceKind } from "$lib/carte/kinds";

    let { kind, size = 32 }: { kind: PlaceKind; size?: number } = $props();
</script>

<svg class="marker-icon" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
    {#if kind === "interet"}
        <path class="seal" d="M20 2 L38 20 L20 38 L2 20 Z" />
        <path class="ink" d="M20 11 L22.6 17.4 L29 20 L22.6 22.6 L20 29 L17.4 22.6 L11 20 L17.4 17.4 Z" />
        <circle class="hole" cx="20" cy="20" r="2" />
    {:else}
        <circle class="seal" cx="20" cy="20" r="18" />
        {#if kind === "capitale"}
            <circle class="ring" cx="20" cy="20" r="14.5" />
            <!-- Couronne -->
            <path class="ink" d="M12 25.5 L11 15 L16 19.5 L20 12 L24 19.5 L29 15 L28 25.5 Z" />
            <path class="line" d="M12 28.5 H28" />
        {:else if kind === "ville"}
            <!-- Tour crénelée -->
            <path class="ink" d="M13 29 V15 H15.5 V12 H18 V15 H22 V12 H24.5 V15 H27 V29 Z" />
            <path class="hole" d="M18 29 V24 A2 2 0 0 1 22 24 V29 Z" />
        {:else if kind === "village"}
            <!-- Maison -->
            <path class="line" d="M11 21 L20 12.5 L29 21" />
            <path class="ink" d="M14 20 L20 14.8 L26 20 V28.5 H14 Z" />
            <path class="hole" d="M18.3 28.5 V24 H21.7 V28.5 Z" />
        {:else}
            <circle class="ink" cx="20" cy="20" r="6" />
        {/if}
    {/if}
</svg>

<style>
    .marker-icon {
        display: block;
        overflow: visible;
    }

    .seal {
        fill: var(--marker-fill, #1b1b1b);
        stroke: var(--marker-ink, var(--secondary));
        stroke-width: 2.2;
    }

    .ring {
        fill: none;
        stroke: var(--marker-ink, var(--secondary));
        stroke-width: 1.2;
        opacity: 0.7;
    }

    .ink {
        fill: var(--marker-ink, var(--secondary));
    }

    .line {
        fill: none;
        stroke: var(--marker-ink, var(--secondary));
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    .hole {
        fill: var(--marker-fill, #1b1b1b);
    }
</style>
