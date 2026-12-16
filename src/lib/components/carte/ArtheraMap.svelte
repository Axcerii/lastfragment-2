<script lang="ts">
    // Carte d'Arthera : le dessin de la carte du monde, ses pays, les territoires et les jetons.
    //
    // Le dessin et les zones sont un SVG dont la `viewBox` suit le cadrage (net à tout zoom) ; les
    // jetons et les noms sont du HTML posé par-dessus, à taille fixe à l'écran. Un doigt (ou la
    // souris) fait glisser la carte, deux doigts zooment, la molette aussi. Un appui court choisit.
    //
    // En édition (MJ) : les jetons se glissent, un appui avec un outil pose un jeton ou un sommet de
    // territoire, les sommets du territoire en cours se glissent (et s'aimantent à ceux des autres
    // territoires, pour que deux voisins partagent leur frontière). Un chemin se trace de même, en
    // tracé ouvert : ses sommets s'aimantent aux jetons, puis aux sommets des autres chemins, pour
    // que le réseau se tienne. Le trajet choisi (panneau Trajet) se dessine par-dessus.
    import { onMount } from "svelte";
    import RuneName from "$lib/components/personnages/RuneName.svelte";
    import { runeName } from "$lib/game/labels";
    import { countryOfPolygon, nearestPoint, pointsPath, ringsPath, TERRITORY_COLUMN_WIDTH } from "$lib/carte/geometry";
    import { KIND_LABELS, MARKER_SIZE, MARKER_ZOOM, isDark, isPointKind, markerStyle, type PlaceKind, type PointKind } from "$lib/carte/kinds";
    import type { MapPlaceView, MapTool, PlaceDraft } from "$lib/carte/types";
    import { ROUTE_LABELS, type MapRouteView } from "$lib/carte/trajets";
    import { LINES_IMAGE, MAP_HEIGHT, MAP_WIDTH, ZONES, ZONE_COLORS, zoneById, type Point } from "$lib/carte/zones";
    import { between, clampView, fitBox, MAX_ZOOM, toMap, zoomAt, type View } from "$lib/carte/view";
    import MarkerIcon from "./MarkerIcon.svelte";

    let {
        places,
        routes = [],
        selectedId = null,
        selectedRouteId = null,
        editing = false,
        tool = "select",
        draft = null,
        hiddenKinds = [],
        showRoutes = true,
        trip = null,
        playerView = true,
        inset = { right: 0, bottom: 0 },
        zoom = $bindable(0),
        onSelect,
        onSelectRoute,
        onPlace,
        onMove,
        onDraft,
        onFinishDraw,
        onReady,
    }: {
        places: MapPlaceView[];
        routes?: MapRouteView[];
        selectedId?: number | null;
        selectedRouteId?: number | null;
        showRoutes?: boolean;
        /** Trajet à montrer : ses tronçons (par la terre, sur l'eau) et les lieux de départ et d'arrivée. */
        trip?: { legs: { points: Point[]; water: boolean }[]; ends: number[] } | null;
        /** Zoom courant (px d'écran par px du dessin), pour l'échelle de la page. */
        zoom?: number;
        editing?: boolean;
        tool?: MapTool;
        draft?: PlaceDraft | null;
        hiddenKinds?: PlaceKind[];
        /** Les pays fermés sont voilés (joueur, ou MJ en aperçu joueur). Sinon, juste hachurés. */
        playerView?: boolean;
        /** Place prise par la fiche ouverte et la barre du haut (px), que les cadrages évitent. */
        inset?: { right: number; bottom: number; top?: number };
        onSelect: (id: number | null) => void;
        onSelectRoute?: (id: number) => void;
        onPlace?: (kind: PointKind, x: number, y: number) => void;
        onMove?: (id: number, x: number, y: number) => void;
        onDraft?: (draft: PlaceDraft) => void;
        onFinishDraw?: () => void;
        /** La carte connaît sa taille : on peut la cadrer. */
        onReady?: () => void;
    } = $props();

    const MAP = { width: MAP_WIDTH, height: MAP_HEIGHT };
    /** Taille du nom latin d'un pays et plus grande taille de sa colonne en Artrish (px du dessin). */
    const COUNTRY_NAME = 46;
    const COUNTRY_RUNE = 56;
    const TERRITORY_NAME = 30;
    /** Zoom à partir duquel les territoires montrent leur nom. */
    const TERRITORY_NAMES = 0.3;
    /** Distance (px d'écran) sous laquelle un sommet s'aimante à celui d'un autre territoire. */
    const SNAP = 14;
    /** Déplacement (px) au-delà duquel un appui devient un glissé. */
    const DRAG = 6;

    // Contours des pays, calculés une fois.
    const ZONE_PATHS = new Map(ZONES.map((z) => [z.id, ringsPath(z.rings)]));

    let container = $state<HTMLDivElement | null>(null);
    let width = $state(0);
    let height = $state(0);
    let view = $state<View>({ x: 0, y: 0, k: 0.3 });
    let viewport = $derived({ width, height });

    $effect(() => {
        zoom = view.k;
    });

    /** Lieu ou chemin modifié par le brouillon (leurs identifiants ne se mélangent pas). */
    let draftPlaceId = $derived(draft && draft.kind !== "chemin" ? draft.id : null);
    let draftRouteId = $derived(draft?.kind === "chemin" ? draft.id : null);

    /** Couleur du symbole d'un lieu, celle choisie dans sa fiche ouverte si le MJ vient d'en changer. */
    const inkOf = (p: MapPlaceView) => (draft && draftPlaceId === p.id && draft.ink !== undefined ? draft.ink : p.ink);

    // ---------- Lieux à dessiner ----------

    let countries = $derived(
        places
            .filter((p) => p.kind === "pays" && zoneById(p.zone))
            .map((p) => {
                const zone = zoneById(p.zone)!;
                return { place: p, zone, d: ZONE_PATHS.get(zone.id) ?? "", color: p.color ?? ZONE_COLORS[zone.id] ?? "#cfdfc4" };
            }),
    );

    let territories = $derived(
        places
            .filter((p) => p.kind === "territoire" && p.shape && p.shape.points.length >= 3 && p.id !== draftPlaceId)
            .filter((p) => !hiddenKinds.includes("territoire") || p.id === selectedId)
            .map((p) => ({ place: p, d: pointsPath(p.shape!.points), color: p.color ?? "#d2b674" })),
    );

    let markers = $derived(places.filter((p) => isPointKind(p.kind)));

    /**
     * Où s'aimante un sommet. Territoire : aux sommets des autres territoires. Chemin : aux jetons
     * d'abord, puis aux sommets des autres chemins (un croisement relie les deux chemins).
     */
    let routeMode = $derived(draft ? draft.kind === "chemin" : tool === "chemin");
    let snapPrimary = $derived(
        routeMode
            ? markers.map((p) => [p.x, p.y] as Point)
            : places.filter((p) => p.kind === "territoire" && p.shape && p.id !== draftPlaceId).flatMap((p) => p.shape!.points),
    );
    let snapSecondary = $derived(routeMode ? routes.filter((r) => r.id !== draftRouteId).flatMap((r) => r.points) : []);

    // ---------- Chemins ----------

    let shownRoutes = $derived(
        routes
            .filter((r) => r.id !== draftRouteId && (showRoutes || r.id === selectedRouteId))
            .map((r) => ({ route: r, d: pointsPath(r.points, false) })),
    );
    let selectedRoute = $derived(shownRoutes.find((r) => r.route.id === selectedRouteId) ?? null);
    let tripPaths = $derived((trip?.legs ?? []).map((leg) => ({ d: pointsPath(leg.points, false), water: leg.water })));

    let selected = $derived(places.find((p) => p.id === selectedId) ?? null);
    /** Contour du lieu choisi ; celui d'un territoire est rogné par la côte, comme sa teinte. */
    let selectedOutline = $derived.by(() => {
        if (!selected) return null;
        if (selected.kind === "pays") return { d: ZONE_PATHS.get(selected.zone ?? "") ?? "", clip: null };
        if (selected.kind === "territoire" && selected.shape && selected.id !== draftPlaceId)
            return { d: pointsPath(selected.shape.points), clip: selected.country };
        return null;
    });

    // ---------- Noms ----------

    // Longueur d'un nom écrit en Artrish à 100 px (colonne verticale : les signes sont couchés, la
    // hauteur de la colonne est la largeur de la ligne). Mesurée une fois la police chargée.
    let fontsReady = $state(false);
    const lengths = new Map<string, number>();
    let measurer: CanvasRenderingContext2D | null = null;
    function runeLength(text: string): number {
        if (!fontsReady) return text.length * 70;
        let n = lengths.get(text);
        if (n === undefined) {
            measurer ??= document.createElement("canvas").getContext("2d");
            if (measurer) {
                measurer.font = "100px Artrish4";
                n = measurer.measureText(text).width || text.length * 70;
            } else n = text.length * 70;
            lengths.set(text, n);
        }
        return n;
    }

    /** Taille (px du dessin) d'une colonne en Artrish qui tient dans `height`, sans dépasser `max`. */
    const columnFont = (text: string, height: number, max: number) => Math.min(max, (height * 100) / runeLength(text));

    const sx = (x: number) => (x - view.x) * view.k;
    const sy = (y: number) => (y - view.y) * view.k;
    const clampSize = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

    let labels = $derived.by(() => {
        const k = view.k;
        const out: {
            key: string;
            name: string;
            signature: string | null;
            nx: number;
            ny: number;
            nameSize: number;
            cx: number;
            cy: number;
            runeSize: number;
            territory: boolean;
            locked: boolean;
            faded: boolean;
            ink: string | null;
        }[] = [];
        for (const c of countries) {
            const p = c.place;
            const text = runeName(p.name, p.signature);
            const rune = columnFont(text, c.zone.column.height, COUNTRY_RUNE) * k;
            out.push({
                key: `z${p.id}`,
                name: p.name,
                signature: p.signature,
                nx: sx(c.zone.label.x),
                ny: sy(c.zone.label.y),
                nameSize: clampSize(COUNTRY_NAME * k, 11, 40),
                cx: sx(c.zone.column.x),
                cy: sy(c.zone.column.y),
                runeSize: Math.min(rune, 70),
                territory: false,
                locked: p.locked || (playerView && !p.visible),
                faded: k > 1.1,
                ink: inkOf(p),
            });
        }
        if (k >= TERRITORY_NAMES)
            for (const t of territories) {
                const p = t.place;
                const s = p.shape!;
                const text = runeName(p.name, p.signature);
                out.push({
                    key: `t${p.id}`,
                    name: p.name,
                    signature: p.signature,
                    nx: sx(s.label.x),
                    ny: sy(s.label.y),
                    nameSize: clampSize(TERRITORY_NAME * k, 10, 26),
                    cx: sx(s.column.x),
                    cy: sy(s.column.y),
                    runeSize: Math.min(columnFont(text, s.column.height, TERRITORY_COLUMN_WIDTH) * k, 46),
                    territory: true,
                    locked: false,
                    faded: false,
                    ink: inkOf(p),
                });
            }
        return out;
    });

    // ---------- Jetons ----------

    let dragging = $state<{ id: number | "draft"; x: number; y: number } | null>(null);

    let shownMarkers = $derived.by(() => {
        const k = view.k;
        const margin = 60;
        const ends = trip?.ends ?? [];
        return markers
            .filter((p) => !hiddenKinds.includes(p.kind) || p.id === selectedId || ends.includes(p.id))
            .map((p) => {
                const kind = p.kind as PointKind;
                const moved = dragging?.id === p.id ? dragging : null;
                const x = moved ? moved.x : draft && draftPlaceId === p.id ? draft.x : p.x;
                const y = moved ? moved.y : draft && draftPlaceId === p.id ? draft.y : p.y;
                const levels = MARKER_ZOOM[kind];
                const active = p.id === selectedId || draftPlaceId === p.id;
                const end = ends.includes(p.id);
                return {
                    place: p,
                    kind,
                    size: MARKER_SIZE[kind],
                    left: sx(x),
                    top: sy(y),
                    show: active || end || k >= levels.show,
                    named: active || end || k >= levels.name,
                    active,
                    end,
                    colors: markerStyle(kind, inkOf(p)),
                };
            })
            .filter((m) => m.show && m.left > -margin && m.top > -margin && m.left < width + margin && m.top < height + margin);
    });

    /** Jeton fantôme d'un lieu nouveau, pas encore enregistré. */
    let draftMarker = $derived.by(() => {
        if (!draft || draft.id !== null || !isPointKind(draft.kind)) return null;
        const pos = dragging?.id === "draft" ? dragging : draft;
        return { kind: draft.kind as PointKind, left: sx(pos.x), top: sy(pos.y), colors: markerStyle(draft.kind, draft.ink ?? null) };
    });

    // ---------- Cadrage ----------

    let anim = 0;
    const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

    function stopFlight() {
        cancelAnimationFrame(anim);
        anim = 0;
    }

    function flyTo(target: View, instant = false) {
        stopFlight();
        const goal = clampView(target, viewport, MAP);
        if (instant || reducedMotion()) {
            view = goal;
            return;
        }
        const from = view;
        const start = performance.now();
        const step = (now: number) => {
            const t = (now - start) / 550;
            view = t >= 1 ? goal : between(from, goal, t, viewport);
            if (t < 1) anim = requestAnimationFrame(step);
            else anim = 0;
        };
        anim = requestAnimationFrame(step);
    }

    /** Cadre une boîte du dessin, en laissant libre la place de la fiche ouverte. */
    export function focusBox(box: [number, number, number, number], options: { instant?: boolean; maxZoom?: number } = {}) {
        flyTo(fitBox(box, viewport, MAP, { inset, maxZoom: options.maxZoom ?? 1.6, padding: width < 600 ? 24 : 48 }), options.instant);
    }

    /** Centre un point du dessin (dans la partie libre de l'écran), en zoomant au moins à `k`. */
    export function focusPoint(x: number, y: number, k = 1.1, instant = false) {
        const zoom = Math.max(view.k, Math.min(k, MAX_ZOOM));
        const top = inset.top ?? 0;
        const freeW = width - inset.right;
        const freeH = height - inset.bottom - top;
        flyTo({ x: x - freeW / 2 / zoom, y: y - (top + freeH / 2) / zoom, k: zoom }, instant);
    }

    /** Ramène un point du dessin dans la partie libre de l'écran s'il est caché (sous la fiche, hors champ), sans zoomer. */
    export function reveal(x: number, y: number) {
        const margin = 48;
        const top = inset.top ?? 0;
        const freeW = width - inset.right;
        const freeH = height - inset.bottom - top;
        const px = (x - view.x) * view.k;
        const py = (y - view.y) * view.k;
        if (px >= margin && py >= top + margin && px <= freeW - margin && py <= top + freeH - margin) return;
        flyTo({ x: x - freeW / 2 / view.k, y: y - (top + freeH / 2) / view.k, k: view.k });
    }

    export function zoomBy(factor: number) {
        flyTo(zoomAt(view, width / 2, height / 2, factor, viewport, MAP));
    }

    export function currentZoom() {
        return view.k;
    }

    // ---------- Gestes ----------

    type Gesture =
        | { type: "pan"; startX: number; startY: number; view: View }
        | { type: "pinch"; distance: number; midX: number; midY: number; view: View }
        | { type: "marker"; id: number | "draft"; startX: number; startY: number; offX: number; offY: number }
        | { type: "vertex"; index: number; insert: boolean; startX: number; startY: number };

    const pointers = new Map<number, { x: number; y: number }>();
    let gesture: Gesture | null = null;
    let moved = false;
    let suppressClick = false;
    let hover = $state<Point | null>(null);

    function local(e: { clientX: number; clientY: number }): [number, number] {
        const r = container!.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
    }

    function startPan() {
        const [p] = [...pointers.values()];
        gesture = { type: "pan", startX: p.x, startY: p.y, view };
    }

    function startPinch() {
        const [a, b] = [...pointers.values()];
        gesture = {
            type: "pinch",
            distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
            midX: (a.x + b.x) / 2,
            midY: (a.y + b.y) / 2,
            view,
        };
    }

    function snapped(x: number, y: number, exclude: Point[] = []): Point {
        for (const list of [snapPrimary, snapSecondary]) {
            const candidates = exclude.length ? list.filter((p) => !exclude.includes(p)) : list;
            const near = nearestPoint(candidates, x, y, SNAP / view.k);
            if (near) return [near[0], near[1]];
        }
        return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    }

    function pointerDown(e: PointerEvent) {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        stopFlight();
        const [x, y] = local(e);
        pointers.set(e.pointerId, { x, y });
        if (pointers.size === 1) {
            moved = false;
            suppressClick = false;
            const target = e.target as Element;
            const vertex = editing && draft ? target.closest<SVGElement>("[data-vertex], [data-mid]") : null;
            const marker = editing && tool === "select" ? target.closest<HTMLElement>("[data-drag]") : null;
            if (vertex) {
                const insert = vertex.hasAttribute("data-mid");
                const index = Number(vertex.getAttribute(insert ? "data-mid" : "data-vertex"));
                gesture = { type: "vertex", index, insert, startX: x, startY: y };
                e.preventDefault();
            } else if (marker) {
                const raw = marker.dataset.drag!;
                const id = raw === "draft" ? "draft" : Number(raw);
                const place = id === "draft" ? draft : (places.find((p) => p.id === id) ?? null);
                const current = draft && draftPlaceId === id ? draft : place;
                if (current) {
                    const [mx, my] = toMap(view, x, y);
                    gesture = { type: "marker", id, startX: x, startY: y, offX: current.x - mx, offY: current.y - my };
                } else startPan();
            } else startPan();
        } else if (pointers.size === 2) {
            moved = true;
            dragging = null;
            startPinch();
        }
    }

    function pointerMove(e: PointerEvent) {
        if (!container) return;
        const [x, y] = local(e);
        if (!pointers.has(e.pointerId)) {
            // Survol à la souris : le trait du territoire en cours suit le curseur.
            if (editing && draft?.drawing && e.pointerType === "mouse") hover = toMap(view, x, y);
            return;
        }
        pointers.set(e.pointerId, { x, y });
        const g = gesture;
        if (!g) return;
        if (g.type === "pinch" && pointers.size >= 2) {
            const [a, b] = [...pointers.values()];
            const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
            const midX = (a.x + b.x) / 2;
            const midY = (a.y + b.y) / 2;
            const k = Math.min(MAX_ZOOM, Math.max(0.01, g.view.k * (distance / g.distance)));
            const [px, py] = toMap(g.view, g.midX, g.midY);
            view = clampView({ x: px - midX / k, y: py - midY / k, k }, viewport, MAP);
            return;
        }
        if (g.type === "pinch") return;
        if (!moved && Math.hypot(x - g.startX, y - g.startY) < DRAG) return;
        moved = true;
        if (g.type === "pan") {
            view = clampView({ x: g.view.x - (x - g.startX) / g.view.k, y: g.view.y - (y - g.startY) / g.view.k, k: g.view.k }, viewport, MAP);
        } else if (g.type === "marker") {
            const [mx, my] = toMap(view, x, y);
            dragging = { id: g.id, x: mx + g.offX, y: my + g.offY };
        } else if (g.type === "vertex" && draft) {
            const [mx, my] = toMap(view, x, y);
            const points = [...draft.points];
            if (g.insert) {
                points.splice(g.index + 1, 0, snapped(mx, my));
                gesture = { ...g, index: g.index + 1, insert: false };
            } else {
                points[g.index] = snapped(mx, my, [draft.points[g.index]]);
            }
            onDraft?.({ ...draft, points });
        }
    }

    function pointerUp(e: PointerEvent) {
        if (!pointers.has(e.pointerId)) return;
        pointers.delete(e.pointerId);
        const g = gesture;
        if (g?.type === "marker" && moved && dragging) {
            const { id, x, y } = dragging;
            if (id === "draft") {
                if (draft) onDraft?.({ ...draft, x, y });
            } else if (draft && draftPlaceId === id) {
                onDraft?.({ ...draft, x, y });
                onMove?.(id, x, y);
            } else onMove?.(id, x, y);
        }
        if (moved) suppressClick = true;
        if (pointers.size === 1 && g?.type === "pinch") startPan();
        else if (pointers.size === 0) {
            gesture = null;
            // Le jeton glissé garde sa place jusqu'à ce que la page reçoive la nouvelle.
            setTimeout(() => (dragging = null), 400);
        }
    }

    /** Moment où un tracé s'est terminé d'un appui : le double-clic qui suit ne retire pas de sommet. */
    let finishedAt = 0;

    function click(e: MouseEvent) {
        if (suppressClick) {
            suppressClick = false;
            return;
        }
        const target = e.target as Element;
        const [x, y] = local(e);
        const [mx, my] = toMap(view, x, y);

        if (editing && tool === "chemin") {
            if (!draft?.drawing) {
                const [x0, y0] = snapped(mx, my);
                onDraft?.({ id: null, kind: "chemin", x: x0, y: y0, points: [[x0, y0]], drawing: true });
                return;
            }
            // Toucher le dernier point termine le chemin (un double-clic aussi).
            const vertex = target.closest("[data-vertex]");
            if (vertex) {
                if (Number(vertex.getAttribute("data-vertex")) === draft.points.length - 1 && draft.points.length >= 2) {
                    finishedAt = performance.now();
                    onFinishDraw?.();
                }
                return;
            }
            onDraft?.({ ...draft, points: [...draft.points, snapped(mx, my)] });
            return;
        }

        if (editing && tool === "territoire") {
            if (!draft?.drawing) {
                const [x0, y0] = snapped(mx, my);
                onDraft?.({ id: null, kind: "territoire", x: x0, y: y0, points: [[x0, y0]], drawing: true });
                return;
            }
            // Toucher le premier point ferme le tracé.
            if (target.closest("[data-vertex='0']") && draft.points.length >= 3) {
                onFinishDraw?.();
                return;
            }
            if (target.closest("[data-vertex]")) return;
            onDraft?.({ ...draft, points: [...draft.points, snapped(mx, my)] });
            return;
        }
        if (editing && isPointKind(tool)) {
            onPlace?.(tool, mx, my);
            return;
        }
        if (target.closest("[data-vertex], [data-mid]")) return;
        const marker = target.closest<HTMLElement>("[data-place-marker]");
        if (marker) {
            onSelect(Number(marker.dataset.placeMarker));
            return;
        }
        const route = target.closest<SVGElement>("[data-route]");
        if (route) {
            onSelectRoute?.(Number(route.getAttribute("data-route")));
            return;
        }
        const zone = target.closest<SVGElement>("[data-place]");
        if (zone) {
            onSelect(Number(zone.getAttribute("data-place")));
            return;
        }
        onSelect(null);
    }

    function doubleClick(e: MouseEvent) {
        const target = e.target as Element;
        if (editing && draft) {
            const vertex = target.closest("[data-vertex]");
            const min = draft.kind === "chemin" ? 2 : 3;
            if (performance.now() - finishedAt < 600) return;
            if (vertex && draft.points.length > min && !draft.drawing) {
                const index = Number(vertex.getAttribute("data-vertex"));
                onDraft?.({ ...draft, points: draft.points.filter((_, i) => i !== index) });
                return;
            }
            if (draft.drawing) {
                if (draft.points.length >= min) onFinishDraw?.();
                return;
            }
        }
        const [x, y] = local(e);
        flyTo(zoomAt(view, x, y, 2, viewport, MAP));
    }

    /** Au clavier, la carte elle-même (pas un jeton) : flèches pour se déplacer, + et − pour zoomer. */
    function keydown(e: KeyboardEvent) {
        if (e.target !== container) return;
        const step = 90 / view.k;
        const moves: Record<string, [number, number]> = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
        };
        if (moves[e.key]) {
            e.preventDefault();
            const [dx, dy] = moves[e.key];
            flyTo({ x: view.x + dx, y: view.y + dy, k: view.k }, true);
        } else if (e.key === "+" || e.key === "=") {
            e.preventDefault();
            zoomBy(1.4);
        } else if (e.key === "-") {
            e.preventDefault();
            zoomBy(1 / 1.4);
        }
    }

    function wheel(e: WheelEvent) {
        e.preventDefault();
        stopFlight();
        const [x, y] = local(e);
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
        const factor = Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0016));
        view = zoomAt(view, x, y, factor, viewport, MAP);
    }

    onMount(() => {
        const el = container!;
        let ready = false;
        const observer = new ResizeObserver(() => {
            const before = { width, height };
            width = el.clientWidth;
            height = el.clientHeight;
            if (!width || !height) return;
            if (!ready) {
                ready = true;
                view = clampView({ x: 0, y: 0, k: 0.01 }, viewport, MAP);
                onReady?.();
            } else {
                // L'écran tourne ou change de taille : le même point reste au centre.
                const cx = view.x + before.width / (2 * view.k);
                const cy = view.y + before.height / (2 * view.k);
                view = clampView({ x: cx - width / (2 * view.k), y: cy - height / (2 * view.k), k: view.k }, viewport, MAP);
            }
        });
        observer.observe(el);
        el.addEventListener("wheel", wheel, { passive: false });
        window.addEventListener("pointermove", pointerMove);
        window.addEventListener("pointerup", pointerUp);
        window.addEventListener("pointercancel", pointerUp);
        document.fonts?.load("100px Artrish4").then(() => (fontsReady = true), () => {});
        return () => {
            stopFlight();
            observer.disconnect();
            el.removeEventListener("wheel", wheel);
            window.removeEventListener("pointermove", pointerMove);
            window.removeEventListener("pointerup", pointerUp);
            window.removeEventListener("pointercancel", pointerUp);
        };
    });

    let handleRadius = $derived(9 / view.k);
    let midRadius = $derived(6 / view.k);
    let draftClosed = $derived(draft?.kind === "territoire" && !draft.drawing);
    let draftPath = $derived(
        draft && (draft.kind === "territoire" || draft.kind === "chemin") && draft.points.length ? pointsPath(draft.points, draftClosed) : "",
    );
    /** Sommet qui termine le tracé en cours : le premier ferme un territoire, le dernier achève un chemin. */
    let finishVertex = $derived(!draft?.drawing ? -1 : draft.kind === "chemin" ? (draft.points.length >= 2 ? draft.points.length - 1 : -1) : 0);
    /** Pays du territoire en cours : sa teinte s'y rogne déjà, comme après l'enregistrement. */
    let draftCountry = $derived.by(() => {
        if (!draft || draft.kind !== "territoire" || draft.drawing || draft.points.length < 3) return null;
        return countryOfPolygon(draft.points);
    });
    let rubberBand = $derived(
        draft?.drawing && hover && draft.points.length ? `M${draft.points[draft.points.length - 1].join(" ")}L${hover.join(" ")}` : "",
    );
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
<div
    class="map"
    class:editing
    class:placing={editing && tool !== "select"}
    bind:this={container}
    onpointerdown={pointerDown}
    onclick={click}
    ondblclick={doubleClick}
    onpointerleave={() => (hover = null)}
    onkeydown={keydown}
    tabindex="0"
    role="application"
    aria-label="Carte d'Arthera : glisser ou flèches pour se déplacer, pincer, molette ou + et − pour zoomer"
