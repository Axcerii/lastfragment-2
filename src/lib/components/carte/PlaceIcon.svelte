<script lang="ts">
    // Symbole d'un lieu dans les listes et les fiches : l'emblème d'un pays, le jeton des autres
    // lieux, chacun dans la couleur choisie par le MJ.
    import { markerStyle, type PlaceKind } from "$lib/carte/kinds";
    import { ZONE_COLORS } from "$lib/carte/zones";
    import CountryEmblem from "./CountryEmblem.svelte";
    import MarkerIcon from "./MarkerIcon.svelte";

    let {
        place,
        size = 22,
    }: {
        place: { kind: PlaceKind; zone?: string | null; ink?: string | null; color?: string | null };
        size?: number;
    } = $props();
</script>

{#if place.kind === "pays"}
    <CountryEmblem zone={place.zone ?? null} color={place.ink ?? place.color ?? ZONE_COLORS[place.zone ?? ""] ?? "var(--primary)"} {size} />
{:else}
    <span class="token" style={markerStyle(place.kind, place.ink ?? null)}>
        <MarkerIcon kind={place.kind} {size} />
    </span>
{/if}

<style>
    .token {
        display: inline-flex;
        flex-shrink: 0;
    }
</style>
