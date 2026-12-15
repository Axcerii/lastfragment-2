<script lang="ts">
    // Journal d'une aventure : la ligne de quête des chapitres, la page en cours comme un livre
    // (lettrine, ornements), puis ce qu'il faut faire pour passer — continuer, choisir comme dans un
    // dialogue de jeu, répondre à une énigme, montrer des cartes. Les événements collectifs sont à
    // côté (dessous sur téléphone).
    import "$lib/components/quests/quest-ui.css";
    import { enhance } from "$app/forms";
    import { invalidateAll } from "$app/navigation";
    import CollectibleCard from "$lib/components/cards/CollectibleCard.svelte";
    import Countdown from "$lib/components/cards/Countdown.svelte";
    import Icon from "$lib/components/ui/Icon.svelte";
    import CardShowPicker from "$lib/components/quests/CardShowPicker.svelte";
    import GameScreen from "$lib/components/quests/GameScreen.svelte";
    import StepBlocks from "$lib/components/quests/StepBlocks.svelte";
    import Story from "$lib/components/quests/Story.svelte";
    import { AUTO_COMPOSE, matchesCriteria, suggestCards, type CopyFacts } from "$lib/cards/criteria";
    import { fragmentsLabel, isEmptyReward, rewardItems, type ShopNames, type ShopReward } from "$lib/cards/shop";
    import type { OwnedCard } from "$lib/cards/types";
    import { objectiveLook } from "$lib/expeditions/look";
    import { parseDragons } from "$lib/game/labels";
    import type { SubmitFunction } from "@sveltejs/kit";

    let { data } = $props();
    let j = $derived(data.journal);

    let names = $derived<ShopNames>({
        template: (id) => data.names.templates[id],
        set: (id) => data.names.sets[id],
    });

    // Exemplaires du joueur, avec ce que demandent les critères des quêtes.
    let copies = $derived<CopyFacts[]>(
        data.mine.copies.flatMap((c) => {
            const t = data.mine.templates[c.templateId];
            if (!t) return [];
            return [{ id: c.id, templateId: c.templateId, setId: t.set?.id ?? null, rarity: t.rarity, wear: c.wear, pinned: c.pinned, serial: c.serial, type: t.type, lineages: parseDragons(t.face.dragons), facts: t.face.facts }];
        }),
    );
    let views = $derived(new Map(data.mine.copies.map((c) => [c.id, c])));

    // ─── Gestes ───
    let sending = $state(false);
    let error = $state("");
    let shake = $state(0);
    type Result = {
        wrong?: { waitUntil: string | null };
        reward?: { points: number; boosters: number; held: { setId: number; count: number }[]; cards: OwnedCard[] };
        lifted?: boolean;
        finished?: boolean;
    };
    let result = $state<Result | null>(null);
    let resultOpen = $state(false);

    const submit: SubmitFunction = () => {
        sending = true;
        error = "";
        return async ({ result: r, update }) => {
            sending = false;
            if (r.type === "failure") {
                error = String(r.data?.error ?? "Action impossible.");
                await update({ reset: false });
                return;
            }
            const got = (r.type === "success" ? r.data?.result : null) as Result | null;
            result = got;
            pickOpen = false;
            lockFor = null;
            if (got?.wrong) shake++;
            if (got && (got.reward || got.lifted || got.finished)) resultOpen = true;
            await update();
            if (!got?.wrong) document.getElementById("page")?.scrollIntoView({ behavior: "smooth", block: "start" });
        };
    };

    // ─── Montrer des cartes pour une étape ───
    let pickOpen = $state(false);
    let picks = $state<number[][]>([]);
    let gateLines = $derived(j.current?.gate.kind === "cartes" ? j.current.gate.lines : []);
    let excluded = $derived(new Set(j.current?.excluded ?? []));
    let gateReady = $derived(gateLines.length > 0 && gateLines.every((l, i) => picks[i]?.length === l.count));

    function openPicker() {
        picks = AUTO_COMPOSE ? suggestCards(gateLines, copies, excluded) : gateLines.map(() => []);
        pickOpen = true;
    }

    const matching = (line: (typeof gateLines)[number]) => copies.filter((c) => matchesCriteria(line, c) && !excluded.has(c.id)).length;
    const lineLook = (line: (typeof gateLines)[number]) => objectiveLook({ criteria: line, count: line.count, points: 0 }, names);

    // ─── Contribuer à un verrou ───
    let lockFor = $state<number | null>(null);
    let lockPicks = $state<number[][]>([]);
    let lock = $derived(j.locks.find((l) => l.chapterId === lockFor) ?? null);
    let lockLines = $derived(lock ? lock.lines.map((l) => ({ ...l, need: Math.max(0, l.target - l.done) })) : []);
    let lockExcluded = $derived(new Set(lock?.mineShown ?? []));
    let lockReady = $derived(lockPicks.some((l) => l.length > 0));

    function openLock(chapterId: number) {
        lockFor = chapterId;
        const target = j.locks.find((l) => l.chapterId === chapterId);
        if (!target) return;
        const need = target.lines.map((l) => ({ ...l, count: Math.max(0, l.target - l.done) }));
        lockPicks = AUTO_COMPOSE ? suggestCards(need, copies, new Set(target.mineShown)) : need.map(() => []);
    }

    // ─── Énigme ───
    let waitOver = $state(false);
    let waiting = $derived(!!j.current?.riddleWaitUntil && !waitOver && new Date(j.current.riddleWaitUntil).getTime() > Date.now());
    $effect(() => {
        void j.current?.riddleWaitUntil;
        waitOver = false;
    });

    // ─── Libellés ───
    const rewardText = (r: ShopReward) => rewardItems(r, names).map((i) => i.label).join(", ");
    const fmtDate = (iso: string) => new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    const stepCount = $derived(j.history.reduce((n, g) => n + g.steps.length, 0));
    const initials = (name: string) => name.replace(/\[.*?\]\s*/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
    const linePct = (done: number, target: number) => Math.min(100, (100 * done) / Math.max(1, target));
</script>

<svelte:head>
    <title>{j.quest.title} : Quêtes · Last Fragment</title>
</svelte:head>

<main class="journal">
    <header class="hero" class:has-cover={!!j.quest.cover}>
        {#if j.quest.cover}<img class="cover" src={j.quest.cover} alt="" />{/if}
        <div class="hero-text">
            <a class="back" href="/cartes/quetes">← Salle des quêtes</a>
            <p class="qx-kicker">Aventure</p>
            <h1 class="qx-title">{j.quest.title}</h1>
            {#if j.quest.status === "brouillon"}<p class="draft">Brouillon : seul le MJ voit cette aventure.</p>{/if}
            {#if j.quest.summary}<div class="summary"><Story text={j.quest.summary} reveal /></div>{/if}
        </div>
        {#if j.chapters.length}
            <ol class="questline" aria-label="Chapitres">
                {#each j.chapters as ch (ch.id)}
                    <li class={ch.state}>
                        <span class="node" aria-hidden="true">{ch.state === "fini" ? "✓" : ch.state === "ferme" ? "🔒" : ch.position}</span>
                        <span class="label">
                            <small>Chapitre {ch.position}</small>
                            <span>{ch.title ?? "???"}</span>
                            {#if ch.state === "ferme"}<small class="when">{ch.opensAt ? `le ${new Date(ch.opensAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}` : ch.waitingLock ? "verrouillé" : "bientôt"}</small>{/if}
                        </span>
                    </li>
                {/each}
            </ol>
        {/if}
    </header>

    <div class="layout">
        <div class="reading">
            {#if error}<p class="error" role="alert">{error}</p>{/if}

            {#if j.history.length}
                <details class="reread">
                    <summary><Icon src="/personnages/Plume.svg" color="var(--qx-gold)" size="1.1rem" /> Relire le chemin parcouru <span class="muted">({stepCount} étape{stepCount > 1 ? "s" : ""})</span></summary>
                    {#each j.history as group (group.chapterId + "-" + group.steps[0]?.stepId)}
                        <p class="qx-kicker past-chapter">Chapitre {group.position} · {group.title}</p>
                        {#each group.steps as step, i (step.stepId + "-" + i)}
                            <div class="past">
                                <StepBlocks blocks={step.blocks} />
                                {#if step.choice}<p class="choice">▸ Tu as choisi : « {step.choice} »</p>{/if}
                            </div>
                        {/each}
                    {/each}
                </details>
            {/if}

            {#if j.current}
                {@const cur = j.current}
                <article class="page" id="page">
                    <p class="qx-kicker page-kicker">Chapitre {cur.position} · {cur.chapterTitle}</p>
                    <div class="text"><StepBlocks blocks={cur.step.blocks} reveal /></div>

                    {#if cur.reward && !isEmptyReward(cur.reward)}
                        <p class="reward-hint"><Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold)" size="1.2rem" /> En passant cette étape : {rewardText(cur.reward)}</p>
                    {/if}

                    <div class="qx-divider" aria-hidden="true">◆</div>

                    <div class="gate">
                        {#if cur.gate.kind === "suite" || cur.gate.kind === "fin"}
                            <form method="POST" action="?/advance" use:enhance={submit} class="center">
                                <input type="hidden" name="stepId" value={cur.step.stepId} />
                                <button class="qx-btn qx-btn--lg" disabled={sending}>{cur.gate.label} <span aria-hidden="true">➜</span></button>
                            </form>
                        {:else if cur.gate.kind === "choix"}
                            <p class="prompt">Que fais-tu ?</p>
                            <form method="POST" action="?/advance" use:enhance={submit} class="choices">
                                <input type="hidden" name="stepId" value={cur.step.stepId} />
                                {#each cur.gate.options as option, i (i)}
                                    <button class="choice-btn" name="option" value={i} disabled={sending} style="--i: {i}">
                                        <span class="rune">{String.fromCharCode(65 + i)}</span>
                                        <span class="opt">{option}</span>
                                        <span class="arrow" aria-hidden="true">▸</span>
                                    </button>
                                {/each}
                            </form>
                        {:else if cur.gate.kind === "enigme"}
                            {#if cur.gate.hint}<p class="hint">« {cur.gate.hint} »</p>{/if}
                            {#key shake}
                                <form method="POST" action="?/advance" use:enhance={submit} class="riddle" class:shake={shake > 0}>
                                    <input type="hidden" name="stepId" value={cur.step.stepId} />
                                    <input name="answer" placeholder="Murmure ta réponse…" aria-label="Ta réponse" maxlength="200" autocomplete="off" required disabled={waiting || sending} />
                                    <button class="qx-btn" disabled={waiting || sending}>Répondre</button>
                                </form>
                            {/key}
                            {#if result?.wrong}<p class="wrong" role="status">Ce n’est pas la bonne réponse…</p>{/if}
                            {#if waiting && cur.riddleWaitUntil}
                                <p class="muted small center-text">Tu pourras réessayer dans <Countdown until={cur.riddleWaitUntil} ondone={() => (waitOver = true)} />.</p>
                            {/if}
                        {:else if cur.gate.kind === "cartes"}
                            <p class="prompt">Pour continuer, montre :</p>
                            <ul class="asks">
                                {#each cur.gate.lines as line, i (i)}
                                    {@const have = matching(line)}
                                    {@const look = lineLook(line)}
                                    <li class:ok={have >= line.count}>
                                        <span class="ask-icon"><Icon src={look.icon} color={look.ink} size="1.2rem" /></span>
                                        <span class="ask-text">{look.text}</span>
                                        <span class="have">{have >= line.count ? "✓ Tu l’as" : have ? `${have}/${line.count}` : "Manquante"}</span>
                                    </li>
                                {/each}
                            </ul>
                            <div class="center">
                                <button type="button" class="qx-btn qx-btn--lg" onclick={openPicker} disabled={sending}>{cur.gate.label}</button>
                            </div>
                            <p class="muted small center-text">Tu gardes tes cartes. Un même exemplaire ne sert qu’une fois pour cette étape.</p>
                        {/if}
                    </div>
                </article>
            {:else if j.ahead}
                <article class="page ahead" id="page">
                    {#if j.ahead.kind === "debut"}
                        <Icon src="/personnages/Plume.svg" color="var(--qx-gold)" size="3rem" />
                        <p class="lead">Une nouvelle aventure t’attend.</p>
                        <form method="POST" action="?/start" use:enhance={submit}>
                            <button class="qx-btn qx-btn--lg" disabled={sending}>Commencer l’aventure <span aria-hidden="true">➜</span></button>
                        </form>
                    {:else if j.ahead.kind === "chapitre"}
                        <p class="qx-kicker">Chapitre {j.ahead.position}</p>
                        <p class="lead">{j.ahead.title}</p>
                        <form method="POST" action="?/next" use:enhance={submit}>
                            <button class="qx-btn qx-btn--lg" disabled={sending}>Ouvrir le chapitre <span aria-hidden="true">➜</span></button>
                        </form>
                    {:else if j.ahead.kind === "attente"}
                        <p class="qx-kicker">Chapitre {j.ahead.position}</p>
                        {#if j.ahead.opensAt}
                            <p class="lead">S’ouvre dans <span class="count"><Countdown until={j.ahead.opensAt} ondone={invalidateAll} /></span></p>
                            <p class="muted">{fmtDate(j.ahead.opensAt)}</p>
                        {/if}
                        {#if j.ahead.waitingLock}
                            <p class="lead small-lead">⚔ La communauté doit d’abord remporter l’événement collectif.</p>
                        {/if}
                        {#if !j.ahead.opensAt && !j.ahead.waitingLock}<p class="lead">La suite arrive bientôt.</p>{/if}
                    {:else if j.ahead.kind === "fin"}
                        <Icon src="/layout/Logo.svg" color="var(--qx-gold)" size="3.4rem" />
                        <p class="lead">Tu es au bout de l’aventure.</p>
                        <p class="muted">Tout le chemin parcouru se relit ci-dessus.</p>
                    {:else}
                        <p class="lead">Cette aventure n’a pas encore commencé.</p>
                    {/if}
                </article>
            {/if}
        </div>

        {#if j.locks.length}
            <aside class="events" aria-label="Événements collectifs">
                <p class="qx-kicker">Événements de la communauté</p>
                {#each j.locks as l (l.chapterId)}
                    <article class="event qx-frame" class:filled={l.filled}>
                        <header>
                            <span class="banner" aria-hidden="true">⚔</span>
                            <div>
                                <h3>{l.title}</h3>
                                <span class="qx-ribbon" class:won={l.filled}>{l.filled ? "Remporté" : `Chapitre ${l.chapterPosition}`}</span>
                            </div>
                        </header>
                        {#if l.text}<div class="event-text"><Story text={l.text} reveal /></div>{/if}
                        {#if l.kind === "cartes"}
                            {#each l.lines as line, i (i)}
                                {@const look = objectiveLook({ criteria: line, count: line.target, points: 0 }, names)}
                                <div class="raid">
                                    <span class="raid-label"><Icon src={look.icon} color={look.ink} size="0.95rem" /> {look.text}</span>
                                    <span class="raid-bar" role="progressbar" aria-valuenow={Math.min(line.done, line.target)} aria-valuemin={0} aria-valuemax={line.target} aria-label="Progression">
                                        <span style="width: {linePct(line.done, line.target)}%"></span>
                                    </span>
                                    <span class="raid-num">{Math.min(line.done, line.target)} / {line.target}</span>
                                </div>
                            {/each}
                        {:else}
                            <div class="raid">
                                <span class="raid-label">Aventuriers au bout du chapitre {l.chapterPosition}</span>
                                <span class="raid-bar" role="progressbar" aria-valuenow={Math.min(l.finishers, l.count)} aria-valuemin={0} aria-valuemax={l.count} aria-label="Progression">
                                    <span style="width: {linePct(l.finishers, l.count)}%"></span>
                                </span>
                                <span class="raid-num">{Math.min(l.finishers, l.count)} / {l.count}</span>
                            </div>
                        {/if}
                        {#if !isEmptyReward(l.reward)}<p class="small reward-line"><Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold)" size="1rem" /> Chacun reçoit : {rewardText(l.reward)}</p>{/if}
                        {#if l.contributors.length}
                            <div class="party" aria-label="Participants">
                                {#each l.contributors.slice(0, 8) as c, i (i)}
                                    <span class="avatar" title={l.kind === "cartes" ? `${c.name} : ${c.count} carte${c.count > 1 ? "s" : ""}` : c.name}>{initials(c.name)}</span>
                                {/each}
                                {#if l.contributors.length > 8}<span class="avatar more">+{l.contributors.length - 8}</span>{/if}
                            </div>
                        {/if}
                        {#if l.mine}<p class="small mine">Ta participation : {l.mine} {l.kind === "cartes" ? `carte${l.mine > 1 ? "s" : ""}` : "chapitre fini"}</p>{/if}
                        {#if !l.filled && l.kind === "cartes"}
                            {#if j.started}
                                <button type="button" class="qx-btn qx-btn--sm contribute" onclick={() => openLock(l.chapterId)} disabled={sending}>⚔ Contribuer</button>
                            {:else}
                                <p class="small muted">Commence l’aventure pour participer.</p>
                            {/if}
                        {/if}
                    </article>
                {/each}
            </aside>
        {/if}
    </div>
</main>

<GameScreen bind:open={pickOpen} title="Montrer des cartes" kicker={j.current?.chapterTitle ?? ""}>
    {#if j.current}
        <CardShowPicker lines={gateLines.map((l) => ({ ...l, need: l.count }))} exact bind:picks {copies} {views} templates={data.mine.templates} {excluded} {names} />
    {/if}
    {#snippet footer()}
        {#if j.current}
            <form method="POST" action="?/advance" use:enhance={submit} class="screen-foot">
                <input type="hidden" name="stepId" value={j.current.step.stepId} />
                <input type="hidden" name="picks" value={JSON.stringify(picks)} />
                <p class="muted small">{#if error}<span class="error-inline" role="alert">{error}</span>{:else}Tu gardes tes cartes : elles sont seulement montrées.{/if}</p>
                <button class="qx-btn qx-btn--lg" disabled={!gateReady || sending}>{gateReady ? "Montrer ces cartes" : "Choisis les cartes demandées"}</button>
            </form>
        {/if}
    {/snippet}
</GameScreen>

<GameScreen bind:open={() => lockFor !== null, (v) => { if (!v) lockFor = null; }} title={lock?.title ?? "Contribuer"} kicker="Événement de la communauté">
    {#if lock}
        <CardShowPicker lines={lockLines} exact={false} bind:picks={lockPicks} {copies} {views} templates={data.mine.templates} excluded={lockExcluded} {names} />
    {/if}
    {#snippet footer()}
        {#if lock}
            <form method="POST" action="?/contribute" use:enhance={submit} class="screen-foot">
                <input type="hidden" name="chapterId" value={lock.chapterId} />
                <input type="hidden" name="picks" value={JSON.stringify(lockPicks)} />
                <p class="muted small">{#if error}<span class="error-inline" role="alert">{error}</span>{:else}Chaque carte ne compte qu’une fois pour cet événement.{/if}</p>
                <button class="qx-btn qx-btn--lg" disabled={!lockReady || sending}>
                    {lockReady ? `⚔ Montrer ${lockPicks.flat().length} carte${lockPicks.flat().length > 1 ? "s" : ""}` : "Choisis au moins une carte"}
                </button>
            </form>
        {/if}
    {/snippet}
</GameScreen>

<GameScreen bind:open={resultOpen} title={result?.lifted ? "Victoire commune !" : result?.finished ? "Aventure accomplie" : "Récompense"} kicker={j.quest.title} size="small">
    {#if result}
        <div class="reveal">
            <div class="big-chest" aria-hidden="true">
                <span class="halo"></span>
                <Icon src={result.finished ? "/layout/Logo.svg" : "/objets/categories/Coffre.svg"} color="var(--qx-gold-hi)" size="100%" />
            </div>
            {#if result.lifted}<p class="lead-small">La communauté a réuni ce qu’il fallait : le verrou est levé. Le chapitre suivant s’ouvrira à sa date.</p>{/if}
            {#if result.finished}<p class="lead-small">Tu es au bout de l’aventure. Bravo, aventurier !</p>{/if}
            {#if result.reward}
                <div class="gains">
                    {#if result.reward.points}<span class="gain" style="--i: 0"><Icon src="/layout/Logo.svg" color="var(--qx-gold)" size="1.4rem" /> {fragmentsLabel(result.reward.points)}</span>{/if}
                    {#if result.reward.boosters}<span class="gain" style="--i: 1"><Icon src="/objets/categories/Sac.svg" color="var(--accent)" size="1.4rem" /> {result.reward.boosters} booster{result.reward.boosters > 1 ? "s" : ""} dans ta réserve</span>{/if}
                    {#each result.reward.held as h, i (h.setId)}<span class="gain" style="--i: {2 + i}"><Icon src="/objets/categories/Sac.svg" color="var(--primary)" size="1.4rem" /> {h.count} booster{h.count > 1 ? "s" : ""} « {names.set(h.setId) ?? "Série"} »</span>{/each}
                </div>
                {#if result.reward.cards.length}
                    <div class="got">
                        {#each result.reward.cards as card, i (card.copy.id)}
                            <div class="gotcard" style="--i: {3 + i}"><CollectibleCard card={card.template} copy={card.copy} tilt="hover" glow={card.template.rarity >= 3} label={card.template.name} /></div>
                        {/each}
                    </div>
                {/if}
            {/if}
            <button type="button" class="qx-btn" onclick={() => (resultOpen = false)}>Continuer</button>
        </div>
    {/if}
</GameScreen>

<style>
    .journal {
        width: min(1250px, 94%);
        margin: 0 auto;
        padding: 1.5rem 0 5rem;
        display: flex;
        flex-direction: column;
        gap: 1.6rem;
    }

    .small {
        font-size: 0.78rem;
        margin: 0;
    }

    /* ─── En-tête ─── */

    .hero {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 1.4rem;
        padding: clamp(1.3rem, 4vw, 2.4rem);
        border-radius: 12px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 45%, transparent);
        background:
            url("/personnages/backgroundpattern.webp") center / 70% repeat,
            radial-gradient(90% 120% at 0% 0%, rgba(229, 184, 204, 0.14), transparent 55%),
            radial-gradient(70% 100% at 100% 100%, rgba(210, 182, 116, 0.14), transparent 60%),
            #15120e;
        box-shadow: inset 0 0 0 5px #0f0d0a, inset 0 0 0 6px color-mix(in srgb, var(--qx-gold) 25%, transparent), 0 18px 40px rgba(0, 0, 0, 0.5);
        overflow: hidden;
        isolation: isolate;
    }

    .cover {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        z-index: -2;
    }

    .hero.has-cover::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: -1;
        background: linear-gradient(90deg, rgba(14, 12, 9, 0.95) 0%, rgba(14, 12, 9, 0.75) 55%, rgba(14, 12, 9, 0.35) 100%);
    }

    .hero-text {
        max-width: 62ch;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .back {
        color: var(--qx-gold-hi);
        font-size: 0.85rem;
        text-decoration: none;
    }

    .back:hover {
        text-decoration: underline;
    }

    h1 {
        font-size: clamp(2.2rem, 6vw, 3.4rem);
    }

    .draft {
        margin: 0;
        color: var(--secondary);
        font-size: 0.8rem;
    }

    .summary :global(.story) {
        font-size: 1.05rem;
        color: color-mix(in srgb, var(--foreground) 85%, transparent);
    }

    /* Ligne de quête : un nœud par chapitre, reliés par un trait doré. */
    .questline {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-wrap: wrap;
        gap: 0.8rem 0;
    }

    .questline li {
        position: relative;
        display: flex;
        align-items: center;
        gap: 0.55rem;
        padding-right: 2.6rem;
        color: var(--muted);
    }

    .questline li:not(:last-child)::after {
        content: "";
        position: absolute;
        right: 0.5rem;
        top: 50%;
        width: 1.6rem;
        height: 2px;
        background: color-mix(in srgb, var(--qx-gold) 30%, transparent);
    }

    .questline li.fini:not(:last-child)::after {
        background: var(--qx-gold);
        box-shadow: 0 0 6px var(--qx-gold);
    }

    .node {
        display: grid;
        place-items: center;
        width: 2.3rem;
        height: 2.3rem;
        flex: none;
        border-radius: 50%;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 45%, transparent);
        background: #15120e;
        font-family: var(--titleFont);
        font-size: 1rem;
    }

    .questline .fini .node {
        background: radial-gradient(circle at 35% 30%, #fff1c4, var(--qx-gold) 60%, var(--qx-gold-lo));
        border-color: var(--qx-gold-hi);
        color: var(--qx-ink);
        font-weight: 700;
    }

    .questline .en-cours .node {
        border: 2px solid var(--accent);
        color: var(--accent);
        animation: qx-glow 2.2s ease-in-out infinite;
    }

    .questline .ferme .node {
        font-size: 0.8rem;
        opacity: 0.7;
    }

    .label {
        display: flex;
        flex-direction: column;
        line-height: 1.15;
    }

    .label small {
        font-size: 0.62rem;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: color-mix(in srgb, var(--qx-gold) 80%, transparent);
    }

    .label span {
        font-family: var(--titleFont);
        font-size: 1rem;
    }

    .questline .en-cours .label span,
    .questline .ouvert .label span {
        color: var(--foreground);
    }

    .label .when {
        color: var(--muted);
        letter-spacing: 0.04em;
        text-transform: none;
    }

    /* ─── Lecture ─── */

    .layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
        gap: 1.6rem;
        align-items: start;
    }

    .layout:not(:has(.events)) {
        grid-template-columns: minmax(0, 1fr);
    }

    .reading {
        display: flex;
        flex-direction: column;
        gap: 1.1rem;
        max-width: 48rem;
        width: 100%;
        justify-self: center;
    }

    .error,
    .error-inline {
        color: #ff9c9c;
    }

    .error {
        margin: 0;
        padding: 0.6rem 0.9rem;
        border-left: 3px solid var(--danger);
        background: rgba(202, 68, 68, 0.12);
    }

    .reread {
        border: 1px solid color-mix(in srgb, var(--qx-gold) 30%, transparent);
        border-radius: 8px;
        padding: 0.7rem 1.1rem;
        background: rgba(0, 0, 0, 0.3);
    }

    .reread summary {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        cursor: pointer;
        color: var(--qx-gold-hi);
        font-family: var(--titleFont);
        font-size: 1.05rem;
    }

    .past-chapter {
        margin: 1.3rem 0 0.4rem;
    }

    .past {
        padding: 0.9rem 0;
        border-bottom: 1px dashed color-mix(in srgb, var(--qx-gold) 25%, transparent);
        opacity: 0.82;
    }

    .choice {
        margin: 0.6rem 0 0;
        font-size: 0.85rem;
        color: var(--accent);
    }

    /* La page : un livre sombre, double filet doré, lettrine. */
    .page {
        position: relative;
        scroll-margin-top: 5rem;
        display: flex;
        flex-direction: column;
        gap: 1.3rem;
        padding: clamp(1.3rem, 4vw, 2.6rem) clamp(1.2rem, 4vw, 2.8rem);
        border-radius: 6px;
        background:
            radial-gradient(120% 80% at 50% 0%, rgba(210, 182, 116, 0.08), transparent 60%),
            linear-gradient(180deg, #1c1813, #13100c);
        isolation: isolate;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 50%, transparent);
        box-shadow:
            inset 0 0 0 6px #13100c,
            inset 0 0 0 7px color-mix(in srgb, var(--qx-gold) 30%, transparent),
            inset 0 0 60px rgba(0, 0, 0, 0.6),
            0 20px 46px rgba(0, 0, 0, 0.55);
        animation: qx-rise 0.45s ease both;
    }

    /* Grain de vieux papier, très léger : il ne doit pas gêner la lecture. */
    .page::before {
        content: "";
        position: absolute;
        inset: 0;
        z-index: -1;
        border-radius: inherit;
        background: url("/cartes/usure/poussiere.webp") center / 700px repeat;
        opacity: 0.07;
        pointer-events: none;
    }

    .page-kicker {
        text-align: center;
    }

    .text :global(.story) {
        font-size: 1.2em;
        line-height: 1.65;
    }

    /* Lettrine sur le premier paragraphe de l'étape. */
    .text :global(.blocks > .story:first-child > p:first-child::first-letter) {
        float: left;
        margin: 0.08em 0.12em 0 0;
        font-family: var(--titleFont);
        font-size: 3.6em;
        line-height: 0.8;
        color: var(--qx-gold);
        text-shadow: 0 0 18px rgba(210, 182, 116, 0.45);
    }

    .reward-hint {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        margin: 0;
        padding: 0.55rem 0.9rem;
        border-radius: 6px;
        border: 1px dashed color-mix(in srgb, var(--qx-gold) 50%, transparent);
        background: rgba(210, 182, 116, 0.06);
        font-size: 0.88rem;
        color: var(--qx-gold-hi);
    }

    .gate {
        display: flex;
        flex-direction: column;
        gap: 0.8rem;
    }

    .center {
        display: flex;
        justify-content: center;
    }

    .center-text {
        text-align: center;
    }

    .prompt {
        margin: 0;
        text-align: center;
        font-family: var(--titleFont);
        font-style: italic;
        font-size: 1.1rem;
        color: var(--qx-gold-hi);
    }

    /* Choix : des répliques de jeu de rôle. */
    .choices {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
    }

    .choice-btn {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 0.9rem;
        min-height: 56px;
        padding: 0.6rem 1rem 0.6rem 0.6rem;
        border-radius: 6px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 35%, transparent);
        background: linear-gradient(90deg, rgba(210, 182, 116, 0.08), rgba(0, 0, 0, 0.25));
        color: var(--foreground);
        text-align: left;
        cursor: pointer;
        animation: qx-rise 0.4s ease both;
        animation-delay: calc(0.15s + var(--i) * 0.08s);
        transition:
            transform 0.2s ease,
            border-color 0.2s ease,
            background 0.2s ease,
            box-shadow 0.2s ease;
    }

    .choice-btn:hover:not(:disabled),
    .choice-btn:focus-visible {
        transform: translateX(6px);
        border-color: var(--qx-gold);
        background: linear-gradient(90deg, rgba(210, 182, 116, 0.2), rgba(0, 0, 0, 0.25));
        box-shadow: 0 0 18px rgba(210, 182, 116, 0.25);
    }

    .choice-btn:disabled {
        opacity: 0.5;
        cursor: wait;
    }

    .rune {
        display: grid;
        place-items: center;
        width: 2.4rem;
        height: 2.4rem;
        border-radius: 50%;
        border: 1px solid var(--qx-gold);
        box-shadow: inset 0 0 0 3px #15120e, inset 0 0 0 4px color-mix(in srgb, var(--qx-gold) 40%, transparent);
        background: #15120e;
        color: var(--qx-gold-hi);
        font-family: var(--titleFont);
        font-size: 1.05rem;
        font-weight: 600;
    }

    .opt {
        font-family: var(--titleFont);
        font-size: 1.15rem;
    }

    .arrow {
        color: var(--qx-gold);
        opacity: 0;
        transition: opacity 0.2s ease;
    }

    .choice-btn:hover .arrow,
    .choice-btn:focus-visible .arrow {
        opacity: 1;
    }

    .hint {
        margin: 0;
        text-align: center;
        font-style: italic;
        color: color-mix(in srgb, var(--foreground) 70%, transparent);
        font-family: var(--titleFont);
        font-size: 1.05rem;
    }

    .riddle {
        display: flex;
        gap: 0.6rem;
        max-width: 32rem;
        width: 100%;
        margin: 0 auto;
    }

    .riddle.shake {
        animation: qx-shake 0.45s ease;
    }

    .riddle input {
        height: 48px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 55%, transparent);
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.5);
        box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.6);
        color: var(--qx-gold-hi);
        font-family: var(--titleFont);
        font-size: 1.15rem;
        text-align: center;
    }

    .riddle input::placeholder {
        color: rgba(243, 223, 168, 0.35);
        font-style: italic;
    }

    .riddle input:focus {
        outline: none;
        border-color: var(--qx-gold-hi);
        box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.6), 0 0 14px rgba(210, 182, 116, 0.35);
    }

    .wrong {
        margin: 0;
        text-align: center;
        color: #ff9c9c;
        font-family: var(--titleFont);
        font-style: italic;
    }

    .asks {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
    }

    .asks li {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 0.7rem;
        padding: 0.55rem 0.8rem;
        border-radius: 6px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        background: rgba(0, 0, 0, 0.3);
    }

    .asks li.ok {
        border-color: color-mix(in srgb, var(--players) 50%, transparent);
        background: var(--players-soft);
    }

    .ask-icon {
        display: grid;
        place-items: center;
        width: 2rem;
        height: 2rem;
        border-radius: 50%;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 40%, transparent);
    }

    .ask-text {
        font-size: 0.95rem;
    }

    .have {
        font-size: 0.75rem;
        color: var(--muted);
        white-space: nowrap;
    }

    .asks li.ok .have {
        color: var(--players);
        font-weight: 600;
    }

    .ahead {
        align-items: center;
        text-align: center;
        gap: 0.9rem;
    }

    .lead {
        margin: 0;
        font-family: var(--titleFont);
        font-size: 1.7rem;
    }

    .lead .count {
        color: var(--qx-gold-hi);
        font-variant-numeric: tabular-nums;
    }

    .small-lead {
        font-size: 1.15rem;
        color: var(--players);
    }

    /* ─── Événements ─── */

    .events {
        position: sticky;
        top: 5rem;
        display: flex;
        flex-direction: column;
        gap: 0.8rem;
    }

    .event {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        padding: 1.1rem;
    }

    .event:not(.filled) {
        border-color: color-mix(in srgb, var(--players) 60%, transparent);
    }

    .event header {
        display: flex;
        align-items: center;
        gap: 0.7rem;
    }

    .banner {
        display: grid;
        place-items: center;
        width: 2.6rem;
        height: 2.6rem;
        flex: none;
        border-radius: 50%;
        border: 1px solid var(--players);
        background: radial-gradient(circle, rgba(207, 223, 196, 0.2), transparent 70%);
        color: var(--players);
        font-size: 1.1rem;
    }

    .event h3 {
        margin: 0 0 0.2rem;
        font-size: 1.2rem;
    }

    .qx-ribbon.won {
        border-color: var(--players);
        color: var(--players);
    }

    .event-text :global(.story) {
        font-size: 0.95rem;
    }

    .raid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-areas: "label num" "bar bar";
        gap: 0.3rem 0.5rem;
        font-size: 0.8rem;
    }

    .raid-label {
        grid-area: label;
        display: flex;
        align-items: center;
        gap: 0.35rem;
    }

    .raid-num {
        grid-area: num;
        font-variant-numeric: tabular-nums;
        color: var(--players);
        font-weight: 600;
    }

    .raid-bar {
        grid-area: bar;
        position: relative;
        height: 10px;
        border-radius: 99px;
        background: rgba(0, 0, 0, 0.55);
        box-shadow: inset 0 0 0 1px rgba(207, 223, 196, 0.3);
        overflow: hidden;
    }

    /* Barre segmentée, qui luit. */
    .raid-bar span {
        display: block;
        height: 100%;
        background:
            repeating-linear-gradient(90deg, transparent 0 10px, rgba(0, 0, 0, 0.25) 10px 12px),
            linear-gradient(90deg, #7fa36d, var(--players));
        box-shadow: 0 0 10px var(--players);
        transition: width 0.8s ease;
    }

    .reward-line {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        color: var(--qx-gold-hi);
    }

    .party {
        display: flex;
        flex-wrap: wrap;
    }

    .avatar {
        display: grid;
        place-items: center;
        width: 2rem;
        height: 2rem;
        margin-right: -0.4rem;
        border-radius: 50%;
        border: 2px solid var(--qx-night);
        background: linear-gradient(135deg, #3a3226, #1f1a14);
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--qx-gold) 45%, transparent);
        color: var(--qx-gold-hi);
        font-size: 0.68rem;
        font-weight: 700;
    }

    .avatar.more {
        color: var(--muted);
    }

    .mine {
        color: var(--players);
    }

    .contribute {
        align-self: stretch;
    }

    /* ─── Écrans ─── */

    .screen-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
        flex-wrap: wrap;
    }

    .reveal {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1rem;
        text-align: center;
    }

    .big-chest {
        position: relative;
        width: 7.5rem;
        aspect-ratio: 1;
        animation: qx-rise 0.5s ease both;
    }

    .halo {
        position: absolute;
        inset: -40%;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(243, 223, 168, 0.5) 0%, rgba(229, 184, 204, 0.16) 40%, transparent 70%);
        z-index: -1;
    }

    .lead-small {
        margin: 0;
        font-family: var(--titleFont);
        font-size: 1.1rem;
    }

    .gains {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.5rem;
    }

    .gain {
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        padding: 0.4rem 0.9rem;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 55%, transparent);
        background: rgba(0, 0, 0, 0.45);
        font-family: var(--titleFont);
        font-size: 1.05rem;
        animation: qx-rise 0.4s ease both;
        animation-delay: calc(0.4s + var(--i) * 0.15s);
    }

    .got {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.8rem;
    }

    .gotcard {
        width: min(8rem, 38vw);
        animation: qx-rise 0.5s ease both;
        animation-delay: calc(0.4s + var(--i) * 0.15s);
    }

    @media (max-width: 1000px) {
        .layout {
            grid-template-columns: minmax(0, 1fr);
        }

        .events {
            position: static;
        }
    }

    @media (max-width: 600px) {
        .riddle {
            flex-direction: column;
        }

        .center .qx-btn,
        .ahead .qx-btn,
        .riddle .qx-btn {
            width: 100%;
        }

        .ahead form {
            align-self: stretch;
        }

        .questline li {
            padding-right: 2.2rem;
        }

        .screen-foot .qx-btn {
            width: 100%;
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .page,
        .choice-btn,
        .riddle.shake,
        .gain,
        .gotcard,
        .big-chest,
        .questline .en-cours .node {
            animation: none;
        }
    }
</style>
