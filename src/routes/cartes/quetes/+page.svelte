<script lang="ts">
    // Salle des quêtes : en tête, la grande porte des expéditions (la carte du monde, une route qui
    // avance, le coffre) ; dessous, les aventures du MJ comme des affiches de quête.
    import "$lib/components/quests/quest-ui.css";
    import { invalidateAll } from "$app/navigation";
    import Countdown from "$lib/components/cards/Countdown.svelte";
    import Icon from "$lib/components/ui/Icon.svelte";
    import { plainText } from "$lib/quests/story";

    let { data } = $props();
    let ex = $derived(data.expeditions);

    const STATE: Record<string, string> = {
        nouvelle: "Nouvelle",
        "en-cours": "Une étape t’attend",
        pret: "Chapitre ouvert",
        attente: "En attente",
        finie: "Terminée",
        fermee: "Bientôt",
    };
    const CTA: Record<string, string> = {
        nouvelle: "Commencer",
        "en-cours": "Reprendre",
        pret: "Continuer",
        attente: "Ouvrir le journal",
        finie: "Relire",
        fermee: "Découvrir",
    };
    const hot = (state: string) => state === "en-cours" || state === "pret" || state === "nouvelle";

    const short = (text: string) => {
        const t = plainText(text).replace(/\s+/g, " ");
        return t.length > 160 ? `${t.slice(0, 157)}…` : t;
    };

    /** État d'un nœud de la ligne de quête d'une affiche. */
    function node(q: (typeof data.quests)[number], i: number): "fait" | "ici" | "a-venir" {
        if (q.state === "finie") return "fait";
        if (q.state === "nouvelle" || q.state === "fermee") return i === 0 && q.state === "nouvelle" ? "ici" : "a-venir";
        if (i < q.position - 1) return "fait";
        return i === q.position - 1 ? "ici" : "a-venir";
    }
</script>

<svelte:head>
    <title>Quêtes : Last Fragment</title>
</svelte:head>

