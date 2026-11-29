<script lang="ts" module>
    export type CharacterOption = { id: number; name: string; title: string | null; image: string | null };
</script>

<script lang="ts">
    // Choisir le personnage qui parle dans un dialogue, parmi les fiches.
    import Modal from "$lib/components/ui/Modal.svelte";

    let {
        open = $bindable(false),
        characters,
        onpick,
    }: {
        open?: boolean;
        characters: CharacterOption[];
        onpick: (c: CharacterOption) => void;
    } = $props();

    let query = $state("");
    const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    let rows = $derived.by(() => {
        const q = norm(query.trim());
        const list = q ? characters.filter((c) => norm(`${c.name} ${c.title ?? ""}`).includes(q)) : characters;
        return list.slice(0, 120);
    });
</script>

<Modal bind:open title="Qui parle ?">
    <div class="picker">
        <input type="search" bind:value={query} placeholder="Chercher un personnage" aria-label="Chercher un personnage" />
        <ul>
            {#each rows as c (c.id)}
                <li>
                    <button
                        type="button"
                        onclick={() => {
                            onpick(c);
                            open = false;
                        }}
                    >
                        {#if c.image}<img src={c.image} alt="" loading="lazy" />{:else}<span class="ph" aria-hidden="true">{c.name.charAt(0)}</span>{/if}
                        <span class="txt">
                            <strong>{c.name}</strong>
                            {#if c.title}<small>{c.title}</small>{/if}
                        </span>
                    </button>
                </li>
            {:else}
                <li class="muted">Aucun personnage ne correspond.</li>
            {/each}
        </ul>
    </div>
</Modal>

<style>
    .picker {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
        min-width: min(28rem, 80vw);
    }

    input {
        height: 40px;
        font-size: 16px;
    }

    ul {
        list-style: none;
        margin: 0;
        padding: 0;
        max-height: 60dvh;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
    }

    li button {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 0.6rem;
        padding: 0.35rem 0.5rem;
        border: 1px solid transparent;
        border-radius: var(--radius);
        background: none;
        color: var(--foreground);
        text-align: left;
    }

    li button:hover,
    li button:focus-visible {
        border-color: var(--accent);
        background: rgba(255, 255, 255, 0.04);
    }

    img,
    .ph {
        width: 2.4rem;
        height: 2.4rem;
        border-radius: 50%;
        object-fit: cover;
        flex: none;
        background: var(--surface-raised);
    }

    .ph {
        display: grid;
        place-items: center;
        font-family: var(--titleFont);
    }

    .txt {
        display: flex;
        flex-direction: column;
        min-width: 0;
    }

    small {
        color: var(--muted);
        font-size: 0.7rem;
    }
</style>
