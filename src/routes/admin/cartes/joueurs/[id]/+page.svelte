<script lang="ts">
    // Page d'un joueur dans l'espace MJ : sa réserve de boosters, ses ouvertures, et ses cartes
    // (don, retrait vers la réserve du MJ, déplacement vers un autre joueur, vitrine).
    import { enhance } from "$app/forms";
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import { untrack } from "svelte";
    import Countdown from "$lib/components/cards/Countdown.svelte";
    import { portrait } from "$lib/game/labels";
    import WearHint from "$lib/components/cards/WearHint.svelte";
    import { formatSerial, formatWear, padNumber, parseWear, RARITIES, rarityLabel, wearTier } from "$lib/cards/types";

    let { data, form } = $props();

    const UNSEEN_DAYS = 14;

    // ─── Cartes : filtre, pages et sélection ───
    // Filtres, tri et pages passent par l'adresse : le serveur ne renvoie qu'une page à la fois.
    let query = $state(untrack(() => data.list.query));
    let rarity = $state(untrack(() => data.list.rarity));
    let order = $state(untrack(() => data.list.order));
    let selected = $state<number[]>([]);

    const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    let shown = $derived(data.copies);
    let allShown = $derived(shown.length > 0 && shown.every((c) => selected.includes(c.id)));

    function show(p = 1, scroll = false) {
        const params = new URLSearchParams(page.url.searchParams);
        const set = (name: string, value: string) => (value ? params.set(name, value) : params.delete(name));
        set("q", query.trim());
        set("rarete", rarity ? String(rarity) : "");
        set("ordre", order === "carte" ? "" : order);
        set("p", p > 1 ? String(p) : "");
        goto(`?${params}`, { keepFocus: true, noScroll: !scroll, replaceState: !scroll });
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    function search() {
        clearTimeout(timer);
        timer = setTimeout(() => show(), 300);
    }

    function toggleAll() {
        const ids = shown.map((c) => c.id);
        selected = allShown ? selected.filter((id) => !ids.includes(id)) : [...new Set([...selected, ...ids])];
    }

    // Les cases cochées survivent aux changements de page ; elles sont vidées après une action en lot
    // réussie (les exemplaires retirés ou déplacés ne sont plus là).
    const batch = () => async ({ result, update }: { result: { type: string }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
        if (result.type === "success") selected = [];
        await update({ reset: false });
    };

    // ─── Don d'une carte ───
    let giveQuery = $state("");
    let giveWear = $state("");
    let giveCheck = $derived(parseWear(giveWear));
    let giveOptions = $derived(
        giveQuery
            ? data.templates.filter((t) => normalize(`${t.name} ${t.set ?? ""} ${padNumber(t.number)}`).includes(normalize(giveQuery)))
            : data.templates,
    );

    const date = (iso: string) =>
        new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
    const replayable = (iso: string) => Date.now() - new Date(iso).getTime() < UNSEEN_DAYS * 86_400_000;
    const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:head>
    <title>Cartes de {data.player.name} : Espace MJ</title>
</svelte:head>

<main>
    <a class="back" href="/admin/cartes/joueurs">← Cartes par joueur</a>

    <header class="head">
        <img src={portrait(data.player.portrait)} alt="" />
        <div>
            <h1>{data.player.name}</h1>
            <p class="muted">
                {data.player.login} · {data.stats.copies} carte{data.stats.copies > 1 ? "s" : ""} ({data.stats.distinct} différente{data.stats.distinct > 1 ? "s" : ""})
                {#if data.stats.uniques}· {data.stats.uniques} Unique{data.stats.uniques > 1 ? "s" : ""}{/if}
                {#if data.stats.pendingTrades}· {data.stats.pendingTrades} échange{data.stats.pendingTrades > 1 ? "s" : ""} en attente{/if}
            </p>
        </div>
        <nav>
            {#if data.player.characterId}<a class="btn btn-small" href="/admin/fiches/{data.player.id}">Fiche</a>{/if}
            <a class="btn btn-small" href="/cartes/joueurs/{data.player.id}">Collection côté joueur</a>
        </nav>
    </header>

    {#if form?.error}<p class="message-error" role="alert">{form.error}</p>{/if}
    {#if form?.message}
        <p class="message-success" role="status">
            {form.message}
            {#each form.given ?? [] as c (c.id)}<a class="copy-link" href="/cartes/carte/{c.id}">Voir l’exemplaire #{c.serial}</a>{/each}
        </p>
    {/if}

    <div class="columns">
        <section class="panel boosters">
            <h2>Boosters</h2>
            {#if data.wallet}
                <p class="stock">
                    <b>{data.wallet.stock}</b> / {data.rules.max} en réserve
                    <span class="muted small">
                        · {data.wallet.opened} ouvert{data.wallet.opened > 1 ? "s" : ""}
                        {#if data.wallet.nextAt}· prochain dans <Countdown until={data.wallet.nextAt} />{:else}· réserve pleine, le compteur attend{/if}
                    </span>
                </p>
            {:else}
                <p class="muted small">
                    Jamais venu sur les cartes : {data.rules.starter} booster{data.rules.starter > 1 ? "s" : ""} de départ l’attendent.
                    Fixer la réserve ici remplace ces boosters de départ.
                </p>
            {/if}

            <form method="POST" action="?/gift" use:enhance={keep} class="row">
                <label class="grow">Ajouter / retirer <input name="amount" type="number" min="-50" max="50" value="1" /></label>
                <button class="btn btn-accent">Appliquer</button>
            </form>
            <form method="POST" action="?/stock" use:enhance={keep} class="row">
                <label class="grow">Réserve exacte <input name="stock" type="number" min="0" max="99" value={data.wallet?.stock ?? data.rules.starter} /></label>
                <button class="btn">Fixer</button>
            </form>
            <p class="muted small">Ajouter peut dépasser le maximum. Fixer la réserve relance le compteur du prochain booster.</p>

            <h3>Fragments <span class="muted small">(monnaie de la boutique) : <b>{data.points.toLocaleString("fr-FR")}</b></span></h3>
            <form method="POST" action="?/fragments" use:enhance={keep} class="row">
                <label class="grow">Ajouter / retirer <input name="amount" type="number" min="-100000" max="100000" value="10" /></label>
                <button class="btn btn-accent">Donner</button>
            </form>
            <form method="POST" action="?/points" use:enhance={keep} class="row">
                <label class="grow">Montant exact <input name="points" type="number" min="0" max="999999" value={data.points} /></label>
                <button class="btn">Fixer</button>
            </form>
            {#if data.held.length}
                <p class="small">
                    Boosters gardés :
                    {#each data.held as h, i (h.setId)}{i ? ", " : ""}<b>{h.count}</b> « {h.name} »{h.special ? " (spécial)" : ""}{/each}
                </p>
            {/if}
            {#if data.sets.length}
                <form method="POST" action="?/held" use:enhance={keep} class="row">
                    <select name="setId" aria-label="Série du booster">
                        {#each data.sets as s (s.id)}<option value={s.id}>{s.name}{s.special ? " (spécial)" : ""}</option>{/each}
                    </select>
                    <input name="amount" type="number" min="-50" max="50" value="1" aria-label="Nombre de boosters de série" />
                    <button class="btn">Donner</button>
                </form>
                <p class="muted small">Boosters d’une série gardés à part : ils s’ouvrent même si la série n’est pas proposée.</p>
            {/if}
        </section>

        <section class="panel give">
            <h2>Donner une carte</h2>
            <form method="POST" action="?/give" use:enhance={keep}>
                <input type="search" placeholder="Filtrer les cartes…" bind:value={giveQuery} aria-label="Filtrer les cartes à donner" />
                <select name="templateId" required size="6" aria-label="Carte à donner">
                    {#each giveOptions as t (t.id)}
                        <option value={t.id} disabled={t.remaining === 0} style="--c: var(--rarity-{t.rarity})">
                            {t.set ? `${t.set} ${padNumber(t.number)}` : "Hors série"} · {t.name} · {rarityLabel(t.rarity)}{t.remaining !== null ? ` · reste ${t.remaining}` : ""}
                        </option>
                    {/each}
                </select>
                <div class="row">
                    <label class="count">Exemplaires <input name="count" type="number" min="1" max="20" value="1" /></label>
                    <label class="grow">
                        Usure exacte
                        <input name="wear" type="text" inputmode="decimal" autocomplete="off" placeholder="Au hasard" bind:value={giveWear} aria-describedby="give-wear-help" />
                    </label>
                    <button class="btn btn-accent" disabled={!giveCheck.ok}>Donner</button>
                </div>
                <WearHint id="give-wear-help" text={giveWear} />
            </form>
        </section>
    </div>

    <section class="panel">
        <header class="bar">
            <h2>Collection</h2>
            <div class="filters">
                <input type="search" placeholder="Nom, série, n°…" bind:value={query} oninput={search} aria-label="Chercher dans la collection" />
                <select bind:value={rarity} onchange={() => show()} aria-label="Rareté">
                    <option value={0}>Toutes raretés</option>
                    {#each RARITIES as label, i (label)}<option value={i + 1}>{label}</option>{/each}
                </select>
                <select bind:value={order} onchange={() => show()} aria-label="Ordre">
                    <option value="carte">Par carte</option>
                    <option value="usee">État : plus usées d’abord</option>
                    <option value="neuve">État : mieux conservées d’abord</option>
                </select>
            </div>
        </header>

        {#if data.stats.copies === 0}
            <p class="muted">Aucune carte pour l’instant.</p>
        {:else}
            <form method="POST" use:enhance={batch}>
                {#each selected as id (id)}<input type="hidden" name="cards" value={id} />{/each}
                <div class="actions">
                    <span class="muted small">{selected.length} cochée{selected.length > 1 ? "s" : ""}</span>
                    <button class="btn btn-small btn-danger" formaction="?/remove" disabled={!selected.length}
                        onclick={(e) => { if (!confirm(`Retirer ${selected.length} carte(s) à ${data.player.name} ? Elles iront dans ta réserve.`)) e.preventDefault(); }}>
                        Retirer
                    </button>
                    <select name="toId" aria-label="Déplacer vers">
                        <option value="">Déplacer vers…</option>
                        {#each data.players as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
                    </select>
                    <button class="btn btn-small" formaction="?/move" disabled={!selected.length}>Déplacer</button>
                    <button class="btn btn-small" formaction="?/unpin" disabled={!selected.length}>Retirer de la vitrine</button>
                </div>

                <div class="table">
                    <table>
                        <thead>
                            <tr>
                                <th><input type="checkbox" checked={allShown} onchange={toggleAll} aria-label="Tout cocher" /></th>
                                <th>Carte</th>
                                <th>Série</th>
                                <th>Exemplaire</th>
                                <th>Usure</th>
                                <th>Origine</th>
                                <th>Obtenue</th>
                            </tr>
                        </thead>
                        <tbody>
                            {#each shown as c (c.id)}
                                <tr style="--c: var(--rarity-{c.template.rarity})">
                                    <td><input type="checkbox" value={c.id} bind:group={selected} aria-label="Cocher {c.template.name} {formatSerial(c.serial, c.template.maxPrints)}" /></td>
                                    <td class="name">
                                        {#if c.template.thumb}<img src={c.template.thumb} alt="" loading="lazy" />{:else}<span class="blank"></span>{/if}
                                        <a href="/cartes/carte/{c.id}">{c.template.name}</a>
                                        {#if c.pinned}<span class="pin" title="En vitrine">★</span>{/if}
                                        <i class="gem" title={rarityLabel(c.template.rarity)}></i>
                                    </td>
                                    <td>{c.template.set ? `${c.template.set} ${padNumber(c.template.number)}` : "—"}</td>
                                    <td class="num">{formatSerial(c.serial, c.template.maxPrints)}</td>
                                    <td class="num" title={wearTier(c.wear).label}>{formatWear(c.wear)}</td>
                                    <td>{c.origin === "mj" ? "Don du MJ" : c.origin === "boutique" ? "Boutique" : "Booster"}</td>
                                    <td class="num">{date(c.obtainedAt)}</td>
                                </tr>
                            {:else}
                                <tr><td colspan="7" class="muted">Aucune carte ne correspond.</td></tr>
                            {/each}
                        </tbody>
                    </table>
                </div>
                {#if data.list.pages > 1}
                    <nav class="pager" aria-label="Pages">
                        <button type="button" class="btn btn-small" disabled={data.list.page === 0} onclick={() => show(data.list.page, true)} aria-label="Page précédente">‹</button>
                        <span>Page <strong>{data.list.page + 1}</strong> sur {data.list.pages} <span class="muted small">· {data.list.matching} carte{data.list.matching > 1 ? "s" : ""}</span></span>
                        <button type="button" class="btn btn-small" disabled={data.list.page >= data.list.pages - 1} onclick={() => show(data.list.page + 2, true)} aria-label="Page suivante">›</button>
                    </nav>
                {/if}
            </form>
        {/if}
    </section>

    <section class="panel">
        <h2>Derniers boosters ouverts</h2>
        {#if data.openings.length === 0}
            <p class="muted">Aucun booster ouvert.</p>
        {:else}
            <div class="table">
                <table>
                    <thead><tr><th>Date</th><th>Booster</th><th>Paquet</th><th>Cartes</th><th>Vu</th><th></th></tr></thead>
                    <tbody>
                        {#each data.openings as o (o.id)}
                            <tr>
                                <td class="num">{date(o.at)}</td>
                                <td>{o.title} <span class="muted small">{o.code}</span></td>
                                <td>{o.pack ?? "Par défaut"}</td>
                                <td class="num">{o.cards}</td>
                                <td>{o.seen ? "Oui" : "Pas encore"}</td>
                                <td>
                                    {#if o.seen && replayable(o.at)}
                                        <form method="POST" action="?/replay" use:enhance={keep}>
                                            <input type="hidden" name="openingId" value={o.id} />
                                            <button class="btn btn-small" title="Le joueur pourra revoir l’ouverture ; ses cartes ne changent pas.">Reproposer</button>
                                        </form>
                                    {/if}
                                </td>
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
            <p class="muted small">« Reproposer » rejoue l’animation d’ouverture pour le joueur (ouvertures de moins de {UNSEEN_DAYS} jours), sans toucher à ses cartes.</p>
        {/if}
    </section>
</main>

<style>
    main {
        width: min(1100px, 94%);
        margin: 0 auto;
        padding: 1.5rem 0 4rem;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .back {
        color: var(--primary);
        font-size: 0.9rem;
    }

    .head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 1rem;
    }

    .head > div {
        flex: 1;
        min-width: 12rem;
    }

    .head img {
        width: 64px;
        height: 64px;
        border-radius: 50%;
        object-fit: cover;
        object-position: top;
        background: #2a2a2a;
    }

    .head nav {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
    }

    h1 {
        font-size: 2rem;
    }

    h2 {
        font-size: 1.2rem;
    }

    h3 {
        font-size: 1rem;
        margin-top: 0.5rem;
        color: var(--accent);
    }

    .columns {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
        gap: 1rem;
    }

    section,
    .give form {
        display: flex;
        flex-direction: column;
        gap: 0.7rem;
    }

    .row {
        display: flex;
        align-items: flex-end;
        gap: 0.6rem;
    }

    .grow {
        flex: 1;
    }

    /* Don d'une carte : sur téléphone, le bouton passe à la ligne plutôt que d'écraser l'usure. */
    .give .row {
        flex-wrap: wrap;
    }

    .count {
        flex: 0 0 5rem;
    }

    .give .grow {
        flex: 1 1 8rem;
    }

    .give .row > .btn {
        margin-left: auto;
    }

    .copy-link {
        margin-left: 0.6rem;
        color: inherit;
        text-decoration: underline;
        white-space: nowrap;
    }

    label {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        font-size: 0.85rem;
    }

    input:not([type="checkbox"]),
    select:not([size]) {
        height: 40px;
        font-size: 16px;
    }

    select {
        padding-top: 0;
        padding-bottom: 0;
    }

    select[size] {
        height: 11rem;
        font-size: 0.9rem;
        padding: 0.3rem;
    }

    .filters input,
    .filters select {
        width: auto;
        min-width: 10rem;
    }

    .stock b {
        font-size: 1.6rem;
        color: var(--primary);
    }

    .small {
        font-size: 0.78rem;
    }

    .bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.6rem;
    }

    .filters,
    .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
    }

    .actions {
        position: sticky;
        top: 0;
        z-index: 2;
        padding: 0.5rem 0;
        background: var(--surface);
    }

    .actions select {
        height: 34px;
        font-size: 0.9rem;
        max-width: 14rem;
    }

    .table {
        overflow-x: auto;
    }

    table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.88rem;
    }

    th,
    td {
        padding: 0.35rem 0.5rem;
        text-align: left;
        border-bottom: 1px solid var(--border);
        white-space: nowrap;
    }

    th {
        font-weight: 600;
        color: var(--muted);
        font-size: 0.78rem;
    }

    .num {
        font-variant-numeric: tabular-nums;
    }

    .name {
        display: flex;
        align-items: center;
        gap: 0.5rem;
    }

    .name img,
    .blank {
        width: 28px;
        height: 28px;
        border-radius: 4px;
        object-fit: cover;
        object-position: top;
        background: #2a2a2a;
        flex-shrink: 0;
    }

    .name a {
        color: var(--foreground);
        text-decoration: underline;
        text-decoration-color: color-mix(in srgb, var(--c) 60%, transparent);
    }

    .gem {
        width: 0.55rem;
        height: 0.55rem;
        transform: rotate(45deg);
        background: var(--c);
        flex-shrink: 0;
    }

    .pin {
        color: var(--primary);
    }

    .pager {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 1rem;
        padding-top: 0.5rem;
        font-variant-numeric: tabular-nums;
    }

    .pager .btn {
        min-width: 2.75rem;
        font-size: 1.2rem;
    }
</style>
