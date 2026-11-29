<script lang="ts">
    // Écran « de jeu » par-dessus la page : préparation d'une équipe, ouverture d'un coffre, choix
    // des cartes à montrer. Grand cadre doré sur fond assombri ; Échap ou ✕ le referment.
    import "./quest-ui.css";
    import type { Snippet } from "svelte";

    let {
        open = $bindable(false),
        title,
        kicker = "",
        size = "large",
        children,
        footer,
    }: {
        open?: boolean;
        title: string;
        kicker?: string;
        /** `large` : préparation (presque tout l'écran) ; `small` : révélation, message. */
        size?: "large" | "small";
        children: Snippet;
        footer?: Snippet;
    } = $props();

    let dialog: HTMLDialogElement | undefined = $state();

    $effect(() => {
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
    bind:this={dialog}
    class={size}
    aria-label={title}
    onclose={() => (open = false)}
    onclick={(e) => {
        if (e.target === dialog) open = false;
    }}
>
    <div class="screen qx-frame">
        <header>
            <div>
                {#if kicker}<p class="qx-kicker">{kicker}</p>{/if}
                <h2 class="qx-title">{title}</h2>
            </div>
            <button type="button" class="close" onclick={() => (open = false)} aria-label="Fermer">✕</button>
        </header>
        <div class="body">{@render children()}</div>
        {#if footer}<footer>{@render footer()}</footer>{/if}
    </div>
</dialog>

<style>
    dialog {
        padding: 0;
        border: none;
        background: transparent;
        color: var(--foreground);
        max-width: none;
        max-height: none;
        overflow: visible;
    }

    dialog.large {
        width: min(1200px, 96vw);
        height: min(860px, 94dvh);
    }

    dialog.small {
        width: min(560px, 94vw);
        max-height: 92dvh;
    }

    dialog::backdrop {
        background:
            radial-gradient(60% 60% at 50% 40%, rgba(210, 182, 116, 0.1), transparent 70%),
            rgba(5, 4, 3, 0.86);
        backdrop-filter: blur(3px);
    }

    dialog[open] .screen {
        animation: qx-rise 0.32s ease both;
    }

    .screen {
        display: flex;
        flex-direction: column;
        height: 100%;
        max-height: inherit;
        overflow: hidden;
    }

    dialog.small .screen {
        max-height: 92dvh;
    }

    header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 1rem;
        padding: 1.2rem 1.4rem 0.6rem;
    }

    h2 {
        font-size: clamp(1.6rem, 4vw, 2.3rem);
    }

    .close {
        flex: none;
        width: 2.4rem;
        height: 2.4rem;
        border-radius: 50%;
        border: 1px solid color-mix(in srgb, var(--qx-gold) 60%, transparent);
        background: rgba(0, 0, 0, 0.4);
        color: var(--qx-gold-hi);
        font-size: 1rem;
        cursor: pointer;
        transition: background 0.2s ease;
    }

    .close:hover {
        background: rgba(210, 182, 116, 0.18);
    }

    .body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 0.6rem 1.4rem 1.2rem;
    }

    footer {
        padding: 0.9rem 1.4rem 1.2rem;
        border-top: 1px solid color-mix(in srgb, var(--qx-gold) 25%, transparent);
        background: linear-gradient(180deg, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.35));
    }

    @media (max-width: 700px) {
        dialog.large {
            width: 100vw;
            height: 100dvh;
        }

        header {
            padding: calc(env(safe-area-inset-top, 0px) + 1rem) 1rem 0.4rem;
        }

        .body {
            padding: 0.4rem 1rem 1rem;
        }

        footer {
            padding: 0.8rem 1rem calc(env(safe-area-inset-bottom, 0px) + 0.9rem);
        }
    }

    @media (prefers-reduced-motion: reduce) {
        dialog[open] .screen {
            animation: none;
        }
    }
</style>
