<script lang="ts">
    // Champ de texte des quêtes : grandit avec le texte, barre de mise en forme (gras, italique,
    // titre, citation, séparateur) et raccourcis Ctrl+B / Ctrl+I. La mise en forme est celle que
    // lit lib/quests/story.ts.
    import { tick } from "svelte";

    let {
        value = $bindable(""),
        max,
        label,
        placeholder = "",
        minRows = 4,
        tools = true,
        id,
    }: {
        value?: string;
        max: number;
        label: string;
        placeholder?: string;
        minRows?: number;
        tools?: boolean;
        id?: string;
    } = $props();

    let area: HTMLTextAreaElement | undefined = $state();

    async function select(start: number, end: number) {
        await tick();
        area?.focus();
        area?.setSelectionRange(start, end);
    }

    /** Entoure la sélection (ou un mot d'exemple) de marques : ** ou *. */
    function wrap(mark: string, sample: string) {
        if (!area) return;
        const a = area.selectionStart;
        const b = area.selectionEnd;
        const picked = value.slice(a, b);
        // Déjà entourée : on retire les marques.
        if (picked.startsWith(mark) && picked.endsWith(mark) && picked.length > mark.length * 2) {
            const inner = picked.slice(mark.length, -mark.length);
            value = value.slice(0, a) + inner + value.slice(b);
            select(a, a + inner.length);
            return;
        }
        const inner = picked || sample;
        value = value.slice(0, a) + mark + inner + mark + value.slice(b);
        select(a + mark.length, a + mark.length + inner.length);
    }

    /** Ajoute (ou retire) un préfixe à chaque ligne sélectionnée : « ## », « > ». */
    function prefix(mark: string) {
        if (!area) return;
        const a = area.selectionStart;
        const b = area.selectionEnd;
        const start = value.lastIndexOf("\n", a - 1) + 1;
        const endAt = value.indexOf("\n", b);
        const end = endAt === -1 ? value.length : endAt;
        const lines = value.slice(start, end).split("\n");
        const all = lines.every((l) => l.startsWith(mark));
        const out = lines.map((l) => (all ? l.slice(mark.length) : mark + l.replace(/^(##\s|>\s)/, ""))).join("\n");
        value = value.slice(0, start) + out + value.slice(end);
        select(start, start + out.length);
    }

    function separator() {
        if (!area) return;
        const a = area.selectionStart;
        const before = value.slice(0, a);
        const insert = `${before && !before.endsWith("\n") ? "\n" : ""}\n---\n\n`;
        value = before + insert + value.slice(area.selectionEnd);
        select(a + insert.length, a + insert.length);
    }

    function keydown(e: KeyboardEvent) {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        const key = e.key.toLowerCase();
        if (key === "b") {
            e.preventDefault();
            wrap("**", "texte en gras");
        } else if (key === "i") {
            e.preventDefault();
            wrap("*", "texte en italique");
        }
    }

    // Le champ suit la hauteur du texte : pas de défilement dans le défilement.
    $effect(() => {
        void value;
        if (!area) return;
        area.style.height = "auto";
        area.style.height = `${area.scrollHeight + 2}px`;
    });

    let words = $derived(value.match(/\S+/g)?.length ?? 0);
</script>

<div class="markup">
    {#if tools}
        <div class="tools" role="toolbar" aria-label="Mise en forme de « {label} »">
            <button type="button" title="Gras (Ctrl+B)" onclick={() => wrap("**", "texte en gras")}><strong>G</strong></button>
            <button type="button" title="Italique (Ctrl+I)" onclick={() => wrap("*", "texte en italique")}><em>I</em></button>
            <button type="button" title="Titre" onclick={() => prefix("## ")}>Titre</button>
            <button type="button" title="Citation" onclick={() => prefix("> ")}>« Citation »</button>
            <button type="button" title="Séparateur" onclick={separator}>— Séparateur</button>
            <span class="count" class:near={value.length > max * 0.9}>{words} mot{words > 1 ? "s" : ""} · {value.length.toLocaleString("fr-FR")}/{max.toLocaleString("fr-FR")}</span>
        </div>
    {/if}
    <textarea
        bind:this={area}
        bind:value
        {id}
        maxlength={max}
        rows={minRows}
        {placeholder}
        aria-label={label}
        onkeydown={keydown}
        spellcheck="true"
        lang="fr"
    ></textarea>
</div>

<style>
    .markup {
        display: flex;
        flex-direction: column;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: #151515;
        overflow: hidden;
    }

    .markup:focus-within {
        border-color: var(--accent);
    }

    .tools {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.25rem;
        padding: 0.3rem 0.4rem;
        border-bottom: 1px solid var(--border);
        background: var(--surface);
    }

    .tools button {
        min-height: 30px;
        padding: 0 0.55rem;
        border: 1px solid transparent;
        border-radius: var(--radius);
        background: none;
        color: var(--foreground);
        font-size: 0.75rem;
    }

    .tools button:hover {
        border-color: var(--border);
        background: rgba(255, 255, 255, 0.05);
    }

    .count {
        margin-left: auto;
        font-size: 0.65rem;
        color: var(--muted);
        font-variant-numeric: tabular-nums;
    }

    .count.near {
        color: var(--secondary);
    }

    textarea {
        min-height: 6rem;
        border: none;
        border-radius: 0;
        background: transparent;
        color: var(--foreground);
        font-family: var(--titleFont);
        font-size: 1.05rem;
        line-height: 1.55;
        resize: none;
        overflow: hidden;
        padding: 0.75rem 0.9rem;
    }

    textarea:focus {
        outline: none;
    }

    textarea::placeholder {
        color: rgba(255, 255, 255, 0.35);
    }
</style>
