<script lang="ts">
    // Éditeur d'une étape de quête. Pensé pour l'ordinateur : les blocs à gauche, l'aperçu du joueur
    // au centre, la condition et la récompense à droite (sous les blocs sur un écran moyen). Sur
    // téléphone, tout s'empile et l'aperçu passe dans un onglet.
    //
    // Rien ne se perd : une copie du travail en cours reste dans le navigateur jusqu'à
    // l'enregistrement, et quitter une page modifiée demande confirmation.
    import { untrack } from "svelte";
    import { beforeNavigate, invalidateAll } from "$app/navigation";
    import { enhance } from "$app/forms";
    import RewardEditor from "$lib/components/cards/creator/RewardEditor.svelte";
    import BlockEditor from "$lib/components/quests/BlockEditor.svelte";
    import GateEditor from "$lib/components/quests/GateEditor.svelte";
    import GatePreview from "$lib/components/quests/GatePreview.svelte";
    import StepBlocks from "$lib/components/quests/StepBlocks.svelte";
    import { emptyReward, type ShopReward } from "$lib/cards/shop";
    import { QUEST_LIMITS, type Block, type Gate } from "$lib/quests/types";

    let { data, form } = $props();

    const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
    type Draft = { title: string; blocks: Block[]; gate: Gate; reward: ShopReward };

    const fromData = (): Draft => ({
        title: data.step.title,
        blocks: clone(data.step.blocks),
        gate: clone(data.step.gate),
        reward: clone(data.step.reward ?? emptyReward()),
    });

    let title = $state(untrack(() => data.step.title));
    let blocks = $state<Block[]>(untrack(() => clone(data.step.blocks)));
    let gate = $state<Gate>(untrack(() => clone(data.step.gate)));
    let reward = $state<ShopReward>(untrack(() => clone(data.step.reward ?? emptyReward())));
    let saved = $state(untrack(() => JSON.stringify(fromData())));
    let savedAt = $state<string | null>(null);
    let error = $state("");
    let saving = $state(false);
    let tab = $state<"ecrire" | "apercu">("ecrire");
    let rewardOpen = $state(untrack(() => !!data.step.reward));
    let formEl: HTMLFormElement | undefined = $state();

    let current = $derived(JSON.stringify({ title, blocks, gate, reward }));
    let dirty = $derived(current !== saved);

    // ─── Copie de secours dans le navigateur ───
    const KEY = untrack(() => `quete-etape-${data.step.id}`);
    let restorable = $state<{ at: string; draft: Draft } | null>(null);

    $effect(() => {
        try {
            const raw = localStorage.getItem(KEY);
            if (!raw) return;
            const stored = JSON.parse(raw) as { at: string; draft: Draft };
            if (JSON.stringify(stored.draft) !== untrack(() => saved) && stored.at > untrack(() => data.updatedAt)) restorable = stored;
            else localStorage.removeItem(KEY);
        } catch {
            /* stockage indisponible */
        }
    });

    $effect(() => {
        const value = current;
        if (!dirty) return;
        const timer = setTimeout(() => {
            try {
                localStorage.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), draft: JSON.parse(value) }));
            } catch {
                /* stockage plein ou bloqué : l'alerte avant de quitter reste */
            }
        }, 800);
        return () => clearTimeout(timer);
    });

    function restore() {
        if (!restorable) return;
        ({ title, blocks, gate, reward } = clone(restorable.draft));
        rewardOpen = !!(reward.points || reward.boosters || reward.held.length || reward.cards.length);
        restorable = null;
    }

    function forget() {
        restorable = null;
        try {
            localStorage.removeItem(KEY);
        } catch {
            /* rien */
        }
    }

    beforeNavigate(({ cancel, willUnload }) => {
        if (!dirty || saving) return;
        if (willUnload) {
            cancel();
            return;
        }
        if (!confirm("Des modifications ne sont pas enregistrées. Quitter quand même ?")) cancel();
    });

    function keydown(e: KeyboardEvent) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            if (!saving) formEl?.requestSubmit();
        }
    }

    // ─── Aperçu ───
    let names = $derived({
        template: (id: number) => data.templates.find((t) => t.id === id)?.name,
        set: (id: number) => data.sets.find((s) => s.id === id)?.name,
    });
    let index = $derived(data.siblings.findIndex((s) => s.id === data.step.id));
    let isStart = $derived(data.chapter.startStepId === data.step.id);
    let newTitle = $state("");
