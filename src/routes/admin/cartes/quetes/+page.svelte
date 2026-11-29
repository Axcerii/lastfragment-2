<script lang="ts">
    // Quêtes : les aventures du MJ, en tableau sur ordinateur, en fiches sur téléphone.
    import { enhance } from "$app/forms";
    import { QUEST_LIMITS, QUEST_STATUSES } from "$lib/quests/types";

    let { data, form } = $props();
    let creating = $state(false);
    let title = $state("");
</script>

<svelte:head>
    <title>Quêtes : Espace MJ</title>
</svelte:head>

<main>
    <nav class="crumbs" aria-label="Fil d’Ariane"><a href="/admin/cartes">Cartes</a> › <span>Quêtes</span></nav>
    <header class="head">
        <div>
            <h1>Quêtes</h1>
            <p class="muted">
                Des aventures en chapitres : missions individuelles, cartes à montrer, énigmes, choix et événements collectifs.
                Les cartes montrées restent à leurs propriétaires.
            </p>
        </div>
        <form
            class="create"
            method="POST"
            action="?/create"
            use:enhance={() => {
                creating = true;
                return async ({ update }) => {
                    creating = false;
                    await update();
                };
            }}
        >
            <input name="title" bind:value={title} maxlength={QUEST_LIMITS.title} placeholder="Titre de la nouvelle aventure" aria-label="Titre de la nouvelle aventure" required />
            <button class="btn btn-accent" disabled={creating || !title.trim()}>Nouvelle aventure</button>
        </form>
    </header>
    {#if form?.error}<p class="message-error" role="alert">{form.error}</p>{/if}

    {#if data.quests.length}
        <div class="table" aria-label="Aventures">
            <div class="row head-row" aria-hidden="true">
                <span>Aventure</span>
                <span>Statut</span>
                <span>Chapitres</span>
                <span>Joueurs</span>
                <span>Événements en cours</span>
                <span>À corriger</span>
            </div>
            {#each data.quests as q (q.id)}
                <a class="row" href="/admin/cartes/quetes/{q.id}">
                    <span class="name">
                        {#if q.cover}<img src={q.cover} alt="" />{:else}<span class="ph" aria-hidden="true">✦</span>{/if}
                        <span><strong>{q.title}</strong><small>/cartes/quetes/{q.slug}</small></span>
                    </span>
                    <span><span class="status {q.status}">{QUEST_STATUSES[q.status]}</span></span>
                    <span data-label="Chapitres">{q.openChapters}/{q.chapters} ouvert{q.openChapters > 1 ? "s" : ""}</span>
                    <span data-label="Joueurs">{q.players} · {q.finished} au bout</span>
                    <span data-label="Événements" class="locks">
                        {#each q.locks as l, i (i)}
                            <span class="lock" class:filled={l.filled}>
                                {l.title}
                                <span class="bar"><span style="width: {l.filled ? 100 : l.percent}%"></span></span>
                            </span>
                        {:else}<span class="muted">—</span>{/each}
                    </span>
                    <span data-label="À corriger">
                        {#if q.errors}<span class="errors">{q.errors} erreur{q.errors > 1 ? "s" : ""}</span>{:else}<span class="ok">Prête</span>{/if}
                    </span>
                </a>
            {/each}
        </div>
    {:else}
        <section class="empty panel">
            <h2>Aucune aventure pour l’instant</h2>
            <p>Donne un titre ci-dessus : l’aventure est créée en brouillon, avec un premier chapitre et une première étape à écrire.</p>
        </section>
    {/if}
</main>

<style>
    main {
        width: min(1300px, 94%);
        margin: 0 auto;
        padding: 1.5rem 0 4rem;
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
        font-size: 2.2rem;
        margin: 0;
    }

    .head p {
        font-size: 0.85rem;
        max-width: 60ch;
    }

    .create {
        display: flex;
        gap: 0.5rem;
        flex-wrap: wrap;
    }

    .create input {
        width: min(22rem, 100%);
        height: 40px;
        font-size: 16px;
    }

    .table {
        display: flex;
        flex-direction: column;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        overflow: hidden;
    }

    .row {
        display: grid;
        grid-template-columns: minmax(0, 2.4fr) 0.8fr 1fr 1fr minmax(0, 1.6fr) 0.8fr;
        gap: 0.8rem;
        align-items: center;
        padding: 0.7rem 0.9rem;
        border-top: 1px solid var(--border);
        color: var(--foreground);
        text-decoration: none;
        font-size: 0.85rem;
    }

    a.row:hover,
    a.row:focus-visible {
        background: rgba(255, 255, 255, 0.04);
    }

    .head-row {
        border-top: none;
        background: var(--surface);
        font-size: 0.7rem;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--muted);
    }

    .name {
        display: flex;
        align-items: center;
        gap: 0.7rem;
        min-width: 0;
    }

    .name img,
    .ph {
        width: 3rem;
        height: 3rem;
        flex: none;
        border-radius: var(--radius);
        object-fit: cover;
        background: var(--surface-raised);
    }

    .ph {
        display: grid;
        place-items: center;
        color: var(--secondary);
    }

    .name > span {
        display: flex;
        flex-direction: column;
        min-width: 0;
    }

    .name strong {
        font-family: var(--titleFont);
        font-size: 1.1rem;
    }

    .name small {
        color: var(--muted);
        font-size: 0.7rem;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .status {
        padding: 0.1rem 0.5rem;
        border-radius: 999px;
        border: 1px solid var(--border);
        font-size: 0.75rem;
    }

    .status.publiee {
        border-color: var(--players);
        color: var(--players);
    }

    .status.archivee {
        color: var(--muted);
    }

    .locks {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
    }

    .lock {
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
        font-size: 0.75rem;
    }

    .bar {
        height: 5px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.1);
        overflow: hidden;
    }

    .bar span {
        display: block;
        height: 100%;
        background: var(--accent);
    }

    .lock.filled .bar span {
        background: var(--players);
    }

    .errors {
        color: #ff9c9c;
    }

    .ok {
        color: var(--players);
    }

    .empty {
        text-align: center;
    }

    @media (max-width: 900px) {
        .head-row {
            display: none;
        }

        .row {
            grid-template-columns: 1fr 1fr;
            gap: 0.5rem 0.8rem;
        }

        .name {
            grid-column: 1 / -1;
        }

        .row > [data-label]::before {
            content: attr(data-label);
            display: block;
            font-size: 0.65rem;
            color: var(--muted);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
    }
</style>
