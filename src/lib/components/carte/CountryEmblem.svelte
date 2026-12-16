<script lang="ts">
    // Emblème d'un pays (/icones/pays), teint de la couleur donnée. Une terre sans nation (Vulcain,
    // les Territoires contestés) prend l'emblème inconnu.
    import { zoneById } from "$lib/carte/zones";

    let { zone, color = "var(--primary)", size = 24 }: { zone: string | null; color?: string; size?: number } = $props();

    let icon = $derived(zoneById(zone)?.icon ?? "Inconnu");
</script>

<span
    class="emblem"
    style="--icon: url('/icones/pays/{icon}.svg'); --emblem: {color}; width: {size}px; height: {size}px"
    aria-hidden="true"
></span>

<style>
    .emblem {
        display: inline-block;
        flex-shrink: 0;
        background-color: var(--emblem);
        mask: var(--icon) center / contain no-repeat;
        -webkit-mask: var(--icon) center / contain no-repeat;
    }
</style>