</script>

<svelte:window onkeydown={keydown} />

<svelte:head>
    <title>{title || "Étape"} · {data.quest.title} : Espace MJ</title>
</svelte:head>

<main>
    <nav class="crumbs" aria-label="Fil d’Ariane">
        <a href="/admin/cartes">Cartes</a> ›
        <a href="/admin/cartes/quetes">Quêtes</a> ›
        <a href="/admin/cartes/quetes/{data.quest.id}">{data.quest.title}</a> ›
        <span>Chapitre {data.chapter.position} : {data.chapter.title}</span>
    </nav>

    <header class="head">
        <label class="title">
            <span class="kicker">Étape {index + 1} sur {data.siblings.length}{isStart ? " · départ du chapitre" : ""}</span>
            <input bind:value={title} maxlength={QUEST_LIMITS.stepTitle} aria-label="Titre de l’étape (vu par toi seul)" placeholder="Titre de l’étape (vu par toi seul)" />
        </label>
        <div class="actions">
            {#if data.here}<span class="here">{data.here} joueur{data.here > 1 ? "s" : ""} ici</span>{/if}
            <a class="btn btn-small" href="/cartes/quetes/{data.quest.slug}" target="_blank" rel="noopener">Tester comme un joueur</a>
            <form method="POST" action="?/duplicate" use:enhance>
                <button class="btn btn-small" disabled={dirty} title={dirty ? "Enregistre d’abord" : ""}>Dupliquer</button>
            </form>
            <form
                method="POST"
                action="?/delete"
                use:enhance={({ cancel }) => {
                    if (!confirm("Supprimer cette étape ? Les flèches qui y mènent devront être refaites.")) return cancel();
                    // La page va changer : pas d'alerte « modifications non enregistrées » pour une étape supprimée.
                    const before = saved;
                    saved = current;
                    return async ({ result, update }) => {
                        if (result.type === "failure") {
                            saved = before;
                            error = String(result.data?.error ?? "Suppression impossible.");
                        }
                        await update();
                    };
                }}
            >
                <button class="btn btn-small btn-danger">Supprimer</button>
            </form>
        </div>
    </header>

    {#if restorable}
        <div class="restore" role="alert">
            <span>Une version non enregistrée de cette étape existe (du {new Date(restorable.at).toLocaleString("fr-FR")}).</span>
            <button type="button" class="btn btn-small btn-accent" onclick={restore}>La reprendre</button>
            <button type="button" class="btn btn-small" onclick={forget}>L’oublier</button>
        </div>
    {/if}

    <div class="tabs" role="tablist" aria-label="Vue">
        <button type="button" role="tab" aria-selected={tab === "ecrire"} class:on={tab === "ecrire"} onclick={() => (tab = "ecrire")}>Écrire</button>
        <button type="button" role="tab" aria-selected={tab === "apercu"} class:on={tab === "apercu"} onclick={() => (tab = "apercu")}>Aperçu joueur</button>
    </div>

    <div class="layout" data-tab={tab}>
        <section class="write" aria-label="Texte de l’étape">
            <h2>Ce que lit le joueur</h2>
            <BlockEditor bind:blocks characters={data.characters} />
        </section>

        <aside class="side" aria-label="Condition et récompense">
            <section class="panel-ish">
                <h2>Pour passer</h2>
                <GateEditor bind:gate siblings={data.siblings} currentId={data.step.id} templates={data.templates} sets={data.sets} facts={data.facts} />
                <form
                    class="sibling"
                    method="POST"
                    action="?/addSibling"
                    use:enhance={() => async ({ result, update }) => {
                        if (result.type === "failure") error = String(result.data?.error ?? "Création impossible.");
                        else newTitle = "";
                        await update({ reset: false, invalidateAll: true });
                    }}
                >
                    <input type="hidden" name="chapterId" value={data.chapter.id} />
                    <input name="title" bind:value={newTitle} maxlength={QUEST_LIMITS.stepTitle} placeholder="Titre d’une nouvelle étape" aria-label="Titre d’une nouvelle étape" />
                    <button class="btn btn-small">+ Créer dans ce chapitre</button>
                </form>
                {#if form && "created" in form && form.created}
                    <p class="muted small">Étape créée : choisis-la dans la liste ci-dessus, puis enregistre.</p>
                {/if}
            </section>

            <section class="panel-ish">
                <h2>
                    <label class="check"><input type="checkbox" bind:checked={rewardOpen} onchange={() => { if (!rewardOpen) reward = emptyReward(); }} /> Récompense en passant l’étape</label>
                </h2>
                {#if rewardOpen}
                    <p class="muted small">Donnée une seule fois par joueur, la première fois qu’il passe cette étape.</p>
                    <RewardEditor bind:reward templates={data.templates} sets={data.sets} legend="Le joueur reçoit" />
                {/if}
            </section>
        </aside>

        <section class="preview" aria-label="Aperçu côté joueur">
            <div class="sticky">
                <h2>Aperçu joueur</h2>
                <article class="page">
                    <p class="chapter">Chapitre {data.chapter.position} · {data.chapter.title}</p>
                    {#if blocks.length}
                        <StepBlocks {blocks} />
                    {:else}
                        <p class="muted">Cette étape n’a encore aucun bloc.</p>
                    {/if}
                    <GatePreview {gate} {names} />
                </article>
            </div>
        </section>
    </div>

    <form
        bind:this={formEl}
        class="savebar"
        method="POST"
        action="?/save"
        use:enhance={() => {
            saving = true;
            error = "";
            const sent = current;
            return async ({ result }) => {
                saving = false;
                if (result.type === "failure") {
                    error = String(result.data?.error ?? "Enregistrement impossible.");
                    return;
                }
                if (result.type === "success" && result.data?.step) {
                    const step = result.data.step as { blocks: Block[]; gate: Gate };
                    // Le serveur renvoie les blocs prêts (copies WebP, portraits) : l'aperçu les prend.
                    if (current === sent) {
                        blocks = clone(step.blocks);
                        gate = clone(step.gate);
                    }
                    saved = JSON.stringify({ title, blocks, gate, reward });
                    savedAt = String(result.data.at ?? new Date().toISOString());
                    try {
                        localStorage.removeItem(KEY);
                    } catch {
                        /* rien */
                    }
                    await invalidateAll();
                }
            };
        }}
    >
        <input type="hidden" name="title" value={title} />
        <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
        <input type="hidden" name="gate" value={JSON.stringify(gate)} />
        <input type="hidden" name="reward" value={JSON.stringify(rewardOpen ? reward : null)} />
        <span class="state" role="status">
            {#if error}<span class="message-error">{error}</span>
            {:else if saving}Enregistrement…
            {:else if dirty}<span class="dirty">Modifications non enregistrées</span>
            {:else if savedAt}Enregistré à {new Date(savedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
            {:else}Tout est enregistré{/if}
        </span>
        <button class="btn btn-accent" disabled={saving || !dirty}>Enregistrer <kbd>Ctrl S</kbd></button>
    </form>
</main>

<style>
    main {
        width: min(1600px, 96%);
        margin: 0 auto;
        padding: 1.5rem 0 0;
        display: flex;
        flex-direction: column;
        gap: 0.9rem;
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
        align-items: flex-end;
        justify-content: space-between;
        gap: 0.8rem;
    }

    .title {
        flex: 1;
        min-width: min(100%, 22rem);
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
    }

    .kicker {
        font-size: 0.7rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--secondary);
    }

    .title input {
        height: 48px;
        background: transparent;
        color: var(--foreground);
        border: none;
        border-bottom: 1px solid var(--border);
        border-radius: 0;
        padding: 0;
        font-family: var(--titleFont);
        font-size: 1.8rem;
    }

    .title input:focus {
        outline: none;
        border-bottom-color: var(--accent);
    }

    .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.4rem;
    }

    .here {
        font-size: 0.75rem;
        color: var(--players);
    }

    .restore {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
        padding: 0.6rem 0.8rem;
        border: 1px solid var(--secondary);
        border-radius: var(--radius);
        font-size: 0.85rem;
    }

    h2 {
        margin: 0 0 0.5rem;
        font-size: 1.15rem;
        color: var(--accent);
    }

    .tabs {
        display: none;
    }

    .layout {
        display: grid;
        grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 0.85fr);
        grid-template-areas: "write preview side";
        gap: 1rem;
        align-items: start;
    }

    .write {
        grid-area: write;
    }

    .side {
        grid-area: side;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .preview {
        grid-area: preview;
        align-self: stretch;
    }

    .sticky {
        position: sticky;
        top: 1rem;
        max-height: calc(100dvh - 6rem);
        overflow-y: auto;
    }

    .page {
        padding: 1.4rem 1.5rem;
        border-radius: var(--radius);
        border: 1px solid var(--border);
        background: rgba(0, 0, 0, 0.35);
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .chapter {
        margin: 0;
        font-size: 0.7rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--muted);
    }

    .panel-ish {
        padding: 0.8rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: var(--surface);
    }

    .sibling {
        display: flex;
        gap: 0.4rem;
        margin-top: 0.8rem;
        padding-top: 0.6rem;
        border-top: 1px dashed var(--border);
    }

    .sibling input {
        height: 32px;
        font-size: 14px;
    }

    .check {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        font-size: 1rem;
        cursor: pointer;
    }

    .small {
        font-size: 0.75rem;
        margin: 0.3rem 0;
    }

    .savebar {
        position: sticky;
        bottom: 0;
        z-index: 20;
        display: flex;
        align-items: center;
        justify-content: flex-end;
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

    kbd {
        font-family: inherit;
        font-size: 0.65rem;
        opacity: 0.7;
        border: 1px solid currentColor;
        border-radius: 3px;
        padding: 0 0.25rem;
    }

    /* Écran moyen : condition et récompense passent sous les blocs, l'aperçu reste à côté. */
    @media (max-width: 1450px) {
        .layout {
            grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
            grid-template-areas:
                "write preview"
                "side preview";
        }
    }

    /* Téléphone et petite tablette : tout s'empile, l'aperçu passe dans un onglet. */
    @media (max-width: 900px) {
        main {
            width: 94%;
        }

        .tabs {
            display: flex;
            gap: 0.3rem;
            position: sticky;
            top: 0;
            z-index: 15;
            padding: 0.4rem 0;
            background: var(--background);
        }

        .tabs button {
            flex: 1;
            min-height: 38px;
            border: 1px solid var(--border);
            border-radius: var(--radius);
            background: none;
            color: var(--foreground);
        }

        .tabs button.on {
            border-color: var(--accent);
            background: color-mix(in srgb, var(--accent) 18%, transparent);
        }

        .layout {
            grid-template-columns: minmax(0, 1fr);
            grid-template-areas: "write" "side" "preview";
        }

        .layout[data-tab="ecrire"] .preview,
        .layout[data-tab="apercu"] .write,
        .layout[data-tab="apercu"] .side {
            display: none;
        }

        .sticky {
            position: static;
            max-height: none;
        }

        .page {
            padding: 1rem;
        }

        .title input {
            font-size: 1.4rem;
        }

        .savebar kbd {
            display: none;
        }
    }

    /* Le bouton du menu du site flotte en haut à droite : les onglets lui laissent la place. */
    @media (max-width: 600px) {
        .tabs {
            padding-right: 5.2rem;
        }
    }
</style>
