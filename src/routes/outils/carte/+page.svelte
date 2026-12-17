<script lang="ts">
    // Carte d'Arthera : le monde entier, avec ses pays, leurs territoires, leurs lieux et les chemins
    // qui les relient. Les pays fermés par le MJ restent voilés pour les joueurs, avec tout ce qu'ils
    // contiennent. Un lieu (ou un chemin) touché ouvre sa fiche (à droite sur ordinateur, en bas sur
    // téléphone) ; `?lieu=<id>` l'ouvre directement, pour partager un lieu pendant une partie.
    //
    // Le panneau Trajet donne la durée d'un voyage d'un lieu à un autre selon le mode de transport
    // (`?de=<id>&vers=<id>` l'ouvre tout prêt).
    //
    // Le MJ édite sur la carte même : il pose les jetons, trace les territoires et les chemins, lie
    // des personnages aux lieux, ouvre ou ferme les pays. « Vue joueur » lui montre ce que voient les joueurs.
    import { onMount } from "svelte";
    import { MediaQuery } from "svelte/reactivity";
    import { deserialize } from "$app/forms";
    import { invalidateAll, replaceState } from "$app/navigation";
    import { page } from "$app/state";
    import ArtheraMap from "$lib/components/carte/ArtheraMap.svelte";
    import MarkerIcon from "$lib/components/carte/MarkerIcon.svelte";
    import PlaceForm from "$lib/components/carte/PlaceForm.svelte";
    import PlaceIcon from "$lib/components/carte/PlaceIcon.svelte";
    import PlaceSheet from "$lib/components/carte/PlaceSheet.svelte";
    import RouteForm from "$lib/components/carte/RouteForm.svelte";
    import RouteIcon from "$lib/components/carte/RouteIcon.svelte";
    import RouteSheet from "$lib/components/carte/RouteSheet.svelte";
    import TripPanel from "$lib/components/carte/TripPanel.svelte";
    import { boundsOf } from "$lib/carte/geometry";
    import { CREATABLE_KINDS, KIND_LABELS, KIND_PLURALS, isPointKind, type PlaceKind } from "$lib/carte/kinds";
    import { buildNetwork, formatKm, kmPerPx, planTrip, routeSeenByPlayers, scaleBar, type MapRouteView } from "$lib/carte/trajets";
    import type { MapPlaceView, MapTool, PlaceDraft, TripState } from "$lib/carte/types";
    import { MAP_HEIGHT, MAP_WIDTH, zoneById, type Point } from "$lib/carte/zones";

    let { data } = $props();

    const narrow = new MediaQuery("max-width: 760px");
    let isAdmin = $derived(data.user?.isAdmin ?? false);

    let map = $state<ReturnType<typeof ArtheraMap> | null>(null);
    let zoom = $state(0);

    // ---------- Ce que voit ce visiteur ----------

    /** Ce que verrait un joueur : sans les lieux cachés ni ceux des pays fermés (pour l'aperçu du MJ). */
    function asPlayer(list: MapPlaceView[]): MapPlaceView[] {
        const open = new Set(list.filter((p) => p.kind === "pays" && p.visible).map((p) => p.zone));
        return list
            .filter((p) => p.kind === "pays" || (p.visible && (!p.country || open.has(p.country))))
            .map((p) =>
                p.kind === "pays" && !p.visible
                    ? { ...p, locked: true, description: "", signature: null, image: null, links: [] }
                    : { ...p, links: p.links.filter((l) => l.flags.length === 0) },
            );
    }

    /** Chemins qu'un joueur verrait (même règle que le serveur). */
    function routesAsPlayer(routes: MapRouteView[], places: MapPlaceView[]): MapRouteView[] {
        const open = new Set(places.filter((p) => p.kind === "pays" && p.visible && p.zone).map((p) => p.zone!));
        const hidden = places
            .filter((p) => isPointKind(p.kind) && (!p.visible || (p.country && !open.has(p.country))))
            .map((p) => [p.x, p.y] as Point);
        return routes.filter((r) => routeSeenByPlayers(r, hidden));
    }

    let preview = $state(false);
    let playerView = $derived(!isAdmin || preview);
    let shown = $derived(isAdmin && preview ? asPlayer(data.places) : data.places);
    let shownRoutes = $derived(isAdmin && preview ? routesAsPlayer(data.routes, data.places) : data.routes);
    /** Pour le MJ : chemins montrés que les joueurs ne voient pas, parce qu'ils passent par un lieu caché. */
    let blockedRoutes = $derived.by(() => {
        if (!isAdmin) return new Set<number>();
        const seen = new Set(routesAsPlayer(data.routes, data.places).map((r) => r.id));
        return new Set(data.routes.filter((r) => r.visible && !seen.has(r.id)).map((r) => r.id));
    });
    /** Lieux où commence ou finit un trajet : les jetons. */
    let tripPlaces = $derived(shown.filter((p) => isPointKind(p.kind)).sort((a, b) => a.name.localeCompare(b.name, "fr")));

    // ---------- Sélection ----------

    let selectedId = $state<number | null>(null);
    let selectedRouteId = $state<number | null>(null);
    let selected = $derived(shown.find((p) => p.id === selectedId) ?? null);
    let selectedRoute = $derived(shownRoutes.find((r) => r.id === selectedRouteId) ?? null);
    let sheetExpanded = $state(false);

    // ---------- Édition (MJ) ----------

    let editing = $state(false);
    let tool = $state<MapTool>("select");
    let draft = $state<PlaceDraft | null>(null);
    /** Fiche MJ ouverte : un lieu ou un chemin, `"new"` pour une création. */
    let form = $state<{ type: "place" | "route"; id: number | "new" } | null>(null);
    let formPlace = $derived(form?.type === "place" && typeof form.id === "number" ? (data.places.find((p) => p.id === form!.id) ?? null) : null);
    let formRoute = $derived(form?.type === "route" && typeof form.id === "number" ? (data.routes.find((r) => r.id === form!.id) ?? null) : null);
    let busy = $state(false);
    let error = $state("");
    let notice = $state("");

    // ---------- Trajet ----------

    let trip = $state<TripState | null>(null);
    let network = $derived(buildNetwork(shownRoutes, shown, data.travel));
    let tripResults = $derived.by(() => {
        if (!trip || trip.from === null || trip.to === null || trip.from === trip.to) return [];
        const { from, to } = trip;
        const lands = data.travel.modes.filter((m) => m.on === "terre");
        const waters = data.travel.modes.filter((m) => m.on === "eau");
        const water = waters.find((m) => m.id === trip?.water) ?? waters[0] ?? null;
        return (lands.length ? lands : [null]).map((mode) => ({ mode, trip: planTrip(network, from, to, mode, water) }));
    });
    let tripChosen = $derived(tripResults.find((r) => r.trip && r.mode?.id === trip?.mode) ?? tripResults.find((r) => r.trip) ?? null);
    let tripOverlay = $derived(
        trip
            ? {
                  legs: (tripChosen?.trip?.legs ?? []).map((leg) => ({ points: leg.points, water: leg.medium === "eau" })),
                  ends: [trip.from, trip.to].filter((id): id is number => id !== null),
              }
            : null,
    );

    let sheetOpen = $derived(form !== null || trip !== null || selected !== null || selectedRoute !== null);
    /** Hauteur de la barre du haut (titre, recherche, outils), que les cadrages évitent aussi. */
    let hudHeight = $state(0);
    let inset = $derived.by(() => {
        const top = hudHeight ? hudHeight + 12 : 0;
        if (!sheetOpen) return { right: 0, bottom: 0, top };
        if (narrow.current) return { right: 0, bottom: Math.round(innerHeightValue() * 0.55), top };
        return { right: 470, bottom: 0, top };
    });

    function innerHeightValue() {
        return typeof window === "undefined" ? 800 : window.innerHeight;
    }

    /** Barre d'échelle, d'une longueur ronde. */
    let scale = $derived(zoom > 0 ? scaleBar(kmPerPx(data.travel) / zoom, narrow.current ? 80 : 110) : null);

    // ---------- Calques ----------

    const LAYERS: PlaceKind[] = ["capitale", "ville", "village", "interet", "territoire"];
    const LAYERS_KEY = "lf-carte-calques";
    const MODE_KEY = "lf-carte-mode";
    /** Sortes de lieux masquées, et « chemins » si les chemins le sont. */
    let hidden = $state<string[]>([]);
    let hiddenKinds = $derived(hidden.filter((k): k is PlaceKind => k !== "chemins"));
    let showRoutes = $derived(!hidden.includes("chemins"));
    let legendOpen = $state(false);

    function toggleLayer(kind: string) {
        hidden = hidden.includes(kind) ? hidden.filter((k) => k !== kind) : [...hidden, kind];
        remember(LAYERS_KEY, JSON.stringify(hidden));
    }

    function remember(key: string, value: string) {
        try {
            localStorage.setItem(key, value);
        } catch {
            // Stockage bloqué : le choix vaut pour cette visite.
        }
    }

    // ---------- Recherche ----------

    let query = $state("");
    let searchOpen = $state(false);
    const fold = (s: string) =>
        s
            .normalize("NFD")
            .replace(/\p{Diacritic}/gu, "")
            .toLowerCase();

    /** Lieux dont le nom correspond, puis lieux où vit un personnage qui correspond. */
    let results = $derived.by(() => {
        const q = fold(query.trim());
        if (!q) return [];
        const byName = shown.filter((p) => fold(p.name).includes(q)).map((p) => ({ place: p, detail: "" }));
        const named = new Set(byName.map((r) => r.place.id));
        const byPerson = shown
            .filter((p) => !named.has(p.id))
            .flatMap((p) => {
                const link = p.links.find((l) => fold(l.name).includes(q));
                return link ? [{ place: p, detail: `${link.name} · ${link.info}` }] : [];
            });
        return [...byName, ...byPerson].slice(0, 8);
    });

    function pick(place: MapPlaceView) {
        query = "";
        searchOpen = false;
        select(place.id, true);
    }

    // ---------- Navigation ----------

    function focusOn(place: MapPlaceView, instant = false) {
        if (!map) return;
        if (place.kind === "pays") {
            const zone = zoneById(place.zone);
            if (zone) map.focusBox(zone.bbox, { instant, maxZoom: 1.2 });
        } else if (place.kind === "territoire" && place.shape) {
            map.focusBox(boundsOf(place.shape.points), { instant, maxZoom: 1.8 });
        } else {
            map.focusPoint(place.x, place.y, narrow.current ? 0.8 : 1.2, instant);
        }
    }

    /** Cadre les pays ouverts (Augeaime et Saxifra au départ). */
    function fitOpen(instant = false) {
        const boxes = shown
            .filter((p) => p.kind === "pays" && p.visible && !p.locked)
            .map((p) => zoneById(p.zone)?.bbox)
            .filter((b): b is [number, number, number, number] => !!b);
        if (!boxes.length) return fitWorld(instant);
        const box: [number, number, number, number] = [
            Math.min(...boxes.map((b) => b[0])),
            Math.min(...boxes.map((b) => b[1])),
            Math.max(...boxes.map((b) => b[2])),
            Math.max(...boxes.map((b) => b[3])),
        ];
        map?.focusBox(box, { instant, maxZoom: 1.2 });
    }

    function fitWorld(instant = false) {
        map?.focusBox([0, 0, MAP_WIDTH, MAP_HEIGHT], { instant });
    }

    /** Cadre le trajet choisi (ou, sans chemin, ses deux bouts). */
    function fitTrip(instant = false) {
        if (!trip || !map) return;
        const points: Point[] = (tripChosen?.trip?.legs ?? []).flatMap((leg) => leg.points);
        for (const id of [trip.from, trip.to]) {
            const place = shown.find((p) => p.id === id);
            if (place) points.push([place.x, place.y]);
        }
        if (points.length) map.focusBox(boundsOf(points), { instant, maxZoom: 1.4 });
    }

    /** L'adresse suit ce qui est ouvert : un trajet, un lieu ou un chemin. */
    function syncUrl() {
        // L'adresse réelle : `page.url` ne suit pas toujours un `replaceState` précédent.
        const url = new URL(location.href);
        for (const key of ["lieu", "chemin", "de", "vers"]) url.searchParams.delete(key);
        if (trip) {
            if (trip.from !== null) url.searchParams.set("de", String(trip.from));
            if (trip.to !== null) url.searchParams.set("vers", String(trip.to));
        } else if (selectedId !== null) url.searchParams.set("lieu", String(selectedId));
        else if (selectedRouteId !== null) url.searchParams.set("chemin", String(selectedRouteId));
        if (url.href !== location.href) replaceState(url, page.state);
    }

    function select(id: number | null, fly = false) {
        // Pendant une fiche MJ ou un tracé, la carte sert à régler la forme : on ne change pas de lieu.
        if (form !== null || draft?.drawing) return;
        // Panneau Trajet ouvert : toucher un jeton le choisit comme départ ou arrivée.
        if (trip) {
            const place = id === null ? null : shown.find((p) => p.id === id);
            if (place && isPointKind(place.kind)) pickTripPlace(place.id);
            return;
        }
        selectedId = id;
        selectedRouteId = null;
        sheetExpanded = false;
        syncUrl();
        const place = id === null ? null : shown.find((p) => p.id === id);
        if (!place) return;
        if (fly) focusOn(place);
        // Touché sur la carte : il reste où il est, sauf si la fiche qui s'ouvre le cache.
        else if (place.kind !== "pays") map?.reveal(place.x, place.y);
    }

    function selectRoute(id: number) {
        if (form !== null || draft?.drawing || trip) return;
        selectedRouteId = id;
        selectedId = null;
        sheetExpanded = false;
        syncUrl();
    }

    function closeSheet() {
        if (trip) closeTrip();
        else if (selectedRouteId !== null) {
            selectedRouteId = null;
            syncUrl();
        } else select(null);
    }

    function ready() {
        const params = page.url.searchParams;
        const known = (raw: string | null) => {
            const id = Number(raw);
            return id && tripPlaces.some((p) => p.id === id) ? id : null;
        };
        const from = known(params.get("de"));
        const to = known(params.get("vers"));
        if (from !== null || to !== null) {
            trip = { from, to, mode: savedMode(), water: null };
            if (from !== null && to !== null) fitTrip(true);
            else fitOpen(true);
            return;
        }
        const route = shownRoutes.find((r) => r.id === Number(params.get("chemin")));
        if (route) {
            selectedRouteId = route.id;
            map?.focusBox(boundsOf(route.points), { instant: true, maxZoom: 1.4 });
            return;
        }
        const id = Number(params.get("lieu"));
        const place = id ? shown.find((p) => p.id === id) : null;
        if (place) {
            selectedId = place.id;
            focusOn(place, true);
        } else fitOpen(true);
    }

    // ---------- Trajet ----------

    function savedMode(): string | null {
        try {
            return localStorage.getItem(MODE_KEY);
        } catch {
            return null;
        }
    }

    function openTrip(from: number | null = null, to: number | null = null) {
        if (form !== null || draft?.drawing) return;
        selectedId = null;
        selectedRouteId = null;
        sheetExpanded = false;
        setTrip({ from, to, mode: trip?.mode ?? savedMode(), water: trip?.water ?? null });
    }

    function setTrip(next: TripState) {
        const before = trip;
        trip = next;
        if (next.mode && next.mode !== before?.mode) remember(MODE_KEY, next.mode);
        syncUrl();
        // Les deux bouts connus : on montre tout le trajet (pas quand on change seulement de mode).
        if (next.from !== null && next.to !== null && (next.from !== before?.from || next.to !== before?.to)) fitTrip();
    }

    function pickTripPlace(id: number) {
        if (!trip) return;
        if (trip.from === null && id !== trip.to) setTrip({ ...trip, from: id });
        else if (id !== trip.from) setTrip({ ...trip, to: id });
    }

    function closeTrip() {
        trip = null;
        syncUrl();
    }

    // ---------- Actions du MJ ----------

    async function post(action: string, body: FormData): Promise<{ id?: number | null } | null> {
        busy = true;
        error = "";
        try {
            const res = await fetch(`?/${action}`, {
                method: "POST",
                body,
                headers: { "x-sveltekit-action": "true", accept: "application/json" },
            });
            const result = deserialize(await res.text());
            if (result.type === "failure") {
                error = String((result.data as { error?: string } | undefined)?.error ?? "Enregistrement refusé.");
                return null;
            }
            if (result.type === "error") {
                error = (result.error as { message?: string } | undefined)?.message ?? "Le serveur a rencontré une erreur.";
                return null;
            }
            if (result.type === "redirect") {
                location.href = result.location;
                return null;
            }
            await invalidateAll();
            return (result.data ?? {}) as { id?: number | null };
        } catch {
            error = "Le serveur ne répond pas. Réessaie dans un instant.";
            return null;
        } finally {
            busy = false;
            // Les fiches et le panneau Trajet montrent l'erreur eux-mêmes.
            if (error && form === null && trip === null) flash(error);
        }
    }

    let noticeTimer = 0;
    function flash(text: string) {
        notice = text;
        clearTimeout(noticeTimer);
        noticeTimer = window.setTimeout(() => (notice = ""), 4000);
    }

    function setEditing(on: boolean) {
        editing = on;
        tool = "select";
        if (!on) closeForm();
        if (on) {
            preview = false;
            if (trip) closeTrip();
        }
    }

    function setPreview(on: boolean) {
        preview = on;
        if (on) setEditing(false);
    }

    function chooseTool(next: MapTool) {
        closeForm();
        tool = tool === next ? "select" : next;
        if (tool !== "select") {
            selectedId = null;
            selectedRouteId = null;
            syncUrl();
        }
    }

    function placeAt(kind: PlaceDraft["kind"], x: number, y: number) {
        closeForm();
        selectedId = null;
        selectedRouteId = null;
        draft = { id: null, kind, x, y, points: [], drawing: false };
        form = { type: "place", id: "new" };
        tool = "select";
    }

    function changeDraft(next: PlaceDraft) {
        if (!draft && next.drawing) {
            selectedId = null;
            selectedRouteId = null;
            syncUrl();
        }
        draft = next;
    }

    /** Points qu'il faut au moins : trois pour un territoire, deux pour un chemin. */
    const minPoints = (d: PlaceDraft) => (d.kind === "chemin" ? 2 : 3);

    function finishDraw() {
        if (!draft || draft.points.length < minPoints(draft)) return;
        draft = { ...draft, drawing: false };
        form = { type: draft.kind === "chemin" ? "route" : "place", id: "new" };
        tool = "select";
    }

    function undoPoint() {
        if (!draft) return;
        const points = draft.points.slice(0, -1);
        draft = points.length ? { ...draft, points } : null;
    }

    function startEdit() {
        editing = true;
        preview = false;
        tool = "select";
        error = "";
        sheetExpanded = true;
    }

    function edit() {
        const place = data.places.find((p) => p.id === selectedId);
        if (!place) return;
        startEdit();
        draft = { id: place.id, kind: place.kind, x: place.x, y: place.y, points: (place.shape?.points ?? []).map((p) => [...p] as Point), drawing: false };
        form = { type: "place", id: place.id };
    }

    function editRoute() {
        const route = data.routes.find((r) => r.id === selectedRouteId);
        if (!route) return;
        startEdit();
        const [x, y] = route.points[0];
        draft = { id: route.id, kind: "chemin", x, y, points: route.points.map((p) => [...p] as Point), drawing: false };
        form = { type: "route", id: route.id };
    }

    function closeForm() {
        form = null;
        draft = null;
        error = "";
    }

    async function save(body: FormData) {
        const result = await post("save", body);
        if (!result) return;
        const id = typeof result.id === "number" ? result.id : null;
        closeForm();
        if (id) {
            selectedId = id;
            selectedRouteId = null;
            syncUrl();
        }
    }

    async function saveRoute(body: FormData) {
        const result = await post("route", body);
        if (!result) return;
        const id = typeof result.id === "number" ? result.id : null;
        closeForm();
        if (id) {
            selectedRouteId = id;
            selectedId = null;
            syncUrl();
        }
    }

    async function move(id: number, x: number, y: number) {
        const body = new FormData();
        body.set("id", String(id));
        body.set("x", String(x));
        body.set("y", String(y));
        await post("move", body);
    }

    async function toggleVisible() {
        if (!selected) return;
        const body = new FormData();
        body.set("id", String(selected.id));
        if (!selected.visible) body.set("visible", "on");
        await post("visible", body);
    }

    async function toggleRouteVisible() {
        if (!selectedRoute) return;
        const body = new FormData();
        body.set("id", String(selectedRoute.id));
        if (!selectedRoute.visible) body.set("visible", "on");
        await post("routeVisible", body);
    }

    async function remove() {
        if (!formPlace || !confirm(`Supprimer « ${formPlace.name} » de la carte ?`)) return;
        const body = new FormData();
        body.set("id", String(formPlace.id));
        const result = await post("remove", body);
        if (!result) return;
        closeForm();
        selectedId = null;
        syncUrl();
    }

    async function removeRoute() {
        if (!formRoute || !confirm(`Supprimer ce chemin de la carte ?`)) return;
        const body = new FormData();
        body.set("id", String(formRoute.id));
        const result = await post("routeRemove", body);
        if (!result) return;
        closeForm();
        selectedRouteId = null;
        syncUrl();
    }

    async function saveTravel(body: FormData): Promise<boolean> {
        const result = await post("travel", body);
        if (result) flash("Réglages des trajets enregistrés.");
        return !!result;
    }

    function keydown(e: KeyboardEvent) {
        if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
        if (draft?.drawing) draft = null;
        else if (tool !== "select") tool = "select";
        else if (legendOpen) legendOpen = false;
        else if (form === null && sheetOpen) closeSheet();
    }

    onMount(() => {
        try {
            const saved = JSON.parse(localStorage.getItem(LAYERS_KEY) ?? "[]");
            if (Array.isArray(saved)) hidden = saved.filter((k) => typeof k === "string");
        } catch {
            // Rien de gardé.
        }

        // Pendant une partie, le MJ ouvre un pays ou montre un lieu : la carte des joueurs suit.
        const refresh = () => {
            if (document.visibilityState === "visible" && !editing && form === null) invalidateAll();
        };
        const timer = window.setInterval(refresh, 45_000);
        document.addEventListener("visibilitychange", refresh);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", refresh);
            clearTimeout(noticeTimer);
        };
    });

    const TOOL_HINTS: Record<MapTool, string> = {
        select: "Touche un lieu ou un chemin pour l'ouvrir, glisse un jeton pour le déplacer.",
        capitale: "Touche la carte pour poser une capitale.",
        ville: "Touche la carte pour poser une ville.",
        village: "Touche la carte pour poser un village.",
        interet: "Touche la carte pour poser un point d'intérêt.",
        territoire: "Touche la carte point par point pour tracer le territoire ; le bord peut déborder en mer.",
        chemin: "Pars d'un lieu (ou d'un autre chemin), touche la carte point par point, puis touche le dernier point pour finir.",
    };

    let sheetLabel = $derived(
        form?.type === "route" ? "Fiche du chemin" : form ? "Fiche du lieu" : trip ? "Trajet" : selectedRoute ? "Fiche du chemin" : "Fiche du lieu",
    );
