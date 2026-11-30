<script lang="ts">
    // Expéditions : un panorama de la carte du monde, les équipes en route (leur trajet avance en
    // direct), les ordres de mission sur parchemin, l'écran de préparation de l'équipe et l'ouverture
    // du coffre au retour.
    import "$lib/components/quests/quest-ui.css";
    import { onMount } from "svelte";
    import { enhance } from "$app/forms";
    import { invalidateAll } from "$app/navigation";
    import CollectibleCard from "$lib/components/cards/CollectibleCard.svelte";
    import Countdown from "$lib/components/cards/Countdown.svelte";
    import Icon from "$lib/components/ui/Icon.svelte";
    import GameScreen from "$lib/components/quests/GameScreen.svelte";
    import Story from "$lib/components/quests/Story.svelte";
    import { AUTO_COMPOSE, matchesCriteria, type CopyFacts } from "$lib/cards/criteria";
    import { fragmentsLabel, type ShopReward } from "$lib/cards/shop";
    import { formatSerial, formatWear, type OwnedCard } from "$lib/cards/types";
    import { emblemFor, objectiveLook } from "$lib/expeditions/look";
    import { formatMinutes, maxPoints, scoreTeam, suggestTeam, type Mission } from "$lib/expeditions/rules";
    import { parseDragons } from "$lib/game/labels";
    import type { SubmitFunction } from "@sveltejs/kit";

    let { data } = $props();

    const away = $derived(new Set(data.away));
    let copies = $derived<CopyFacts[]>(
        data.mine.copies.flatMap((c) => {
            const t = data.mine.templates[c.templateId];
            if (!t || away.has(c.id)) return [];
            return [{ id: c.id, templateId: c.templateId, setId: t.set?.id ?? null, rarity: t.rarity, wear: c.wear, pinned: c.pinned, serial: c.serial, type: t.type, lineages: parseDragons(t.face.dragons) }];
        }),
    );
    let views = $derived(new Map(data.mine.copies.map((c) => [c.id, c])));
    let full = $derived(data.active.length >= data.simultaneous);
    let nextRelief = $derived(data.offers.map((o) => o.expiresAt).sort()[0] ?? null);

    // Le trajet des équipes avance chaque seconde.
    let now = $state(Date.now());
    onMount(() => {
        const timer = setInterval(() => (now = Date.now()), 1000);
        return () => clearInterval(timer);
    });
    const progress = (startedAt: string, endsAt: string) => {
        const a = new Date(startedAt).getTime();
        const b = new Date(endsAt).getTime();
        return b <= a ? 1 : Math.min(1, Math.max(0, (now - a) / (b - a)));
    };

    // ─── Préparer une équipe ───
    let offerId = $state<number | null>(null);
    let offer = $derived(data.offers.find((o) => o.id === offerId) ?? null);
    let team = $state<number[]>([]);
    let teamFacts = $derived(team.map((id) => copies.find((c) => c.id === id)).filter((c): c is CopyFacts => !!c));
    let score = $derived(offer ? scoreTeam(offer.mission, teamFacts) : null);
    let filter = $state<"utiles" | "toutes">("utiles");

    function prepare(id: number) {
        offerId = id;
        const o = data.offers.find((x) => x.id === id);
        team = AUTO_COMPOSE && o ? suggestTeam(o.mission, copies) : [];
        filter = "utiles";
        error = "";
    }

    /** Ce qu'une carte apporte à la mission : les prérequis qu'elle remplit, l'élément. */
    function helps(m: Mission, c: CopyFacts) {
        const icons = m.objectives.filter((o) => matchesCriteria(o.criteria, c)).map((o) => objectiveLook(o));
        if (m.bonus && c.lineages?.includes(m.bonus.lineage)) icons.push({ icon: `/dragons/normal/${m.bonus.lineage}.svg`, ink: "var(--accent)", text: `Élément ${m.bonus.lineage}` });
        return icons;
    }

    let candidates = $derived.by(() => {
        if (!offer) return [];
        const m = offer.mission;
        const list = filter === "utiles" ? copies.filter((c) => helps(m, c).length || team.includes(c.id)) : copies;
        return [...list].sort((a, b) => helps(m, b).length - helps(m, a).length || b.wear - a.wear);
    });

    function toggle(id: number) {
        if (!offer) return;
        if (team.includes(id)) team = team.filter((x) => x !== id);
        else if (team.length < offer.mission.slots) team = [...team, id];
    }

    // Jauge circulaire du score.
    const R = 52;
    const C = 2 * Math.PI * R;

    // ─── Gestes ───
    let sending = $state(false);
    let error = $state("");
    type Claim = { name: string; lots: string[]; reward: ShopReward | null; cards: OwnedCard[] };
    let claim = $state<Claim | null>(null);
    let claimOpen = $state(false);

    const submit: SubmitFunction = ({ action }) => {
        sending = true;
        error = "";
        return async ({ result, update }) => {
            sending = false;
            if (result.type === "failure") {
                error = String(result.data?.error ?? "Action impossible.");
                await update({ reset: false });
                return;
            }
            if (action.search.includes("claim") && result.type === "success") {
                claim = (result.data?.result ?? null) as Claim | null;
                claimOpen = !!claim;
            }
            offerId = null;
            await update();
        };
    };

    const percent = (r: number) => `${Math.round(r * 100)} %`;
</script>

