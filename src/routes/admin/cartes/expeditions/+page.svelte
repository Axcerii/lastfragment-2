<script lang="ts">
    // Expéditions, côté MJ. Sur ordinateur : à gauche les réglages (durées, équipes, missions) et les
    // lieux ; à droite la table des lots et les expéditions en cours. Sur téléphone, tout s'empile.
    import { untrack } from "svelte";
    import { beforeNavigate } from "$app/navigation";
    import { enhance } from "$app/forms";
    import ImageInput from "$lib/components/cards/creator/ImageInput.svelte";
    import RewardEditor from "$lib/components/cards/creator/RewardEditor.svelte";
    import MarkupTextarea from "$lib/components/quests/MarkupTextarea.svelte";
    import { emptyReward, rewardItems, type ShopNames } from "$lib/cards/shop";
    import { DEFAULT_DESTINATIONS, EXPEDITION_LIMITS as L, formatMinutes, type ExpeditionConfig } from "$lib/expeditions/rules";

    let { data, form } = $props();

    const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
    let config = $state<ExpeditionConfig>(untrack(() => clone(data.config)));
    let saved = $state(untrack(() => JSON.stringify(data.config)));
    let dirty = $derived(JSON.stringify(config) !== saved);
    let error = $state("");
    let message = $state("");
    let saving = $state(false);

    // Durées saisies en heures (décimales permises), gardées en minutes.
    const hours = (m: number) => Math.round((m / 60) * 100) / 100;
    const setHours = (key: "minMinutes" | "maxMinutes", v: string) => {
        const n = Number(v.replace(",", "."));
        if (Number.isFinite(n) && n > 0) config[key] = Math.max(1, Math.round(n * 60));
    };

    let names = $derived<ShopNames>({
        template: (id) => data.templates.find((t) => t.id === id)?.name,
        set: (id) => data.sets.find((s) => s.id === id)?.name,
    });
    let totalWeight = $derived(config.lots.reduce((s, l) => s + (Number(l.weight) || 0), 0));

    beforeNavigate(({ cancel, willUnload }) => {
        if (!dirty || saving) return;
        if (willUnload) return cancel();
        if (!confirm("Des réglages ne sont pas enregistrés. Quitter quand même ?")) cancel();
    });

    const after = () =>
        async ({ result, update }: { result: { type: string; data?: Record<string, unknown> }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
            error = result.type === "failure" ? String(result.data?.error ?? "Action impossible.") : "";
            await update({ reset: false });
        };

    const lineageCount = $derived(Object.keys(data.catalog.lineages).length);
</script>

<svelte:head>
    <title>Expéditions : Espace MJ</title>
</svelte:head>

<main>
    <nav class="crumbs" aria-label="Fil d’Ariane"><a href="/admin/cartes">Cartes</a> › <span>Expéditions</span></nav>
    <header class="head">
        <div>
            <h1>Expéditions</h1>
            <p class="muted">
                Chaque joueur reçoit des missions tirées au hasard et y envoie une équipe de cartes, bloquées jusqu’au retour.
                Plus l’équipe remplit les prérequis, plus l’expédition est courte et plus elle rapporte de lots.
            </p>
        </div>
        <div class="stats">
            <span><strong>{data.running.length}</strong> en cours</span>
            <span><strong>{data.claimed}</strong> rentrées</span>
            <span><strong>{data.offers}</strong> missions proposées</span>
        </div>
    </header>
    {#if error}<p class="message-error" role="alert">{error}</p>{/if}
    {#if form && "renewed" in form}<p class="message-success" role="status">{form.renewed} mission{form.renewed === 1 ? "" : "s"} retirée{form.renewed === 1 ? "" : "s"} : chacun en recevra de nouvelles à sa prochaine visite.</p>{/if}

    <form
        method="POST"
        action="?/save"
        class="layout"
        use:enhance={({ submitter }) => {
            // « Faire rentrer » et « Renouveler » partagent ce formulaire, mais n'enregistrent pas les réglages.
            if (submitter?.getAttribute("formaction")) return after();
            saving = true;
            error = "";
            message = "";
            return async ({ result, update }) => {
                saving = false;
                if (result.type === "failure") {
                    error = String(result.data?.error ?? "Enregistrement impossible.");
                    return;
                }
                saved = JSON.stringify(config);
                message = "Réglages enregistrés.";
                await update({ reset: false });
            };
        }}
    >
        <input type="hidden" name="config" value={JSON.stringify(config)} />

        <div class="col">
            <section class="panel">
                <h2>Réglages</h2>
                <label class="check players-check"><input type="checkbox" bind:checked={config.enabled} /> Expéditions ouvertes aux joueurs</label>
                <p class="muted small">Fermées, seul le MJ peut en lancer (pour essayer). Les expéditions en cours rentrent quand même.</p>

                <div class="grid">
                    <label>Durée d’une équipe parfaite (h) <input type="text" inputmode="decimal" value={hours(config.minMinutes)} onchange={(e) => setHours("minMinutes", e.currentTarget.value)} /></label>
                    <label>Durée sans aucun prérequis (h) <input type="text" inputmode="decimal" value={hours(config.maxMinutes)} onchange={(e) => setHours("maxMinutes", e.currentTarget.value)} /></label>
                    <label>Cartes par équipe <input type="number" min={L.slots[0]} max={L.slots[1]} bind:value={config.slots} /></label>
                    <label>Expéditions en même temps <input type="number" min={L.simultaneous[0]} max={L.simultaneous[1]} bind:value={config.simultaneous} /></label>
                    <label>Missions proposées à chacun <input type="number" min={L.offers[0]} max={L.offers[1]} bind:value={config.offers} /></label>
                    <label>Renouvelées toutes les (h) <input type="number" min={L.refreshHours[0]} max={L.refreshHours[1]} bind:value={config.refreshHours} /></label>
                    <label>Prérequis par mission, de <input type="number" min={L.objectives[0]} max={L.objectives[1]} bind:value={config.objectivesMin} /></label>
                    <label>à <input type="number" min={L.objectives[0]} max={L.objectives[1]} bind:value={config.objectivesMax} /></label>
                    <label>Points par carte de l’élément <input type="number" min={L.bonusPoints[0]} max={L.bonusPoints[1]} bind:value={config.bonusPoints} /></label>
                    <span></span>
                    <label>Lots tirés à 0 % <input type="number" min={L.draws[0]} max={L.draws[1]} bind:value={config.drawsMin} /></label>
                    <label>Lots tirés à 100 % <input type="number" min={L.draws[0]} max={L.draws[1]} bind:value={config.drawsMax} /></label>
                </div>
                <p class="summary">
                    Une expédition dure de <strong>{formatMinutes(Math.min(config.minMinutes, config.maxMinutes))}</strong> (tous les prérequis et toute l’équipe de l’élément)
                    à <strong>{formatMinutes(Math.max(config.minMinutes, config.maxMinutes))}</strong> (rien de rempli), et rapporte de {Math.min(config.drawsMin, config.drawsMax)} à {Math.max(config.drawsMin, config.drawsMax)} lot{Math.max(config.drawsMin, config.drawsMax) > 1 ? "s" : ""}.
                </p>
                <p class="muted small">
                    Les prérequis ne portent que sur des cartes déjà tirées par les joueurs (rien n’est révélé d’une carte encore jamais sortie) : {lineageCount} lignée{lineageCount > 1 ? "s" : ""}, {Object.keys(data.catalog.types).length} type{Object.keys(data.catalog.types).length > 1 ? "s" : ""}.
                    Sortes de prérequis : lignée, type, rareté minimale, carte usée par le combat, carte quasi neuve. Les nouveaux réglages valent pour les missions tirées ensuite.
                </p>
            </section>

            <section class="panel">
                <h2>Lieux</h2>
                <p class="muted small">
                    Chaque mission part vers un lieu tiré au hasard. Un lieu dont le nom cite un pays (« Les plaines de Saxifra ») prend son emblème.
                    {#if data.defaultPlaces && JSON.stringify(config.destinations) === JSON.stringify(DEFAULT_DESTINATIONS)}
                        <br /><strong>Ce sont les lieux par défaut</strong> : modifie-les, ajoute-en ou retire-en ; ils deviennent les tiens à l’enregistrement.
                    {/if}
                </p>
                {#each config.destinations as place, i (i)}
                    <div class="place">
                        <div class="row">
                            <input bind:value={place.name} maxlength={L.destinationName} placeholder="Les ruines d’Urive" aria-label="Nom du lieu {i + 1}" />
                            <button type="button" class="btn btn-small btn-danger" onclick={() => config.destinations.splice(i, 1)} aria-label="Retirer le lieu">✕</button>
                        </div>
                        <MarkupTextarea bind:value={place.text} max={L.destinationText} label="Texte du lieu {i + 1}" placeholder="Ce que l’équipe y trouvera…" minRows={2} />
                        <ImageInput name="lieu-{i}" bind:value={place.image} label="Image (facultative)" />
                    </div>
                {/each}
                <div class="row-actions">
                    {#if config.destinations.length < L.destinations}
                        <button type="button" class="btn btn-small" onclick={() => config.destinations.push({ name: "", text: "", image: null })}>+ Un lieu</button>
                    {/if}
                    <button
                        type="button"
                        class="btn btn-small"
                        onclick={() => {
                            if (config.destinations.length && !confirm("Remplacer tes lieux par les lieux par défaut ?")) return;
                            config.destinations = DEFAULT_DESTINATIONS.map((d) => ({ ...d }));
                        }}>Rétablir les lieux par défaut</button
                    >
                </div>
                {#if !config.destinations.length}<p class="muted small">Sans aucun lieu, les lieux par défaut servent.</p>{/if}
            </section>
        </div>

        <div class="col">
            <section class="panel">
                <h2>Table des lots</h2>
                <p class="muted small">Au retour, chaque lot tiré l’est selon son poids (avec remise : un même lot peut sortir deux fois).</p>
                {#each config.lots as lot, i (i)}
                    <div class="lot">
                        <div class="row">
                            <input bind:value={lot.name} maxlength={L.lotName} placeholder="Coffre de contrebandier" aria-label="Nom du lot {i + 1}" />
                            <label class="weight">Poids <input type="number" min={L.weight[0]} max={L.weight[1]} bind:value={lot.weight} /></label>
                            <span class="chance">{totalWeight ? Math.round((100 * (Number(lot.weight) || 0)) / totalWeight) : 0} %</span>
                            <button type="button" class="btn btn-small btn-danger" onclick={() => config.lots.splice(i, 1)} aria-label="Retirer le lot">✕</button>
                        </div>
                        <RewardEditor bind:reward={lot.reward} templates={data.templates} sets={data.sets} legend="Contenu" />
                        <p class="muted small">{rewardItems(lot.reward, names).map((x) => x.label).join(", ") || "Ce lot ne donne encore rien."}</p>
                    </div>
                {:else}
                    <p class="warn">Aucun lot : les expéditions ne rapporteront rien.</p>
                {/each}
                {#if config.lots.length < L.lots}
                    <button type="button" class="btn btn-small" onclick={() => config.lots.push({ name: "", weight: 10, reward: emptyReward() })}>+ Un lot</button>
                {/if}
            </section>

            <section class="panel">
                <h2>En cours</h2>
                {#if data.running.length}
                    <ul class="running">
                        {#each data.running as e (e.id)}
                            <li>
                                <span class="who"><strong>{e.player}</strong> · {e.name}</span>
                                <span class="muted small">{Math.round(e.score * 100)} % · {e.cards} cartes · {e.back ? "rentrée, butin pas encore récupéré" : `retour le ${new Date(e.endsAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`}</span>
                                {#if !e.back}
                                    <button type="submit" formaction="?/finish" name="id" value={e.id} class="btn btn-small">Faire rentrer</button>
                                {/if}
                            </li>
                        {/each}
                    </ul>
                {:else}
                    <p class="muted small">Aucune expédition en cours.</p>
                {/if}
                <button type="submit" formaction="?/renew" class="btn btn-small" onclick={(e) => { if (!confirm("Retirer toutes les missions proposées ? Chacun en recevra de nouvelles à sa prochaine visite.")) e.preventDefault(); }}>Renouveler toutes les missions</button>
            </section>
        </div>

        <div class="savebar">
            <span class="state" role="status">
                {#if error}<span class="message-error">{error}</span>{:else if saving}Enregistrement…{:else if dirty}<span class="dirty">Modifications non enregistrées</span>{:else if message}{message}{:else}Tout est enregistré{/if}
            </span>
            <button class="btn btn-accent" disabled={saving || !dirty}>Enregistrer les réglages</button>
        </div>
    </form>
</main>

<style>
    main {
        width: min(1400px, 96%);
        margin: 0 auto;
        padding: 1.5rem 0 0;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .crumbs {
        font-size: 0.75rem;
        color: var(--muted);
    }

    .crumbs a {
        color: var(--primary);
    }

    .head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-end;
        gap: 1rem;
    }

    h1 {
        margin: 0;
        font-size: 2.2rem;
    }

    .head p {
        font-size: 0.85rem;
        max-width: 70ch;
    }

    .stats {
        display: flex;
        gap: 1rem;
        font-size: 0.85rem;
        color: var(--muted);
    }

    .stats strong {
        color: var(--foreground);
        font-size: 1.2rem;
    }

    .layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 1.2rem;
        align-items: start;
    }

    .col {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    h2 {
        margin: 0 0 0.6rem;
        font-size: 1.25rem;
        color: var(--accent);
    }

    .panel {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
    }

    .grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.5rem 0.8rem;
    }

    .grid label,
    .weight {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.75rem;
        color: var(--muted);
    }

    input[type="number"],
    input[type="text"],
    .row input {
        height: 36px;
        font-size: 15px;
        padding: 0 0.5rem;
    }

    .check {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.9rem;
    }

    .small {
        font-size: 0.72rem;
        margin: 0;
    }

    .summary {
        margin: 0;
        font-size: 0.85rem;
        padding: 0.55rem 0.75rem;
        border-left: 3px solid var(--accent);
        background: rgba(255, 255, 255, 0.03);
    }

    .place,
    .lot {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        padding: 0.7rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: rgba(255, 255, 255, 0.02);
    }

    .row {
        display: flex;
        align-items: flex-end;
        gap: 0.5rem;
    }

    .row > input {
        flex: 1;
        min-width: 0;
    }

    .weight input {
        width: 5rem;
    }

    .chance {
        min-width: 3rem;
        padding-bottom: 0.5rem;
        font-size: 0.8rem;
        color: var(--secondary);
        font-variant-numeric: tabular-nums;
    }

    .row-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .warn {
        color: var(--secondary);
        font-size: 0.85rem;
    }

    .running {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .running li {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        padding: 0.5rem 0.6rem;
        border-left: 3px solid var(--players);
        background: var(--players-soft);
    }

    .running li .btn {
        align-self: flex-start;
    }

    .who {
        font-size: 0.9rem;
    }

    .savebar {
        grid-column: 1 / -1;
        position: sticky;
        bottom: 0;
        z-index: 20;
        display: flex;
        justify-content: flex-end;
        align-items: center;
        gap: 1rem;
        padding: 0.7rem 0 calc(0.7rem + env(safe-area-inset-bottom));
        background: linear-gradient(to bottom, transparent, var(--background) 35%);
    }

    .state {
        font-size: 0.85rem;
        color: var(--muted);
    }

    .dirty {
        color: var(--secondary);
    }

    @media (max-width: 1000px) {
        .layout {
            grid-template-columns: minmax(0, 1fr);
        }
    }

    @media (max-width: 500px) {
        .grid {
            grid-template-columns: 1fr;
        }

        .grid > span {
            display: none;
        }
    }
</style>