</script>

<svelte:head>
    <title>Carte d'Arthera : Last Fragment</title>
</svelte:head>

<svelte:window onkeydown={keydown} />

<main class="carte" class:sheet-open={sheetOpen} style="--hud-h: {hudHeight}px">
    <ArtheraMap
        bind:this={map}
        bind:zoom
        places={shown}
        routes={shownRoutes}
        {selectedId}
        {selectedRouteId}
        {editing}
        {tool}
        {draft}
        {hiddenKinds}
        {showRoutes}
        trip={tripOverlay}
        {playerView}
        {inset}
        onSelect={(id) => select(id)}
        onSelectRoute={selectRoute}
        onPlace={placeAt}
        onMove={move}
        onDraft={changeDraft}
        onFinishDraw={finishDraw}
        onReady={ready}
    />

    <div class="hud top" bind:clientHeight={hudHeight}>
        <div class="title-search">
            <h1>Carte d'Arthera</h1>
            <div class="search-row">
                <div class="search" class:open={searchOpen && results.length > 0}>
                    <input
                        type="search"
                        bind:value={query}
                        placeholder="Chercher un lieu, un personnage…"
                        aria-label="Chercher un lieu ou un personnage"
                        autocomplete="off"
                        onfocus={() => (searchOpen = true)}
                        onblur={() => setTimeout(() => (searchOpen = false), 150)}
                        onkeydown={(e) => e.key === "Enter" && results[0] && pick(results[0].place)}
                    />
                    {#if searchOpen && results.length > 0}
                        <ul class="results" role="listbox">
                            {#each results as r (r.place.id)}
                                <li>
                                    <button type="button" onmousedown={(e) => e.preventDefault()} onclick={() => pick(r.place)}>
                                        <PlaceIcon place={r.place} size={22} />
                                        <span>
                                            <strong>{r.place.name}</strong>
                                            <small>{r.detail || KIND_LABELS[r.place.kind]}</small>
                                        </span>
                                    </button>
                                </li>
                            {/each}
                        </ul>
                    {:else if searchOpen && query.trim()}
                        <p class="results empty">Aucun lieu de ce nom.</p>
                    {/if}
                </div>
                <button
                    type="button"
                    class="trip-button"
                    class:on={trip !== null}
                    onclick={() => (trip ? closeTrip() : openTrip())}
                    aria-pressed={trip !== null}
                    title="Trajet : combien de temps d'un lieu à l'autre"
                >
                    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                        <circle cx="4.5" cy="15.5" r="2.2" />
                        <circle cx="15.5" cy="4.5" r="2.2" />
                        <path d="M6.5 14 C10 13 7 8 11 7.5 S13 6 13.6 5.6" />
                    </svg>
                    <span>Trajet</span>
                </button>
            </div>
        </div>

        {#if isAdmin}
            <div class="mj-bar" role="toolbar" aria-label="Outils du MJ">
                <button type="button" class="chip" class:on={editing} onclick={() => setEditing(!editing)} aria-pressed={editing}>
                    ✎ Éditer
                </button>
                <button type="button" class="chip" class:on={preview} onclick={() => setPreview(!preview)} aria-pressed={preview}>
                    👁 Vue joueur
                </button>
            </div>
        {/if}
    </div>

    {#if isAdmin && editing}
        <div class="hud palette" role="toolbar" aria-label="Ajouter sur la carte">
            {#each CREATABLE_KINDS as kind (kind)}
                <button
                    type="button"
                    class="chip tool"
                    class:on={tool === kind}
                    onclick={() => chooseTool(kind)}
                    aria-pressed={tool === kind}
                    title="Ajouter : {KIND_LABELS[kind]}"
                >
                    {#if isPointKind(kind)}
                        <MarkerIcon {kind} size={20} />
                    {:else}
                        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" class="poly-icon">
                            <path d="M3 6 L10 2 L17 7 L15 17 L5 15 Z" />
                        </svg>
                    {/if}
                    <span>{KIND_LABELS[kind]}</span>
                </button>
            {/each}
            <button
                type="button"
                class="chip tool"
                class:on={tool === "chemin"}
                onclick={() => chooseTool("chemin")}
                aria-pressed={tool === "chemin"}
                title="Ajouter : Chemin"
            >
                <RouteIcon kind="route" size={20} />
                <span>Chemin</span>
            </button>
        </div>
    {/if}

    {#if editing && !draft?.drawing && form === null}
        <p class="hud hint">{TOOL_HINTS[tool]}</p>
    {/if}

    {#if draft?.drawing}
        <div class="hud drawing-bar" role="group" aria-label={draft.kind === "chemin" ? "Tracé du chemin" : "Tracé du territoire"}>
            <span>{draft.points.length} point{draft.points.length > 1 ? "s" : ""}</span>
            <button type="button" class="btn btn-small" onclick={undoPoint}>Retirer le dernier</button>
            <button type="button" class="btn btn-small btn-accent" onclick={finishDraw} disabled={draft.points.length < minPoints(draft)}>
                Terminer
            </button>
            <button type="button" class="btn btn-small" onclick={() => (draft = null)}>Abandonner</button>
        </div>
    {/if}

    {#if notice}
        <p class="hud notice" role="status">{notice}</p>
    {/if}

    <div class="hud legend">
        <button type="button" class="round" onclick={() => (legendOpen = !legendOpen)} aria-expanded={legendOpen} aria-label="Calques" title="Calques">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 2 L18 6.5 L10 11 L2 6.5 Z" />
                <path d="M2 10 L10 14.5 L18 10" />
                <path d="M2 13.5 L10 18 L18 13.5" />
            </svg>
        </button>
        {#if legendOpen}
            <div class="layers" role="group" aria-label="Lieux affichés">
                {#each LAYERS as kind (kind)}
                    <label>
                        <input type="checkbox" checked={!hidden.includes(kind)} onchange={() => toggleLayer(kind)} />
                        <MarkerIcon {kind} size={22} />
                        <span>{KIND_PLURALS[kind]}</span>
                    </label>
                {/each}
                <label>
                    <input type="checkbox" checked={showRoutes} onchange={() => toggleLayer("chemins")} />
                    <RouteIcon kind="route" size={22} />
                    <span>Chemins</span>
                </label>
            </div>
        {/if}
    </div>

    {#if scale && !playerView}
        <div class="hud scale" aria-hidden="true">
            <span class="bar" style="width: {scale.px}px"></span>
            <span>{formatKm(scale.km)}</span>
        </div>
    {/if}

    <div class="hud zoom" aria-label="Zoom">
        <button type="button" class="round" onclick={() => map?.zoomBy(1.6)} aria-label="Zoomer">+</button>
        <button type="button" class="round" onclick={() => map?.zoomBy(1 / 1.6)} aria-label="Dézoomer">−</button>
        <button type="button" class="round small" onclick={() => fitOpen()} aria-label="Recadrer sur les terres ouvertes" title="Terres ouvertes">⌂</button>
        <button type="button" class="round small" onclick={() => fitWorld()} aria-label="Voir tout le monde" title="Tout Arthera">◎</button>
    </div>

    {#if sheetOpen}
        <aside class="sheet-panel" class:expanded={sheetExpanded} aria-label={sheetLabel}>
            <div class="sheet-head">
                <button
                    type="button"
                    class="handle"
                    onclick={() => (sheetExpanded = !sheetExpanded)}
                    aria-label={sheetExpanded ? "Réduire la fiche" : "Agrandir la fiche"}
                ></button>
                {#if form === null}
                    <button type="button" class="close" onclick={closeSheet} aria-label={trip ? "Fermer le trajet" : "Fermer la fiche"}>✕</button>
                {/if}
            </div>
            <div class="sheet-scroll">
                {#if form?.type === "place" && draft}
                    {#key form.id}
                        <PlaceForm
                            place={formPlace}
                            {draft}
                            characters={data.characters}
                            {busy}
                            {error}
                            onSubmit={save}
                            onCancel={closeForm}
                            onDelete={remove}
                            onKind={(kind) => draft && (draft = { ...draft, kind })}
                            onInk={(ink) => draft && (draft = { ...draft, ink })}
                        />
                    {/key}
                {:else if form?.type === "route" && draft}
                    {#key form.id}
                        <RouteForm
                            route={formRoute}
                            {draft}
                            places={data.places}
                            routes={data.routes}
                            settings={data.travel}
                            {busy}
                            {error}
                            onSubmit={saveRoute}
                            onCancel={closeForm}
                            onDelete={removeRoute}
                        />
                    {/key}
                {:else if trip}
                    <TripPanel
                        places={tripPlaces}
                        {trip}
                        results={tripResults}
                        chosen={tripChosen}
                        settings={data.travel}
                        isAdmin={isAdmin && !preview}
                        {busy}
                        {error}
                        onChange={setTrip}
                        onSaveSettings={saveTravel}
                    />
                {:else if selectedRoute}
                    <RouteSheet
                        route={selectedRoute}
                        places={shown}
                        {network}
                        settings={data.travel}
                        isAdmin={isAdmin && !preview}
                        blocked={blockedRoutes.has(selectedRoute.id)}
                        {busy}
                        onSelectPlace={(id) => select(id, true)}
                        onEdit={editRoute}
                        onToggleVisible={toggleRouteVisible}
                    />
                {:else if selected}
                    <PlaceSheet
                        place={selected}
                        places={shown}
                        isAdmin={isAdmin && !preview}
                        {busy}
                        onSelect={(id) => select(id, true)}
                        onEdit={edit}
                        onToggleVisible={toggleVisible}
                        onTrip={(end) => (end === "from" ? openTrip(selected!.id, null) : openTrip(null, selected!.id))}
                    />
                {/if}
            </div>
        </aside>
    {/if}
</main>

<style>
    /* La carte prend tout l'écran sous l'en-tête (91 px) ; sur téléphone, l'en-tête est un menu flottant. */
    .carte {
        position: relative;
        height: calc(100dvh - 91px);
        overflow: hidden;
        /* « clip » : rien ne peut faire défiler la carte, pas même un champ qui prend le focus. */
        overflow: clip;
        --hud-bg: rgba(20, 20, 20, 0.86);
    }

    .hud {
        position: absolute;
        z-index: 5;
    }

    /* ---------- Titre, recherche, outils ---------- */

    .top {
        top: 1rem;
        left: 1rem;
        right: 1rem;
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 1rem;
        pointer-events: none;
    }

    .top > * {
        pointer-events: auto;
    }

    .title-search {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        width: min(22rem, 100%);
    }

    h1 {
        font-family: var(--titleFont);
        font-size: 1.7rem;
        font-weight: normal;
        letter-spacing: 0.06em;
        text-shadow:
            0 0 8px #141414,
            0 0 3px #141414;
        pointer-events: none;
    }

    .search-row {
        display: flex;
        gap: 0.4rem;
    }

    .search {
        position: relative;
        flex: 1;
        min-width: 0;
    }

    .trip-button {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        height: 42px;
        padding: 0 0.9rem 0 0.7rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: var(--hud-bg);
        color: var(--foreground);
        font: inherit;
        font-size: 0.92rem;
        cursor: pointer;
        backdrop-filter: blur(4px);
        transition: var(--transition);
    }

    .trip-button svg circle {
        fill: none;
        stroke: currentColor;
        stroke-width: 1.5;
    }

    .trip-button svg path {
        fill: none;
        stroke: currentColor;
        stroke-width: 1.5;
        stroke-dasharray: 2.5 2;
        stroke-linecap: round;
    }

    .trip-button:hover,
    .trip-button:focus-visible {
        border-color: var(--accent);
        color: var(--accent);
    }

    .trip-button.on {
        border-color: var(--accent);
        background: var(--accent);
        color: var(--background);
    }

    .search input {
        width: 100%;
        height: 42px;
        padding: 0 1.1rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: var(--hud-bg);
        color: var(--foreground);
        font-size: 1rem;
        backdrop-filter: blur(4px);
    }

    .search input::placeholder {
        color: var(--muted);
    }

    .search input:focus {
        outline: none;
        border-color: var(--accent);
    }

    .results {
        position: absolute;
        top: calc(100% + 0.3rem);
        left: 0;
        right: 0;
        max-height: 60vh;
        overflow-y: auto;
        padding: 0.3rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: var(--hud-bg);
        backdrop-filter: blur(6px);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    }

    .results.empty {
        padding: 0.7rem 0.9rem;
        font-size: 0.9rem;
        color: var(--muted);
    }

    .results button {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 0.6rem;
        padding: 0.45rem 0.55rem;
        border: 0;
        border-radius: var(--radius);
        background: none;
        color: var(--foreground);
        font: inherit;
        text-align: left;
        cursor: pointer;
        --marker-fill: #1b1b1b;
        --marker-ink: var(--secondary);
    }

    .results button:hover,
    .results button:focus-visible {
        background: rgba(229, 184, 204, 0.12);
    }

    .results span {
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
        min-width: 0;
    }

    .results strong {
        font-family: var(--titleFont);
        font-size: 1.05rem;
    }

    .results small {
        font-size: 0.78rem;
        color: var(--muted);
    }

    .mj-bar {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        align-items: center;
        gap: 0.35rem;
        max-width: 60%;
    }

    .chip {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        padding: 0.4rem 0.75rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: var(--hud-bg);
        color: var(--foreground);
        font: inherit;
        font-size: 0.88rem;
        cursor: pointer;
        white-space: nowrap;
        transition: var(--transition);
        --marker-fill: #1b1b1b;
        --marker-ink: var(--secondary);
    }

    .chip.tool {
        padding-left: 0.35rem;
    }

    .chip:hover,
    .chip:focus-visible {
        border-color: var(--accent);
    }

    /* Outil choisi : fond rose, ses icônes passent au trait sombre pour rester lisibles. */
    .chip.on {
        border-color: var(--accent);
        background: var(--accent);
        color: var(--background);
        --marker-ink: #1b1b1b;
        --marker-fill: transparent;
        --route-ink: #1b1b1b;
    }

    /* Outils d'ajout du MJ : une palette sur la gauche, sous la recherche. */
    .palette {
        top: calc(1rem + var(--hud-h) + 0.6rem);
        left: 1rem;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 0.35rem;
    }

    .poly-icon path {
        fill: color-mix(in srgb, var(--secondary) 25%, transparent);
        stroke: var(--secondary);
        stroke-width: 1.6;
        stroke-dasharray: 3 2;
    }

    .chip.on .poly-icon path {
        fill: rgba(27, 27, 27, 0.2);
        stroke: #1b1b1b;
    }

    .hint,
    .notice {
        left: 50%;
        bottom: 1rem;
        transform: translateX(-50%);
        max-width: min(34rem, calc(100% - 2rem));
        padding: 0.5rem 1rem;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: var(--hud-bg);
        font-size: 0.88rem;
        text-align: center;
        line-height: 1.3;
        pointer-events: none;
    }

    .notice {
        bottom: 4rem;
        border-color: var(--accent);
        color: var(--accent);
    }

    .drawing-bar {
        left: 50%;
        bottom: 1rem;
        transform: translateX(-50%);
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
        padding: 0.5rem 0.8rem;
        border: 1px solid var(--accent);
        border-radius: var(--radius);
        background: var(--hud-bg);
        font-size: 0.9rem;
    }

    /* ---------- Calques et zoom ---------- */

    .round {
        width: 2.6rem;
        height: 2.6rem;
        display: grid;
        place-items: center;
        border: 1px solid var(--border);
        border-radius: 50%;
        background: var(--hud-bg);
        color: var(--foreground);
        font-size: 1.4rem;
        line-height: 1;
        cursor: pointer;
        transition: var(--transition);
    }

    .round.small {
        font-size: 1.1rem;
    }

    .round:hover,
    .round:focus-visible {
        border-color: var(--accent);
        color: var(--accent);
    }

    .round svg path {
        fill: none;
        stroke: currentColor;
        stroke-width: 1.5;
        stroke-linejoin: round;
    }

    .legend {
        left: 1rem;
        bottom: 1rem;
        display: flex;
        flex-direction: column-reverse;
        align-items: flex-start;
        gap: 0.5rem;
    }

    .layers {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        padding: 0.7rem 0.9rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: var(--hud-bg);
        --marker-fill: #1b1b1b;
        --marker-ink: var(--secondary);
    }

    .layers label {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.92rem;
        cursor: pointer;
    }

    .zoom {
        right: 1rem;
        bottom: 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    /* Échelle, au-dessus des boutons du zoom (l'aide du MJ occupe le bas). */
    .scale {
        right: 1rem;
        bottom: calc(1rem + 4 * 2.6rem + 3 * 0.4rem + 0.7rem);
        display: flex;
        flex-direction: row-reverse;
        align-items: center;
        gap: 0.45rem;
        font-size: 0.8rem;
        color: var(--foreground);
        text-shadow:
            0 0 4px #141414,
            0 0 2px #141414;
        pointer-events: none;
    }

    .scale .bar {
        height: 7px;
        border: 1.5px solid var(--foreground);
        border-top: 0;
        box-shadow: 0 1px 2px #141414;
    }

    .sheet-open .zoom,
    .sheet-open .scale {
        right: calc(470px + 1rem);
    }

    /* La fiche occupe la droite : les outils du MJ passent à sa gauche. */
    .sheet-open .top {
        right: calc(470px + 1rem);
    }

    @media (max-width: 1200px) {
        .sheet-open h1 {
            display: none;
        }
    }

    .hint {
        max-width: min(34rem, calc(100% - 9rem));
    }

    .sheet-open .hint {
        left: calc((100% - 470px) / 2);
        max-width: min(30rem, calc(100% - 470px - 9rem));
    }

    /* ---------- Fiche ---------- */

    .sheet-panel {
        position: absolute;
        z-index: 6;
        top: 1rem;
        right: 1rem;
        bottom: 1rem;
        width: 450px;
        display: flex;
        flex-direction: column;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: rgba(22, 22, 22, 0.95);
        backdrop-filter: blur(6px);
        box-shadow: -8px 0 30px rgba(0, 0, 0, 0.45);
        animation: slide-in 0.25s ease-out;
    }

    @keyframes slide-in {
        from {
            transform: translateX(20px);
            opacity: 0;
        }
    }

    .sheet-head {
        position: relative;
        flex-shrink: 0;
        height: 2.2rem;
    }

    .handle {
        display: none;
    }

    .close {
        position: absolute;
        top: 0.5rem;
        right: 0.6rem;
        width: 2rem;
        height: 2rem;
        border: 0;
        border-radius: 50%;
        background: none;
        color: var(--muted);
        font-size: 1.1rem;
        cursor: pointer;
    }

    .close:hover,
    .close:focus-visible {
        color: var(--accent);
    }

    .sheet-scroll {
        flex: 1;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 0 1.4rem 1.4rem;
        scrollbar-width: thin;
        scrollbar-color: var(--primary) transparent;
    }

    /* ---------- Téléphone ---------- */

    @media (max-width: 760px) {
        .top {
            top: 0.75rem;
            left: 0.75rem;
            right: 0.75rem;
            flex-direction: column;
            gap: 0.5rem;
        }

        .title-search {
            /* Le bouton du menu flotte en haut à droite. */
            width: calc(100% - 4.5rem);
        }

        h1 {
            font-size: 1.35rem;
        }

        .mj-bar {
            max-width: 100%;
            flex-wrap: nowrap;
            justify-content: flex-start;
            overflow-x: auto;
            scrollbar-width: none;
            padding-bottom: 0.2rem;
        }

        .palette {
            top: calc(0.75rem + var(--hud-h) + 0.4rem);
            left: 0.75rem;
            right: 0.75rem;
            flex-direction: row;
            overflow-x: auto;
            scrollbar-width: none;
            padding-bottom: 0.2rem;
        }


        .chip.tool span {
            display: none;
        }

        .legend {
            left: 0.75rem;
            bottom: 0.75rem;
        }

        .zoom {
            right: 0.75rem;
            bottom: 0.75rem;
        }

        .sheet-open .zoom,
        .sheet-open .legend,
        .sheet-open .scale,
        .sheet-open .hint {
            display: none;
        }

        .scale {
            right: 0.75rem;
            bottom: calc(0.75rem + 4 * 2.6rem + 3 * 0.4rem + 0.6rem);
        }

        .trip-button {
            padding: 0 0.75rem;
        }

        .trip-button span {
            display: none;
        }

        .sheet-open .top {
            right: 0.75rem;
        }

        /* L'aide se range sous la palette, où elle a toute la largeur. */
        .hint {
            top: calc(0.75rem + var(--hud-h) + 3.3rem);
            bottom: auto;
            left: 0.75rem;
            right: 0.75rem;
            transform: none;
            max-width: none;
            border-radius: var(--radius);
            font-size: 0.8rem;
        }

        .sheet-panel {
            top: auto;
            left: 0;
            right: 0;
            bottom: 0;
            width: auto;
            max-height: 55dvh;
            border-radius: 14px 14px 0 0;
            border-bottom: 0;
            box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.5);
            animation: slide-up 0.25s ease-out;
            transition: max-height 0.25s ease;
        }

        .sheet-panel.expanded {
            max-height: 88dvh;
        }

        @keyframes slide-up {
            from {
                transform: translateY(30px);
                opacity: 0;
            }
        }

        .handle {
            display: block;
            position: absolute;
            left: 50%;
            top: 0;
            transform: translateX(-50%);
            width: 6rem;
            height: 100%;
            border: 0;
            background: none;
            cursor: pointer;
        }

        .handle::before {
            content: "";
            position: absolute;
            left: 50%;
            top: 0.7rem;
            width: 2.8rem;
            height: 4px;
            transform: translateX(-50%);
            border-radius: 2px;
            background: var(--muted);
        }

        .sheet-scroll {
            padding: 0 1rem 1.25rem;
        }

        .drawing-bar,
        .notice {
            bottom: calc(0.75rem + env(safe-area-inset-bottom));
        }
    }

    @media (max-width: 600px) {
        .carte {
            height: 100dvh;
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .sheet-panel {
            animation: none;
        }
    }
</style>