>
    {#if width && height}
        <svg class="drawing" viewBox="{view.x} {view.y} {width / view.k} {height / view.k}" {width} {height}>
            <defs>
                {#each ZONES as zone (zone.id)}
                    <clipPath id="clip-{zone.id}"><path d={ZONE_PATHS.get(zone.id)} /></clipPath>
                {/each}
                <pattern id="fog-hatch" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width="18" height="18" class="fog-base" />
                    <line x1="0" y1="0" x2="0" y2="18" class="fog-line" />
                </pattern>
                <pattern id="closed-hatch" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="22" class="closed-line" />
                </pattern>
            </defs>

            <g class="zones">
                {#each countries as c (c.place.id)}
                    <path
                        class="zone"
                        class:selected={c.place.id === selectedId}
                        d={c.d}
                        style="--zone: {c.color}"
                        data-place={c.place.id}
                    />
                {/each}
            </g>

            <g class="territories">
                {#each territories as t (t.place.id)}
                    <path
                        class="territory"
                        class:selected={t.place.id === selectedId}
                        class:hidden-place={!t.place.visible}
                        d={t.d}
                        clip-path={t.place.country ? `url(#clip-${t.place.country})` : undefined}
                        style="--zone: {t.color}"
                        data-place={t.place.id}
                    />
                {/each}
            </g>

            <image href={LINES_IMAGE} x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT} preserveAspectRatio="none" class="lines" />

            <g class="routes">
                {#each shownRoutes as r (r.route.id)}
                    <path class="route-casing kind-{r.route.kind}" d={r.d} />
                    <path class="route kind-{r.route.kind}" class:hidden-place={!r.route.visible} d={r.d} />
                {/each}
                {#if selectedRoute}
                    <path class="route-selected" d={selectedRoute.d} />
                {/if}
                {#each tripPaths as leg, i (i)}
                    <path class="trip-path" class:water={leg.water} d={leg.d} />
                {/each}
                {#each shownRoutes as r (r.route.id)}
                    <path class="route-hit" d={r.d} data-route={r.route.id}>
                        <title>{r.route.name || ROUTE_LABELS[r.route.kind]}</title>
                    </path>
                {/each}
            </g>

            <!-- Pays fermés : voilés pour les joueurs, hachurés pour le MJ. -->
            <g class="fog">
                {#each countries.filter((c) => c.place.locked || !c.place.visible) as c (c.place.id)}
                    <path d={c.d} class={playerView ? "veil" : "closed"} data-place={c.place.id} />
                {/each}
            </g>

            {#if selectedOutline}
                <path class="outline" d={selectedOutline.d} clip-path={selectedOutline.clip ? `url(#clip-${selectedOutline.clip})` : undefined} />
            {/if}

            {#if draftPath}
                {#if draftCountry && !draft?.drawing}
                    <path class="draft-fill" d={draftPath} clip-path="url(#clip-{draftCountry})" />
                {/if}
                <path class="draft-line" class:open={draft?.drawing} d={draftPath} />
                {#if rubberBand}
                    <path class="draft-line rubber" d={rubberBand} />
                {/if}
                {#if draft && !draft.drawing}
                    {#each draftClosed ? draft.points : draft.points.slice(0, -1) as point, i (i)}
                        {@const next = draft.points[(i + 1) % draft.points.length]}
                        <circle class="mid" data-mid={i} cx={(point[0] + next[0]) / 2} cy={(point[1] + next[1]) / 2} r={midRadius} />
                    {/each}
                {/if}
                {#each draft?.points ?? [] as point, i (i)}
                    <circle class="vertex" class:finish={i === finishVertex} data-vertex={i} cx={point[0]} cy={point[1]} r={handleRadius} />
                {/each}
            {/if}
        </svg>

        <div class="overlay">
            {#each labels as label (label.key)}
                {#if !label.locked && label.runeSize >= 7}
                    <span
                        class="rune-column"
                        class:territory={label.territory}
                        class:faded={label.faded}
                        class:dark-ink={label.ink && isDark(label.ink)}
                        style="transform: translate({label.cx}px, {label.cy}px) translate(-50%, -50%); font-size: {label.runeSize}px{label.ink
                            ? `; color: ${label.ink}`
                            : ''}"
                    >
                        <RuneName name={label.name} signature={label.signature} vertical />
                    </span>
                {/if}
                <span
                    class="zone-name"
                    class:territory={label.territory}
                    class:locked={label.locked}
                    class:faded={label.faded}
                    style="transform: translate({label.nx}px, {label.ny}px) translate(-50%, -50%); font-size: {label.nameSize}px"
                >
                    {label.name}
                </span>
            {/each}

            {#each shownMarkers as m (m.place.id)}
                <button
                    type="button"
                    class="marker {m.kind}"
                    class:active={m.active}
                    class:trip-end={m.end}
                    class:hidden-place={!m.place.visible}
                    data-place-marker={m.place.id}
                    data-drag={editing ? m.place.id : undefined}
                    style="transform: translate({m.left}px, {m.top}px); {m.colors}"
                    aria-label="{KIND_LABELS[m.kind]} : {m.place.name}"
                    aria-pressed={m.place.id === selectedId}
                >
                    <span class="icon" style="width: {m.size}px; height: {m.size}px">
                        <MarkerIcon kind={m.kind} size={m.size} />
                    </span>
                    {#if m.named}
                        <span class="marker-name">{m.place.name}</span>
                    {/if}
                </button>
            {/each}

            {#if draftMarker}
                <span
                    class="marker draft {draftMarker.kind}"
                    data-drag="draft"
                    style="transform: translate({draftMarker.left}px, {draftMarker.top}px); {draftMarker.colors}"
                >
                    <span class="icon" style="width: {MARKER_SIZE[draftMarker.kind]}px; height: {MARKER_SIZE[draftMarker.kind]}px">
                        <MarkerIcon kind={draftMarker.kind} size={MARKER_SIZE[draftMarker.kind]} />
                    </span>
                </span>
            {/if}
        </div>
    {/if}
</div>

<style>
    .map {
        position: absolute;
        inset: 0;
        overflow: hidden;
        overflow: clip;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        cursor: grab;
        background:
            radial-gradient(ellipse 80% 70% at 50% 45%, rgba(207, 223, 196, 0.05), transparent 70%),
            #141414;
    }

    .map:active {
        cursor: grabbing;
    }

    .map:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: -2px;
    }

    .map.placing {
        cursor: crosshair;
    }

    .drawing {
        position: absolute;
        inset: 0;
        display: block;
    }

    /* ---------- Zones ---------- */

    .zone {
        fill: var(--zone);
        fill-opacity: 0.1;
        cursor: pointer;
        transition: fill-opacity 0.2s ease;
    }

    .zone:hover {
        fill-opacity: 0.18;
    }

    .zone.selected {
        fill-opacity: 0.22;
    }

    .territory {
        fill: var(--zone);
        fill-opacity: 0.16;
        stroke: var(--zone);
        stroke-opacity: 0.75;
        stroke-width: 1.5px;
        stroke-dasharray: 6 4;
        vector-effect: non-scaling-stroke;
        cursor: pointer;
        transition: fill-opacity 0.2s ease;
    }

    .territory:hover {
        fill-opacity: 0.26;
    }

    .territory.selected {
        fill-opacity: 0.3;
    }

    .territory.hidden-place {
        fill-opacity: 0.06;
        stroke-dasharray: 2 5;
    }

    .lines {
        pointer-events: none;
    }

    .veil {
        fill: url(#fog-hatch);
        cursor: pointer;
    }

    :global(.fog-base) {
        fill: #121212;
        fill-opacity: 0.78;
    }

    :global(.fog-line) {
        stroke: #cfdfc4;
        stroke-opacity: 0.08;
        stroke-width: 6;
    }

    .closed {
        fill: url(#closed-hatch);
        pointer-events: none;
    }

    :global(.closed-line) {
        stroke: #cfdfc4;
        stroke-opacity: 0.12;
        stroke-width: 3;
    }

    /* ---------- Chemins ---------- */

    .route-casing,
    .route,
    .route-selected,
    .trip-path,
    .route-hit {
        fill: none;
        vector-effect: non-scaling-stroke;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    .route-casing,
    .route,
    .route-selected,
    .trip-path {
        pointer-events: none;
    }

    .route-casing {
        stroke: #141414;
        stroke-opacity: 0.6;
        stroke-width: 5px;
    }

    .route-casing.kind-mer,
    .route-casing.kind-fleuve {
        display: none;
    }

    .route {
        stroke-width: 2px;
    }

    .route.kind-route {
        stroke: #dccba4;
    }

    .route.kind-chemin {
        stroke: #c9b48a;
        stroke-dasharray: 7 5;
    }

    .route.kind-mer {
        stroke: #9fc1dc;
        stroke-width: 2px;
        stroke-dasharray: 4 7;
    }

    .route.kind-fleuve {
        stroke: #7fb0d8;
        stroke-width: 2.5px;
    }

    .route.hidden-place {
        stroke-opacity: 0.4;
    }

    .route-selected {
        stroke: var(--accent);
        stroke-width: 3px;
        filter: drop-shadow(0 0 4px rgba(229, 184, 204, 0.7));
    }

    .trip-path {
        stroke: var(--accent);
        stroke-width: 4.5px;
        filter: drop-shadow(0 0 5px rgba(229, 184, 204, 0.75));
    }

    .trip-path.water {
        stroke-dasharray: 3 7;
    }

    /* Zone qu'on touche pour choisir un chemin : plus large que le trait. */
    .route-hit {
        stroke: transparent;
        stroke-width: 16px;
        pointer-events: stroke;
        cursor: pointer;
    }

    .placing .route-hit {
        cursor: inherit;
    }

    .outline {
        fill: none;
        stroke: var(--accent);
        stroke-width: 2.5px;
        vector-effect: non-scaling-stroke;
        pointer-events: none;
        filter: drop-shadow(0 0 4px rgba(229, 184, 204, 0.6));
    }

    /* ---------- Tracé d'un territoire ---------- */

    .draft-fill {
        fill: var(--accent);
        fill-opacity: 0.18;
        pointer-events: none;
    }

    .draft-line {
        fill: none;
        stroke: var(--accent);
        stroke-width: 2px;
        vector-effect: non-scaling-stroke;
        pointer-events: none;
    }

    .draft-line.open,
    .draft-line.rubber {
        stroke-dasharray: 5 4;
    }

    .vertex {
        fill: #1b1b1b;
        stroke: var(--accent);
        stroke-width: 2px;
        vector-effect: non-scaling-stroke;
        cursor: move;
    }

    .vertex.finish {
        fill: var(--accent);
        cursor: pointer;
    }

    .mid {
        fill: var(--accent);
        fill-opacity: 0.45;
        cursor: copy;
    }

    /* ---------- Noms et jetons ---------- */

    .overlay {
        position: absolute;
        inset: 0;
        pointer-events: none;
    }

    .zone-name,
    .rune-column {
        position: absolute;
        left: 0;
        top: 0;
        white-space: nowrap;
        will-change: transform;
    }

    .zone-name {
        font-family: var(--titleFont);
        letter-spacing: 0.18em;
        text-transform: uppercase;
        color: var(--foreground);
        opacity: 0.82;
        text-shadow:
            0 0 6px #141414,
            0 0 3px #141414,
            0 0 1px #141414;
    }

    .zone-name.territory {
        letter-spacing: 0.1em;
        text-transform: none;
        font-style: italic;
        opacity: 0.85;
    }

    .zone-name.locked {
        opacity: 0.35;
    }

    .zone-name.faded {
        opacity: 0.35;
    }

    .rune-column {
        color: var(--secondary);
        opacity: 0.8;
        line-height: 1;
        text-shadow:
            0 0 5px #141414,
            0 0 2px #141414;
    }

    .rune-column.territory {
        opacity: 0.75;
    }

    /* Une écriture sombre (Shizari) se détache d'un halo clair. */
    .rune-column.dark-ink {
        text-shadow:
            0 0 4px rgba(232, 236, 223, 0.9),
            0 0 1px rgba(232, 236, 223, 0.9);
    }

    .rune-column.faded {
        opacity: 0.25;
    }

    .marker {
        position: absolute;
        left: 0;
        top: 0;
        width: 0;
        height: 0;
        padding: 0;
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        pointer-events: auto;
        cursor: pointer;
        will-change: transform;
    }

    .placing .marker {
        pointer-events: none;
    }

    .editing:not(.placing) .marker {
        cursor: move;
    }

    .marker .icon {
        position: absolute;
        left: 0;
        top: 0;
        transform: translate(-50%, -50%);
        display: block;
        filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.8));
        transition: transform 0.15s ease;
    }

    .marker:hover .icon,
    .marker:focus-visible .icon {
        transform: translate(-50%, -50%) scale(1.12);
    }

    .marker:focus-visible {
        outline: none;
    }

    .marker:focus-visible .icon {
        outline: 2px solid var(--accent);
        outline-offset: 3px;
        border-radius: 50%;
    }

    .marker.capitale {
        z-index: 2;
    }

    .marker.ville {
        z-index: 1;
    }

    /* Lieu choisi, départ ou arrivée d'un trajet : un halo rose autour du jeton, qui garde ses couleurs. */
    .marker.active,
    .marker.trip-end {
        z-index: 3;
    }

    .marker.active .icon,
    .marker.trip-end .icon {
        border-radius: 50%;
        box-shadow:
            0 0 0 2px rgba(20, 20, 20, 0.85),
            0 0 0 4px var(--accent),
            0 0 10px 4px rgba(229, 184, 204, 0.45);
    }

    .marker.active .icon {
        transform: translate(-50%, -50%) scale(1.15);
    }

    .marker.hidden-place .icon {
        opacity: 0.55;
    }

    .marker.trip-end .marker-name {
        color: var(--accent);
    }

    .marker.draft {
        z-index: 4;
        pointer-events: auto;
        cursor: move;
    }

    .marker.draft .icon {
        border-radius: 50%;
        box-shadow: 0 0 0 2px rgba(20, 20, 20, 0.85), 0 0 0 4px var(--accent);
    }

    .marker.draft .icon {
        animation: pulse 1.4s ease-in-out infinite;
    }

    @keyframes pulse {
        50% {
            transform: translate(-50%, -50%) scale(1.18);
        }
    }

    .marker-name {
        position: absolute;
        left: 0;
        top: 0;
        transform: translate(-50%, calc(var(--below, 17px) + 2px));
        padding: 0.12rem 0.45rem 0.18rem;
        border-radius: 3px;
        background: rgba(20, 20, 20, 0.72);
        font-family: var(--titleFont);
        font-size: 0.95rem;
        line-height: 1;
        white-space: nowrap;
        color: var(--foreground);
    }

    .marker.capitale .marker-name {
        --below: 22px;
        font-size: 1.1rem;
    }

    .marker.ville .marker-name {
        --below: 18px;
    }

    .marker.village .marker-name,
    .marker.interet .marker-name {
        --below: 14px;
        font-size: 0.85rem;
    }

    .marker.active .marker-name {
        color: var(--accent);
    }

    @media (prefers-reduced-motion: reduce) {
        .marker.draft .icon {
            animation: none;
        }
    }
</style>
