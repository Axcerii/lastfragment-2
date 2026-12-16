<script lang="ts">
    // Petit trait d'un chemin, dans le style de son genre (route pleine, chemin en tirets, eau bleue).
    import type { RouteKind } from "$lib/carte/trajets";

    let { kind, size = 22 }: { kind: RouteKind; size?: number } = $props();
</script>

<svg class="route-icon {kind}" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 18 C8 18 7 7 12 9 S17 6 21 5" />
</svg>

<style>
    .route-icon {
        flex-shrink: 0;
    }

    /* `--route-ink` (posé par le parent) remplace la couleur du genre : sur un fond clair, par exemple. */
    path {
        fill: none;
        stroke: var(--route-ink, var(--kind-ink));
        stroke-width: 2.2;
        stroke-linecap: round;
    }

    .route {
        --kind-ink: #dccba4;
    }

    .chemin {
        --kind-ink: #c9b48a;
    }

    .chemin path {
        stroke-dasharray: 3.5 3;
    }

    .mer {
        --kind-ink: #9fc1dc;
    }

    .mer path {
        stroke-dasharray: 2.5 3.5;
    }

    .fleuve {
        --kind-ink: #7fb0d8;
    }

    .fleuve path {
        stroke-width: 2.8;
    }
</style>