{#snippet hourglass()}
    <svg class="hg" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h12M6 22h12M7 2c0 5 10 7 10 10S7 17 7 22M17 2c0 5-10 7-10 10s10 5 10 10" /></svg>
{/snippet}

<svelte:head>
    <title>Expéditions : Quêtes · Last Fragment</title>
</svelte:head>

<main class="exp">
    <!-- Panorama : la carte du monde, des routes qui avancent. -->
    <header class="panorama">
        <span class="map" aria-hidden="true"></span>
        <svg class="routes" viewBox="0 0 1200 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <path d="M 120 290 C 260 200, 360 300, 520 210 S 800 90, 980 150" />
            <path d="M 300 80 C 420 140, 560 60, 700 120 S 940 260, 1110 230" class="faint" />
            <circle cx="980" cy="150" r="10" class="spot" />
            <circle cx="700" cy="120" r="6" class="spot faint" />
        </svg>
        <div class="pano-text">
            <a class="back" href="/cartes/quetes">← Salle des quêtes</a>
            <p class="qx-kicker">Expéditions</p>
            <h1 class="qx-title">Ordres de mission</h1>
            <p class="lede">Envoie une équipe de cartes. Plus elle remplit les prérequis, plus elle rentre vite et plus le butin est riche. Tes cartes voyagent avec elle jusqu’à son retour.</p>
            <div class="hud">
                <span class="chip"><b>{data.active.length}/{data.simultaneous}</b> équipe{data.simultaneous > 1 ? "s" : ""} en route</span>
                {#if nextRelief}<span class="chip">Nouvelles missions dans <Countdown until={nextRelief} ondone={invalidateAll} /></span>{/if}
            </div>
        </div>
    </header>
    {#if error && !offer}<p class="message-error" role="alert">{error}</p>{/if}

    <!-- Équipes en route -->
    {#if data.active.length}
        <section aria-labelledby="route-titre">
            <h2 id="route-titre" class="qx-title section-title">En route</h2>
            <div class="trips">
                {#each data.active as e (e.id)}
                    {@const p = e.back ? 1 : progress(e.startedAt, e.endsAt)}
                    <article class="trip qx-frame" class:back={e.back}>
                        <header>
                            <span class="emblem"><Icon src={e.mission.image ?? emblemFor(e.mission.name)} color="var(--qx-gold)" size="2.2rem" /></span>
                            <div>
                                <h3>{e.mission.name}</h3>
                                <span class="muted small">Équipe à {percent(e.score)}</span>
                            </div>
                        </header>

                        <div class="track" style="--p: {p}" aria-label="Avancée du trajet : {percent(p)}">
                            <span class="line"></span>
                            <span class="done"></span>
                            <span class="pin start" aria-hidden="true"><Icon src="/objets/categories/Sac.svg" color="var(--qx-gold)" size="1.1rem" /></span>
                            <span class="walker" aria-hidden="true"></span>
                            <span class="pin end" aria-hidden="true"><Icon src={emblemFor(e.mission.name)} color="var(--accent)" size="1.3rem" /></span>
                        </div>

                        <div class="team">
                            {#each e.cards as c, i (c.copy.id)}<div class="mini" style="--r: {(i - (e.cards.length - 1) / 2) * 5}deg"><CollectibleCard card={c.template} copy={c.copy} lite label={c.template.name} /></div>{/each}
                        </div>

                        {#if e.back}
                            <div class="arrival">
                                <span class="chest-sm"><Icon src="/objets/categories/Coffre.svg" color="var(--accent)" size="100%" /></span>
                                <form method="POST" action="?/claim" use:enhance={submit}>
                                    <input type="hidden" name="id" value={e.id} />
                                    <button class="qx-btn qx-btn--accent qx-btn--lg" disabled={sending}>Ouvrir le butin</button>
                                </form>
                            </div>
                        {:else}
                            <p class="eta">{@render hourglass()} Retour dans <strong><Countdown until={e.endsAt} ondone={invalidateAll} /></strong></p>
                        {/if}
                    </article>
                {/each}
            </div>
        </section>
    {/if}

    <!-- Ordres de mission -->
    {#if !data.enabled}
        <div class="closed qx-frame">
            <Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold)" size="3.5rem" />
            <p>Les expéditions ne sont pas encore ouvertes. Reviens bientôt !</p>
        </div>
    {:else}
        <section aria-labelledby="missions-titre">
            <h2 id="missions-titre" class="qx-title section-title">Missions disponibles</h2>
            {#if full}<p class="busy">{data.simultaneous === 1 ? "Ton équipe est déjà en route" : `Tes ${data.simultaneous} équipes sont déjà en route`} : attends son retour pour repartir.</p>{/if}
            <div class="orders">
                {#each data.offers as o, oi (o.id)}
                    {@const m = o.mission}
                    <article class="order qx-parchment" style="--i: {oi}; --tilt: {[-0.6, 0.5, -0.3][oi % 3]}deg">
                        {#if m.bonus}
                            <div class="seal qx-seal" title="Élément {m.bonus.lineage}">
                                <Icon src="/dragons/normal/{m.bonus.lineage}.svg" color="#f6e2c0" size="2rem" label="Élément {m.bonus.lineage}" />
                            </div>
                        {/if}
                        {#if m.image}<img class="order-art" src={m.image} alt="" loading="lazy" />{/if}
                        <header>
                            <span class="ink-emblem"><Icon src={emblemFor(m.name)} color="var(--qx-ink)" size="2.4rem" /></span>
                            <div>
                                <p class="order-kicker">Ordre de mission</p>
                                <h3>{m.name}</h3>
                            </div>
                        </header>
                        {#if m.text}<div class="order-text"><Story text={m.text} /></div>{/if}

                        <p class="req-title">Prérequis</p>
                        <ul class="reqs">
                            {#each m.objectives as ob, i (i)}
                                {@const look = objectiveLook(ob)}
                                <li><span class="req-icon"><Icon src={look.icon} color="var(--qx-ink)" size="1.1rem" /></span><span>{look.text}</span><span class="qx-coin">+{ob.points}</span></li>
                            {/each}
                            {#if m.bonus}
                                <li class="bonus"><span class="req-icon"><Icon src="/dragons/normal/{m.bonus.lineage}.svg" color="var(--qx-wax)" size="1.1rem" /></span><span>Élément {m.bonus.lineage} : chaque carte de la lignée</span><span class="qx-coin">+{m.bonus.points}</span></li>
                            {/if}
                        </ul>

                        <div class="order-foot">
                            <span title="Durée selon ton équipe">{@render hourglass()} {formatMinutes(m.minMinutes)} – {formatMinutes(m.maxMinutes)}</span>
                            <span title="Lots au retour"><Icon src="/objets/categories/Coffre.svg" color="var(--qx-ink)" size="1rem" /> {m.drawsMin === m.drawsMax ? m.drawsMin : `${m.drawsMin} à ${m.drawsMax}`} lot{m.drawsMax > 1 ? "s" : ""}</span>
                            <span>{maxPoints(m)} pts max</span>
                        </div>
                        <button type="button" class="qx-btn" disabled={full || sending} onclick={() => prepare(o.id)}>Former l’équipe</button>
                        <p class="expires">Ordre valable encore <Countdown until={o.expiresAt} ondone={invalidateAll} /></p>
                    </article>
                {:else}
                    <p class="muted">Aucune mission pour l’instant.</p>
                {/each}
            </div>
        </section>
    {/if}

    <div class="lower">
        {#if data.lots.length}
            <section class="loot-table qx-frame" aria-labelledby="lots-titre">
                <h2 id="lots-titre" class="qx-title">Butins possibles</h2>
                <ul>
                    {#each data.lots as l, i (i)}
                        <li>
                            <Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold)" size="1.3rem" />
                            <span class="lot-name">{l.name}</span>
                            <span class="chance"><span style="width: {Math.round(l.chance * 100)}%"></span></span>
                            <span class="muted small">{Math.round(l.chance * 100)} %</span>
                        </li>
                    {/each}
                </ul>
            </section>
        {/if}

        {#if data.past.length}
            <section class="logbook qx-frame" aria-labelledby="carnet-titre">
                <h2 id="carnet-titre" class="qx-title">Carnet de route</h2>
                <ol>
                    {#each data.past as p (p.id)}
                        <li>
                            <span class="date">{new Date(p.claimedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
                            <span><strong>{p.name}</strong> · {percent(p.score)}{#if p.lots.length}<br /><span class="muted small">{p.lots.join(" · ")}</span>{/if}</span>
                        </li>
                    {/each}
                </ol>
            </section>
        {/if}
    </div>
</main>

<!-- Préparation de l'équipe -->
<GameScreen bind:open={() => offerId !== null, (v) => { if (!v) offerId = null; }} title={offer?.mission.name ?? "Expédition"} kicker="Préparation de l’équipe">
    {#if offer && score}
        {@const m = offer.mission}
        <div class="prep">
            <div class="slots" aria-label="Équipe ({team.length} sur {m.slots})">
                {#each Array.from({ length: m.slots }) as _, i (i)}
                    {@const id = team[i]}
                    {@const copy = id !== undefined ? views.get(id) : undefined}
                    {@const t = copy ? data.mine.templates[copy.templateId] : undefined}
                    {#if id !== undefined && copy && t}
                        <button type="button" class="slot filled" onclick={() => toggle(id)} title="Retirer {t.name}">
                            <CollectibleCard card={t} {copy} lite label={t.name} />
                            <span class="remove" aria-hidden="true">✕</span>
                        </button>
                    {:else}
                        <span class="slot empty" aria-hidden="true"><span>+</span></span>
                    {/if}
                {/each}
            </div>

            <aside class="dash">
                <div class="gauge" style="--ratio: {score.ratio}">
                    <svg viewBox="0 0 120 120" aria-hidden="true">
                        <circle class="ring" cx="60" cy="60" r={R} />
                        <circle class="fill" cx="60" cy="60" r={R} stroke-dasharray={C} stroke-dashoffset={C * (1 - score.ratio)} />
                    </svg>
                    <span class="pct">{percent(score.ratio)}</span>
                    <span class="pts">{score.points} / {score.max} pts</span>
                </div>
                <ul class="stats">
                    <li>{@render hourglass()} <span>Durée</span><strong>{formatMinutes(score.minutes)}</strong></li>
                    <li>
                        <Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold)" size="1.1rem" /><span>Butin</span>
                        <strong class="chests">{#each Array.from({ length: Math.max(score.draws, 0) }) as _, i (i)}<Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold-hi)" size="1.1rem" />{/each}{#if !score.draws}aucun{/if}</strong>
                    </li>
                </ul>
                <ul class="checks">
                    {#each m.objectives as ob, i (i)}
                        {@const look = objectiveLook(ob)}
                        <li class:met={score.objectives[i].met}>
                            <span class="tick" aria-hidden="true">{score.objectives[i].met ? "✓" : ""}</span>
                            <span class="what">{look.text} <small>({Math.min(score.objectives[i].have, ob.count)}/{ob.count})</small></span>
                            <span class="qx-coin">+{ob.points}</span>
                        </li>
                    {/each}
                    {#if m.bonus}
                        <li class:met={score.bonusCards > 0}>
                            <span class="tick" aria-hidden="true">{score.bonusCards ? "✦" : ""}</span>
                            <span class="what">Élément {m.bonus.lineage} <small>({score.bonusCards} carte{score.bonusCards > 1 ? "s" : ""})</small></span>
                            <span class="qx-coin">+{m.bonus.points * score.bonusCards}</span>
                        </li>
                    {/if}
                </ul>
                {#if AUTO_COMPOSE}
                    <button type="button" class="qx-btn qx-btn--ghost qx-btn--sm" onclick={() => (team = suggestTeam(m, copies))}>✦ Composer pour moi</button>
                {/if}
            </aside>

            <div class="pool">
                <div class="pool-head">
                    <h3>Ta collection</h3>
                    <div class="toggle" role="group" aria-label="Cartes affichées">
                        <button type="button" class:on={filter === "utiles"} aria-pressed={filter === "utiles"} onclick={() => (filter = "utiles")}>Utiles</button>
                        <button type="button" class:on={filter === "toutes"} aria-pressed={filter === "toutes"} onclick={() => (filter = "toutes")}>Toutes</button>
                    </div>
                </div>
                <div class="grid">
                    {#each candidates as c (c.id)}
                        {@const copy = views.get(c.id)}
                        {@const t = data.mine.templates[c.templateId]}
                        {@const on = team.includes(c.id)}
                        {@const gives = helps(m, c)}
                        {#if copy && t}
                            <button type="button" class="pick" class:on aria-pressed={on} disabled={!on && team.length >= m.slots} onclick={() => toggle(c.id)}>
                                <CollectibleCard card={t} {copy} lite label={t.name} />
                                {#if gives.length}
                                    <span class="gives" title={gives.map((g) => g.text).join(" · ")}>
                                        {#each gives as g, gi (gi)}<Icon src={g.icon} color={g.ink} size="0.85rem" />{/each}
                                    </span>
                                {/if}
                                <small>{formatSerial(copy.serial, t.maxPrints)} · {formatWear(copy.wear).slice(0, 6)}</small>
                                {#if on}<span class="check" aria-hidden="true">✓</span>{/if}
                            </button>
                        {/if}
                    {:else}
                        <p class="muted small">Aucune de tes cartes disponibles ne sert cette mission : affiche « Toutes » pour composer quand même.</p>
                    {/each}
                </div>
            </div>
        </div>
    {/if}
    {#snippet footer()}
        {#if offer && score}
            <form method="POST" action="?/start" use:enhance={submit} class="launch">
                <input type="hidden" name="offerId" value={offer.id} />
                <input type="hidden" name="cards" value={JSON.stringify(team)} />
                <p class="muted small">{#if error}<span class="message-error" role="alert">{error}</span>{:else}Ces cartes voyageront {formatMinutes(score.minutes)}, puis te seront rendues.{/if}</p>
                <button class="qx-btn qx-btn--lg" disabled={team.length !== offer.mission.slots || sending}>
                    {team.length === offer.mission.slots ? `Lancer l’expédition · ${formatMinutes(score.minutes)}` : `Encore ${offer.mission.slots - team.length} carte${offer.mission.slots - team.length > 1 ? "s" : ""}`}
                </button>
            </form>
        {/if}
    {/snippet}
</GameScreen>

<!-- Ouverture du coffre -->
<GameScreen bind:open={claimOpen} title="Butin rapporté" kicker={claim?.name ?? "Retour d’expédition"} size="small">
    {#if claim}
        <div class="reveal">
            <div class="big-chest" aria-hidden="true">
                <span class="halo"></span>
                {#each Array.from({ length: 10 }) as _, i (i)}<span class="spark" style="--a: {i * 36}deg; --d: {0.6 + (i % 4) * 0.12}s"></span>{/each}
                <Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold-hi)" size="100%" />
            </div>
            {#if claim.lots.length}
                <ul class="lots">
                    {#each claim.lots as l, i (i)}<li style="--i: {i}"><Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold)" size="1rem" /> {l}</li>{/each}
                </ul>
                {#if claim.reward}
                    <div class="gains">
                        {#if claim.reward.points}<span class="gain" style="--i: 3"><Icon src="/layout/Logo.svg" color="var(--qx-gold)" size="1.4rem" /> {fragmentsLabel(claim.reward.points)}</span>{/if}
                        {#if claim.reward.boosters}<span class="gain" style="--i: 4"><Icon src="/objets/categories/Sac.svg" color="var(--accent)" size="1.4rem" /> {claim.reward.boosters} booster{claim.reward.boosters > 1 ? "s" : ""}</span>{/if}
                        {#each claim.reward.held as h (h.setId)}<span class="gain" style="--i: 5"><Icon src="/objets/categories/Sac.svg" color="var(--primary)" size="1.4rem" /> {h.count} booster{h.count > 1 ? "s" : ""} de série</span>{/each}
                    </div>
                {/if}
                {#if claim.cards.length}
                    <div class="got">{#each claim.cards as c, i (c.copy.id)}<div class="gotcard" style="--i: {6 + i}"><CollectibleCard card={c.template} copy={c.copy} tilt="hover" glow={c.template.rarity >= 3} label={c.template.name} /></div>{/each}</div>
                {/if}
            {:else}
                <p class="empty-loot">L’équipe rentre les mains vides, mais saine et sauve.</p>
            {/if}
            <p class="muted small">Tes cartes sont de retour dans ta collection.</p>
            <button type="button" class="qx-btn" onclick={() => (claimOpen = false)}>Continuer</button>
        </div>
    {/if}
</GameScreen>

<style>
    .exp {
        width: min(1240px, 94%);
        margin: 0 auto;
        padding: 1.5rem 0 5rem;
        display: flex;
        flex-direction: column;
        gap: 2.2rem;
    }

    .small {
        font-size: 0.78rem;
    }

    .section-title {
        font-size: 1.9rem;
        margin-bottom: 1rem;
    }

    .hg {
        width: 1em;
        height: 1em;
        vertical-align: -0.12em;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
    }

    /* ─── Panorama ─── */

    .panorama {
        position: relative;
        min-height: 320px;
        display: flex;
        align-items: flex-end;
        padding: clamp(1.2rem, 4vw, 2.4rem);
        border-radius: 12px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 45%, transparent);
        background:
            radial-gradient(60% 100% at 80% 30%, rgba(210, 182, 116, 0.18), transparent 60%),
            linear-gradient(180deg, #120f0b 0%, #1a1611 60%, #0f0c09 100%);
        box-shadow: inset 0 0 0 5px #0f0d0a, inset 0 0 0 6px color-mix(in srgb, var(--qx-gold) 25%, transparent);
        overflow: hidden;
        isolation: isolate;
    }

    .map {
        position: absolute;
        inset: -6% -4%;
        z-index: -2;
        background: linear-gradient(90deg, var(--qx-gold-lo), var(--qx-gold) 40%, var(--qx-gold-hi));
        mask: url("/flux/carte.webp") center / cover no-repeat;
        -webkit-mask: url("/flux/carte.webp") center / cover no-repeat;
        opacity: 0.5;
    }

    .panorama::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: -1;
        background: linear-gradient(0deg, rgba(12, 10, 7, 0.96) 0%, rgba(12, 10, 7, 0.55) 45%, rgba(12, 10, 7, 0.1) 100%);
    }

    .routes {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        z-index: -1;
    }

    .routes path {
        fill: none;
        stroke: var(--qx-gold-hi);
        stroke-width: 2.5;
        stroke-dasharray: 10 10;
        animation: qx-march 1.8s linear infinite;
        opacity: 0.8;
    }

    .routes .faint {
        opacity: 0.35;
        animation-duration: 3s;
    }

    .spot {
        fill: none;
        stroke: var(--accent);
        stroke-width: 3;
        animation: qx-pulse-dot 2.4s ease-in-out infinite;
        transform-origin: center;
        transform-box: fill-box;
    }

    @keyframes qx-pulse-dot {
        0%,
        100% {
            transform: scale(1);
            opacity: 1;
        }
        50% {
            transform: scale(1.5);
            opacity: 0.4;
        }
    }

    .pano-text {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        max-width: 42rem;
    }

    .back {
        color: var(--qx-gold-hi);
        font-size: 0.85rem;
        text-decoration: none;
        margin-bottom: 0.4rem;
    }

    .back:hover {
        text-decoration: underline;
    }

    .panorama h1 {
        font-size: clamp(2.4rem, 6vw, 3.6rem);
    }

    .lede {
        margin: 0;
        font-family: var(--titleFont);
        font-size: 1.05rem;
        color: color-mix(in srgb, var(--foreground) 85%, transparent);
    }

    .hud {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        margin-top: 0.4rem;
    }

    .chip {
        padding: 0.35rem 0.85rem;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 50%, transparent);
        background: rgba(0, 0, 0, 0.55);
        font-size: 0.82rem;
    }

    .chip b {
        color: var(--qx-gold-hi);
    }

    /* ─── En route ─── */

    .trips {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
        gap: 1.2rem;
    }

    .trip {
        display: flex;
        flex-direction: column;
        gap: 1rem;
        padding: 1.2rem;
    }

    .trip.back {
        border-color: var(--accent);
        box-shadow:
            inset 0 0 0 4px var(--qx-night),
            inset 0 0 0 5px color-mix(in srgb, var(--accent) 40%, transparent),
            0 0 30px rgba(229, 184, 204, 0.25);
    }

    .trip header {
        display: flex;
        align-items: center;
        gap: 0.8rem;
    }

    .emblem {
        display: grid;
        place-items: center;
        width: 3.2rem;
        height: 3.2rem;
        border-radius: 50%;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 55%, transparent);
        background: radial-gradient(circle, rgba(210, 182, 116, 0.14), transparent 70%);
        flex: none;
    }

    .trip h3 {
        margin: 0;
        font-size: 1.35rem;
    }

    .track {
        position: relative;
        height: 2.4rem;
        margin: 0 1rem;
    }

    .track .line,
    .track .done {
        position: absolute;
        top: 50%;
        left: 0;
        height: 3px;
        transform: translateY(-50%);
        border-radius: 3px;
    }

    .track .line {
        right: 0;
        background: repeating-linear-gradient(90deg, color-mix(in srgb, var(--qx-gold) 50%, transparent) 0 8px, transparent 8px 14px);
    }

    .track .done {
        width: calc(var(--p) * 100%);
        background: linear-gradient(90deg, var(--qx-gold-lo), var(--qx-gold-hi));
        box-shadow: 0 0 10px rgba(243, 223, 168, 0.6);
        transition: width 1s linear;
    }

    .pin {
        position: absolute;
        top: 50%;
        transform: translate(-50%, -50%);
        display: grid;
        place-items: center;
        width: 2rem;
        height: 2rem;
        border-radius: 50%;
        background: var(--qx-night);
        border: 1px solid var(--qx-gold);
        font-size: 0.95rem;
    }

    .pin.start {
        left: 0;
    }

    .pin.end {
        left: 100%;
        border-color: var(--accent);
    }

    .walker {
        position: absolute;
        top: 50%;
        left: calc(var(--p) * 100%);
        width: 14px;
        height: 14px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: #fff6dc;
        box-shadow: 0 0 0 3px rgba(243, 223, 168, 0.35), 0 0 14px var(--qx-gold-hi);
        transition: left 1s linear;
    }

    .team {
        display: flex;
        justify-content: center;
        padding: 0.4rem 0;
    }

    .mini {
        width: 18%;
        max-width: 5.2rem;
        margin: 0 -0.4rem;
        transform: rotate(var(--r));
        transition: transform 0.25s ease;
    }

    .mini:hover {
        transform: rotate(0) translateY(-8px) scale(1.06);
        z-index: 1;
    }

    .eta {
        margin: 0;
        text-align: center;
        font-size: 1rem;
        color: var(--muted);
    }

    .eta strong {
        color: var(--qx-gold-hi);
        font-family: var(--titleFont);
        font-size: 1.25rem;
        font-variant-numeric: tabular-nums;
    }

    .arrival {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 1rem;
        flex-wrap: wrap;
    }

    .chest-sm {
        width: 3.6rem;
        aspect-ratio: 1;
        filter: drop-shadow(0 0 14px rgba(229, 184, 204, 0.8));
        animation: qx-float 1.8s ease-in-out infinite;
    }

    /* ─── Ordres de mission ─── */

    .busy {
        margin: -0.4rem 0 1rem;
        color: var(--accent);
        font-size: 0.9rem;
    }

    .orders {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
        gap: 1.6rem 1.3rem;
        align-items: start;
    }

    .order {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        padding: 1.4rem 1.3rem 1.2rem;
        transform: rotate(var(--tilt));
        animation: qx-rise 0.5s ease both;
        animation-delay: calc(var(--i) * 90ms);
        transition: transform 0.25s ease, box-shadow 0.25s ease;
    }

    .order:hover {
        transform: rotate(0) translateY(-4px);
        box-shadow:
            inset 0 0 40px rgba(120, 90, 40, 0.35),
            0 0 30px rgba(210, 182, 116, 0.25),
            0 18px 36px rgba(0, 0, 0, 0.6);
    }

    .seal {
        position: absolute;
        top: -0.9rem;
        right: -0.6rem;
        z-index: 1;
    }

    .order-art {
        width: calc(100% + 2.6rem);
        margin: -1.4rem -1.3rem 0;
        aspect-ratio: 16 / 7;
        object-fit: cover;
        border-radius: 4px 4px 0 0;
        filter: sepia(0.35);
    }

    .order header {
        display: flex;
        align-items: center;
        gap: 0.8rem;
        padding-right: 2.4rem;
    }

    .ink-emblem {
        display: grid;
        place-items: center;
        width: 3.2rem;
        height: 3.2rem;
        flex: none;
        border-radius: 50%;
        border: 2px solid rgba(42, 32, 23, 0.55);
        box-shadow: inset 0 0 0 3px rgba(232, 220, 192, 0.6), inset 0 0 0 4px rgba(42, 32, 23, 0.3);
    }

    .order-kicker {
        margin: 0;
        font-size: 0.62rem;
        font-weight: 700;
        letter-spacing: 0.2em;
        text-transform: uppercase;
        color: var(--qx-wax);
    }

    .order h3 {
        margin: 0;
        font-size: 1.45rem;
        line-height: 1.1;
        color: var(--qx-ink);
    }

    .order-text :global(.story) {
        font-size: 1rem;
        color: var(--qx-ink-soft);
        font-style: italic;
    }

    .order-text :global(.story strong) {
        color: var(--qx-ink);
    }

    .order-text :global(.story h3) {
        color: var(--qx-wax);
    }

    .order-text :global(.story blockquote) {
        color: var(--qx-ink-soft);
        border-left-color: var(--qx-wax);
    }

    .req-title {
        margin: 0.2rem 0 -0.3rem;
        font-family: var(--titleFont);
        font-size: 0.85rem;
        font-weight: 600;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--qx-ink-soft);
        border-bottom: 1px solid rgba(42, 32, 23, 0.25);
        padding-bottom: 0.25rem;
    }

    .reqs {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    .reqs li {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        gap: 0.55rem;
        align-items: center;
        font-size: 0.92rem;
        font-weight: 600;
    }

    .req-icon {
        display: grid;
        place-items: center;
        width: 1.8rem;
        height: 1.8rem;
        border-radius: 50%;
        background: rgba(42, 32, 23, 0.1);
        border: 1px solid rgba(42, 32, 23, 0.3);
    }

    .reqs li.bonus {
        color: var(--qx-wax);
    }

    .order-foot {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem 1rem;
        padding-top: 0.55rem;
        border-top: 1px dashed rgba(42, 32, 23, 0.35);
        font-size: 0.82rem;
        color: var(--qx-ink-soft);
    }

    .order-foot span {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
    }

    .order .qx-btn {
        align-self: stretch;
        margin-top: 0.2rem;
    }

    .expires {
        margin: 0;
        text-align: center;
        font-size: 0.72rem;
        color: var(--qx-ink-soft);
    }

    .closed {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.8rem;
        padding: 2.4rem;
        text-align: center;
        font-family: var(--titleFont);
        font-size: 1.2rem;
    }

    /* ─── Butins, carnet ─── */

    .lower {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
        gap: 1.2rem;
        align-items: start;
    }

    .loot-table,
    .logbook {
        padding: 1.2rem 1.3rem;
    }

    .loot-table h2,
    .logbook h2 {
        font-size: 1.4rem;
        margin-bottom: 0.8rem;
    }

    .loot-table ul,
    .logbook ol {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.55rem;
    }

    .loot-table li {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) 5rem auto;
        gap: 0.6rem;
        align-items: center;
        font-size: 0.9rem;
    }

    .chance {
        height: 5px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.08);
        overflow: hidden;
    }

    .chance span {
        display: block;
        height: 100%;
        background: linear-gradient(90deg, var(--qx-gold-lo), var(--qx-gold-hi));
    }

    .logbook li {
        display: grid;
        grid-template-columns: 4rem minmax(0, 1fr);
        gap: 0.6rem;
        padding-left: 0.8rem;
        border-left: 2px solid color-mix(in srgb, var(--qx-gold) 40%, transparent);
        font-size: 0.9rem;
    }

    .date {
        color: var(--qx-gold);
        font-family: var(--titleFont);
    }

    /* ─── Préparation ─── */

    .prep {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(15rem, 19rem);
        grid-template-areas:
            "slots dash"
            "pool dash";
        gap: 1.2rem 1.4rem;
        align-items: start;
    }

    .slots {
        grid-area: slots;
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 0.7rem;
        padding: 1rem;
        border-radius: 10px;
        background:
            radial-gradient(80% 120% at 50% 100%, rgba(210, 182, 116, 0.12), transparent 70%),
            rgba(0, 0, 0, 0.35);
        border: 1px solid color-mix(in srgb, var(--qx-gold) 30%, transparent);
    }

    .slot {
        position: relative;
        aspect-ratio: 5 / 7;
        max-width: 100%;
        border-radius: 8px;
    }

    .slot.empty {
        display: grid;
        place-items: center;
        border: 2px dashed color-mix(in srgb, var(--qx-gold) 40%, transparent);
        background: rgba(210, 182, 116, 0.04);
        color: color-mix(in srgb, var(--qx-gold) 60%, transparent);
        font-size: 2rem;
    }

    .slot.filled {
        padding: 0;
        border: none;
        background: none;
        cursor: pointer;
        animation: qx-rise 0.25s ease both;
    }

    .slot .remove {
        position: absolute;
        top: -0.4rem;
        right: -0.4rem;
        width: 1.4rem;
        height: 1.4rem;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: var(--qx-wax);
        color: #fff;
        font-size: 0.7rem;
        opacity: 0;
        transition: opacity 0.2s ease;
    }

    .slot.filled:hover .remove,
    .slot.filled:focus-visible .remove {
        opacity: 1;
    }

    .dash {
        grid-area: dash;
        position: sticky;
        top: 0;
        display: flex;
        flex-direction: column;
        gap: 0.9rem;
        padding: 1rem;
        border-radius: 10px;
        background: rgba(0, 0, 0, 0.35);
        border: 1px solid color-mix(in srgb, var(--qx-gold) 30%, transparent);
    }

    .gauge {
        position: relative;
        width: 9rem;
        aspect-ratio: 1;
        margin: 0 auto;
        display: grid;
        place-items: center;
    }

    .gauge svg {
        position: absolute;
        inset: 0;
        transform: rotate(-90deg);
    }

    .ring {
        fill: none;
        stroke: rgba(255, 255, 255, 0.08);
        stroke-width: 9;
    }

    .fill {
        fill: none;
        stroke: var(--qx-gold-hi);
        stroke-width: 9;
        stroke-linecap: round;
        filter: drop-shadow(0 0 6px rgba(243, 223, 168, 0.7));
        transition: stroke-dashoffset 0.5s ease;
    }

    .pct {
        font-family: var(--titleFont);
        font-size: 2.1rem;
        font-weight: 600;
        color: var(--qx-gold-hi);
        line-height: 1;
        margin-top: -0.6rem;
    }

    .pts {
        position: absolute;
        bottom: 1.9rem;
        font-size: 0.7rem;
        color: var(--muted);
    }

    .stats,
    .checks {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    .stats li {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.9rem;
    }

    .stats strong {
        color: var(--qx-gold-hi);
        font-family: var(--titleFont);
        font-size: 1.1rem;
    }

    .chests {
        display: inline-flex;
        gap: 0.15rem;
    }

    .checks li {
        display: grid;
        grid-template-columns: 1.3rem minmax(0, 1fr) auto;
        gap: 0.45rem;
        align-items: center;
        padding: 0.4rem 0.5rem;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.06);
        font-size: 0.82rem;
        transition: background 0.3s ease, border-color 0.3s ease;
    }

    .tick {
        display: grid;
        place-items: center;
        width: 1.3rem;
        height: 1.3rem;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.25);
        font-size: 0.75rem;
        font-weight: 700;
    }

    .checks li.met {
        background: var(--players-soft);
        border-color: color-mix(in srgb, var(--players) 50%, transparent);
    }

    .checks li.met .tick {
        background: var(--players);
        border-color: var(--players);
        color: var(--qx-night);
        animation: qx-rise 0.3s ease both;
    }

    .what small {
        color: var(--muted);
    }

    .pool {
        grid-area: pool;
        min-width: 0;
    }

    .pool-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 0.6rem;
    }

    .pool-head h3 {
        margin: 0;
        font-size: 1.2rem;
        color: var(--qx-gold-hi);
    }

    .toggle {
        display: inline-flex;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 50%, transparent);
        border-radius: 999px;
        overflow: hidden;
    }

    .toggle button {
        padding: 0.25rem 0.8rem;
        border: none;
        background: none;
        color: var(--muted);
        font-size: 0.82rem;
        cursor: pointer;
    }

    .toggle button.on {
        background: var(--qx-gold);
        color: var(--qx-ink);
        font-weight: 600;
    }

    .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(5.6rem, 1fr));
        gap: 0.6rem;
    }

    .pick {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.25rem;
        padding: 0.3rem;
        border: 2px solid transparent;
        border-radius: 8px;
        background: none;
        color: var(--foreground);
        cursor: pointer;
        transition: transform 0.15s ease, border-color 0.15s ease;
    }

    .pick:hover:not(:disabled) {
        transform: translateY(-3px);
    }

    .pick.on {
        border-color: var(--qx-gold);
        background: rgba(210, 182, 116, 0.12);
        box-shadow: 0 0 14px rgba(210, 182, 116, 0.35);
    }

    .pick:disabled {
        opacity: 0.35;
        cursor: not-allowed;
    }

    .gives {
        display: inline-flex;
        gap: 0.2rem;
        padding: 0.12rem 0.35rem;
        border-radius: 999px;
        background: rgba(0, 0, 0, 0.7);
        border: 1px solid color-mix(in srgb, var(--qx-gold) 40%, transparent);
    }

    .pick small {
        font-size: 0.6rem;
        color: var(--muted);
        font-variant-numeric: tabular-nums;
    }

    .check {
        position: absolute;
        top: 0.15rem;
        right: 0.15rem;
        width: 1.35rem;
        height: 1.35rem;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: var(--qx-gold);
        color: var(--qx-ink);
        font-size: 0.8rem;
        font-weight: 700;
    }

    .launch {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
        flex-wrap: wrap;
    }

    .launch p {
        margin: 0;
    }

    /* ─── Coffre ─── */

    .reveal {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1rem;
        text-align: center;
    }

    .big-chest {
        position: relative;
        width: 9rem;
        aspect-ratio: 1;
        animation: qx-chest 0.9s ease both;
    }

    .halo {
        position: absolute;
        inset: -40%;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(243, 223, 168, 0.55) 0%, rgba(229, 184, 204, 0.18) 40%, transparent 70%);
        animation: qx-halo 2.4s ease-in-out 0.6s infinite both;
        z-index: -1;
    }

    .spark {
        position: absolute;
        top: 50%;
        left: 50%;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--qx-gold-hi);
        box-shadow: 0 0 8px var(--qx-gold-hi);
        opacity: 0;
        animation: qx-spark var(--d) ease-out 0.75s both;
    }

    @keyframes qx-chest {
        0% {
            transform: scale(0.6) rotate(0);
            opacity: 0;
        }
        40% {
            transform: scale(1.05) rotate(-6deg);
            opacity: 1;
        }
        55% {
            transform: rotate(6deg);
        }
        70% {
            transform: rotate(-4deg);
        }
        100% {
            transform: scale(1) rotate(0);
        }
    }

    @keyframes qx-halo {
        0%,
        100% {
            transform: scale(0.9);
            opacity: 0.7;
        }
        50% {
            transform: scale(1.08);
            opacity: 1;
        }
    }

    @keyframes qx-spark {
        0% {
            opacity: 1;
            transform: translate(-50%, -50%) rotate(var(--a)) translateY(0);
        }
        100% {
            opacity: 0;
            transform: translate(-50%, -50%) rotate(var(--a)) translateY(-6.5rem);
        }
    }

    .lots {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.5rem;
    }

    .lots li,
    .gain {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        padding: 0.4rem 0.9rem;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 55%, transparent);
        background: rgba(0, 0, 0, 0.45);
        font-family: var(--titleFont);
        font-size: 1.05rem;
        animation: qx-rise 0.4s ease both;
        animation-delay: calc(0.9s + var(--i) * 0.15s);
    }

    .gains {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.5rem;
    }

    .gain {
        border-color: color-mix(in srgb, var(--accent) 50%, transparent);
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
        animation-delay: calc(0.9s + var(--i) * 0.15s);
    }

    .empty-loot {
        font-family: var(--titleFont);
        font-size: 1.1rem;
    }

    /* ─── Écrans moyens et téléphones ─── */

    @media (max-width: 900px) {
        .prep {
            grid-template-columns: minmax(0, 1fr);
            grid-template-areas: "slots" "dash" "pool";
        }

        .dash {
            position: static;
        }

        .gauge {
            width: 7.5rem;
        }

        .pts {
            bottom: 1.5rem;
        }
    }

    @media (max-width: 600px) {
        .slots {
            gap: 0.35rem;
            padding: 0.6rem;
        }

        .launch .qx-btn {
            width: 100%;
            font-size: 1.05rem;
            padding: 0 1rem;
        }

        .dash {
            gap: 0.7rem;
        }

        .gauge {
            width: 6.5rem;
        }

        .pct {
            font-size: 1.6rem;
        }

        .pts {
            bottom: 1.1rem;
        }

        .panorama {
            min-height: 0;
        }

        .order {
            transform: none;
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .routes path,
        .spot,
        .order,
        .chest-sm,
        .big-chest,
        .halo,
        .spark,
        .lots li,
        .gain,
        .gotcard,
        .slot.filled {
            animation: none;
        }

        .spark {
            display: none;
        }
    }
</style>