<main class="hub">
    <header class="intro">
        <p class="qx-kicker">Salle des quêtes</p>
        <h1 class="qx-title">Quêtes</h1>
        <p class="lede">Des récits à vivre chapitre après chapitre, et des équipes de cartes à envoyer aux quatre coins d’Arthera.</p>
    </header>

    <!-- La porte des expéditions -->
    <a class="gate" class:closed={!ex.enabled} class:back={ex.back > 0} href="/cartes/quetes/expeditions" aria-label="Expéditions">
        <span class="map" aria-hidden="true"></span>
        <svg class="route" viewBox="0 0 1000 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <path id="qx-route" d="M 60 230 C 200 120, 330 260, 470 170 S 720 60, 860 120" />
            <circle class="camp" cx="60" cy="230" r="7" />
            <circle class="goal" cx="860" cy="120" r="9" />
            {#if ex.enabled}
                <circle class="walker" r="6">
                    <animateMotion dur="7s" repeatCount="indefinite" rotate="auto"><mpath href="#qx-route" /></animateMotion>
                </circle>
            {/if}
        </svg>
        <span class="chest" aria-hidden="true"><Icon src="/objets/categories/Coffre.svg" color="var(--qx-gold)" size="100%" /></span>

        <span class="gate-text">
            <span class="qx-kicker">Expéditions</span>
            <span class="gate-title qx-title">Partir à l’aventure</span>
            <span class="gate-status">
                {#if !ex.enabled}
                    Les expéditions ouvriront bientôt.
                {:else if ex.back}
                    <span class="qx-ribbon qx-ribbon--hot">Équipe rentrée !</span> Le butin t’attend.
                {:else if ex.running}
                    {ex.running === 1 ? "Ton équipe est en route" : `${ex.running} équipes en route`}{#if ex.nextReturn}&nbsp;: retour dans <Countdown until={ex.nextReturn} ondone={invalidateAll} />{/if}
                {:else}
                    {ex.offers} mission{ex.offers > 1 ? "s" : ""} t’attend{ex.offers > 1 ? "ent" : ""}. Envoie 5 cartes, ramène le butin.
                {/if}
            </span>
            {#if ex.enabled}
                <span class="qx-btn qx-btn--lg" class:qx-btn--accent={ex.back > 0}>
                    {ex.back ? "Ouvrir le butin" : ex.running ? "Suivre l’expédition" : "Partir en expédition"}
                    <span aria-hidden="true">➜</span>
                </span>
            {/if}
        </span>
    </a>

    <section class="adventures" aria-labelledby="aventures-titre">
        <div class="section-head">
            <h2 id="aventures-titre" class="qx-title">Aventures</h2>
            <span class="qx-divider" aria-hidden="true">◆</span>
        </div>

        {#if data.quests.length}
            <div class="posters">
                {#each data.quests as q, qi (q.id)}
                    <a class="poster" class:hot={hot(q.state)} href="/cartes/quetes/{q.slug}" style="--i: {qi}">
                        <div class="art">
                            {#if q.cover}
                                <img src={q.cover} alt="" loading="lazy" />
                            {:else}
                                <span class="art-fallback" aria-hidden="true"><Icon src="/layout/Logo.svg" color="color-mix(in srgb, var(--qx-gold) 55%, transparent)" size="55%" /></span>
                            {/if}
                            <span class="qx-ribbon state" class:qx-ribbon--hot={hot(q.state)}>{STATE[q.state]}</span>
                            {#if q.status === "brouillon"}<span class="qx-ribbon draft">Brouillon</span>{/if}
                        </div>
                        <div class="info">
                            <h3>{q.title}</h3>
                            {#if q.summary}<p class="summary">{short(q.summary)}</p>{/if}
                            {#if q.chapters > 0}
                                <ol class="questline" aria-label="Chapitres">
                                    {#each Array.from({ length: q.chapters }) as _, i (i)}
                                        {@const st = node(q, i)}
                                        <li class={st} title="Chapitre {i + 1}">{st === "fait" ? "✓" : i + 1}</li>
                                    {/each}
                                </ol>
                            {/if}
                            {#if q.opensAt}<p class="meta">Prochain chapitre dans <Countdown until={q.opensAt} ondone={invalidateAll} /></p>{/if}
                            {#each q.locks as l, i (i)}
                                <div class="raid">
                                    <span class="raid-name">⚔ {l.title}</span>
                                    <span class="raid-bar"><span style="width: {l.percent}%"></span></span>
                                </div>
                            {/each}
                            <span class="qx-btn qx-btn--sm cta" class:qx-btn--ghost={!hot(q.state)}>{CTA[q.state]}</span>
                        </div>
                    </a>
                {/each}
            </div>
        {:else}
            <div class="empty qx-frame">
                <Icon src="/personnages/Plume.svg" color="var(--qx-gold)" size="3rem" />
                <p>Le MJ prépare les premières aventures…</p>
                {#if data.isAdmin}<a class="qx-btn qx-btn--sm" href="/admin/cartes/quetes">Écrire une aventure</a>{/if}
            </div>
        {/if}
    </section>
</main>

<style>
    .hub {
        width: min(1200px, 94%);
        margin: 0 auto;
        padding: 2rem 0 5rem;
        display: flex;
        flex-direction: column;
        gap: 2rem;
    }

    .intro {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    .intro h1 {
        font-size: clamp(2.6rem, 7vw, 4rem);
    }

    .lede {
        max-width: 60ch;
        margin: 0;
        font-family: var(--titleFont);
        font-size: 1.1rem;
        color: color-mix(in srgb, var(--foreground) 80%, transparent);
    }

    /* ─── Porte des expéditions ─── */

    .gate {
        position: relative;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        min-height: 300px;
        padding: clamp(1.4rem, 4vw, 2.6rem);
        border-radius: 12px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 55%, transparent);
        background:
            radial-gradient(70% 120% at 85% 40%, rgba(210, 182, 116, 0.22), transparent 60%),
            radial-gradient(60% 90% at 10% 100%, rgba(229, 184, 204, 0.12), transparent 60%),
            linear-gradient(120deg, #0f0d0a 0%, #1b1712 50%, #120f0b 100%);
        box-shadow:
            inset 0 0 0 5px #0f0d0a,
            inset 0 0 0 6px color-mix(in srgb, var(--qx-gold) 30%, transparent),
            0 20px 50px rgba(0, 0, 0, 0.55);
        color: var(--foreground);
        text-decoration: none;
        overflow: hidden;
        isolation: isolate;
        transition:
            transform 0.3s ease,
            box-shadow 0.3s ease;
    }

    .gate:hover {
        transform: translateY(-3px);
        box-shadow:
            inset 0 0 0 5px #0f0d0a,
            inset 0 0 0 6px color-mix(in srgb, var(--qx-gold) 55%, transparent),
            0 0 40px rgba(210, 182, 116, 0.25),
            0 24px 60px rgba(0, 0, 0, 0.6);
    }

    .gate.back {
        border-color: var(--accent);
    }

    /* La carte du monde, ses traits passés en or. */
    .map {
        position: absolute;
        inset: -10% -5% -10% 20%;
        z-index: -1;
        background: linear-gradient(90deg, transparent 0%, var(--qx-gold) 35%, var(--qx-gold-hi) 70%, var(--qx-gold) 100%);
        mask: url("/flux/carte.webp") center / cover no-repeat;
        -webkit-mask: url("/flux/carte.webp") center / cover no-repeat;
        opacity: 0.42;
        transition:
            opacity 0.4s ease,
            transform 0.8s ease;
    }

    .gate:hover .map {
        opacity: 0.6;
        transform: scale(1.03);
    }

    .route {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        z-index: -1;
        pointer-events: none;
    }

    .route path {
        fill: none;
        stroke: var(--qx-gold-hi);
        stroke-width: 2.5;
        stroke-dasharray: 10 10;
        vector-effect: non-scaling-stroke;
        opacity: 0.75;
        animation: qx-march 1.6s linear infinite;
    }

    .camp {
        fill: var(--qx-gold);
    }

    .goal {
        fill: none;
        stroke: var(--accent);
        stroke-width: 3;
        vector-effect: non-scaling-stroke;
    }

    .walker {
        fill: #fff6dc;
        filter: drop-shadow(0 0 6px var(--qx-gold-hi));
    }

    .chest {
        order: 2;
        justify-self: end;
        margin-right: 4%;
        width: clamp(7rem, 16vw, 11rem);
        aspect-ratio: 1;
        filter: drop-shadow(0 0 18px rgba(210, 182, 116, 0.55));
        animation: qx-float 4s ease-in-out infinite;
    }

    .gate.back .chest {
        filter: drop-shadow(0 0 26px rgba(229, 184, 204, 0.8));
    }

    .gate-text {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 0.7rem;
        max-width: 34rem;
    }

    .gate-title {
        font-size: clamp(2rem, 5vw, 3.1rem);
    }

    .gate-status {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
        font-size: 1rem;
        color: color-mix(in srgb, var(--foreground) 85%, transparent);
    }

    .gate.closed {
        filter: saturate(0.4);
    }

    .gate.closed .chest {
        animation: none;
        opacity: 0.5;
    }

    /* ─── Aventures ─── */

    .section-head {
        display: flex;
        align-items: center;
        gap: 1rem;
        margin-bottom: 1rem;
    }

    .section-head h2 {
        font-size: 2rem;
    }

    .section-head .qx-divider {
        flex: 1;
    }

    .posters {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
        gap: 1.2rem;
    }

    .poster {
        position: relative;
        display: flex;
        flex-direction: column;
        border-radius: 10px;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 30%, transparent);
        background: linear-gradient(180deg, #1f1b16, var(--qx-night));
        color: var(--foreground);
        text-decoration: none;
        overflow: hidden;
        box-shadow: 0 14px 30px rgba(0, 0, 0, 0.45);
        animation: qx-rise 0.5s ease both;
        animation-delay: calc(var(--i) * 70ms);
        transition:
            transform 0.25s ease,
            border-color 0.25s ease,
            box-shadow 0.25s ease;
    }

    .poster:hover,
    .poster:focus-visible {
        transform: translateY(-5px) rotate(-0.4deg);
        border-color: var(--qx-gold);
        box-shadow:
            0 0 28px rgba(210, 182, 116, 0.25),
            0 20px 40px rgba(0, 0, 0, 0.55);
    }

    .poster.hot {
        border-color: color-mix(in srgb, var(--accent) 65%, transparent);
    }

    .art {
        position: relative;
        aspect-ratio: 4 / 3;
        max-width: 100%;
        background:
            url("/personnages/backgroundpattern.webp") center / 160% repeat,
            radial-gradient(90% 90% at 50% 30%, rgba(210, 182, 116, 0.2), transparent 70%),
            #16130f;
        overflow: hidden;
    }

    .art img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        transition: transform 0.8s ease;
    }

    .poster:hover .art img {
        transform: scale(1.06);
    }

    .art::after {
        content: "";
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, transparent 45%, rgba(20, 17, 13, 0.95) 100%);
    }

    .art-fallback {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
    }

    .state,
    .draft {
        position: absolute;
        top: 0.8rem;
        left: 0.8rem;
        z-index: 1;
    }

    .draft {
        left: auto;
        right: 0.8rem;
    }

    .info {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
        flex: 1;
        padding: 0 1.1rem 1.1rem;
        margin-top: -2.2rem;
        position: relative;
        z-index: 1;
    }

    h3 {
        margin: 0;
        font-size: 1.6rem;
        line-height: 1.1;
        text-shadow: 0 2px 8px rgba(0, 0, 0, 0.8);
        text-wrap: balance;
    }

    .summary {
        margin: 0;
        font-family: var(--titleFont);
        font-size: 0.98rem;
        color: color-mix(in srgb, var(--foreground) 78%, transparent);
    }

    .questline {
        list-style: none;
        margin: 0.2rem 0 0;
        padding: 0;
        display: flex;
        align-items: center;
    }

    .questline li {
        position: relative;
        display: grid;
        place-items: center;
        width: 1.6rem;
        height: 1.6rem;
        flex: none;
        border-radius: 50%;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 45%, transparent);
        background: #15120e;
        color: var(--muted);
        font-size: 0.7rem;
        font-weight: 700;
    }

    .questline li + li {
        margin-left: 1.2rem;
    }

    .questline li + li::before {
        content: "";
        position: absolute;
        right: 100%;
        width: 1.2rem;
        height: 2px;
        background: color-mix(in srgb, var(--qx-gold) 30%, transparent);
    }

    .questline li.fait {
        background: radial-gradient(circle at 35% 30%, #fff1c4, var(--qx-gold) 60%, var(--qx-gold-lo));
        border-color: var(--qx-gold-hi);
        color: var(--qx-ink);
    }

    .questline li.fait + li::before {
        background: var(--qx-gold);
    }

    .questline li.ici {
        border-color: var(--accent);
        color: var(--accent);
        box-shadow: 0 0 12px rgba(229, 184, 204, 0.6);
    }

    .meta {
        margin: 0;
        font-size: 0.78rem;
        color: var(--muted);
    }

    .raid {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.75rem;
    }

    .raid-name {
        color: var(--players);
    }

    .raid-bar {
        height: 6px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.08);
        box-shadow: inset 0 0 0 1px rgba(207, 223, 196, 0.25);
        overflow: hidden;
    }

    .raid-bar span {
        display: block;
        height: 100%;
        background: linear-gradient(90deg, #8fb27e, var(--players));
        box-shadow: 0 0 8px var(--players);
    }

    .cta {
        margin-top: auto;
        align-self: flex-start;
    }

    .empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.8rem;
        padding: 2.5rem;
        text-align: center;
        font-family: var(--titleFont);
        font-size: 1.15rem;
    }

    @media (max-width: 700px) {
        .gate {
            grid-template-columns: minmax(0, 1fr);
            min-height: 0;
        }

        .chest {
            order: -1;
            justify-self: start;
            width: 4.5rem;
            margin: 0 0 0.6rem;
        }

        .map {
            inset: 0 -30% 0 -10%;
        }

        .gate-text .qx-btn {
            width: 100%;
            padding: 0 1rem;
            font-size: 1.05rem;
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .route path,
        .chest,
        .poster {
            animation: none;
        }

        .walker {
            display: none;
        }
    }
</style>
