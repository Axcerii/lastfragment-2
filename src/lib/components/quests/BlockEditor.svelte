<script lang="ts">
    // Blocs d'une étape, côté MJ : texte mis en forme, image, dialogue. On en ajoute autant qu'on
    // veut (au bout ou entre deux blocs), on les déplace, on les retire.
    import ImageInput from "$lib/components/cards/creator/ImageInput.svelte";
    import { BLOCK_KINDS, QUEST_LIMITS, type Block, type BlockKind } from "$lib/quests/types";
    import CharacterPicker, { type CharacterOption } from "./CharacterPicker.svelte";
    import MarkupTextarea from "./MarkupTextarea.svelte";

    let { blocks = $bindable(), characters }: { blocks: Block[]; characters: CharacterOption[] } = $props();

    let picking = $state<number | null>(null);
    let pickerOpen = $state(false);
    let inserting = $state<number | null>(null);

    function make(kind: BlockKind): Block {
        if (kind === "image") return { kind, src: "", large: null, caption: "" };
        if (kind === "dialogue") return { kind, characterId: null, name: "", portrait: null, text: "" };
        return { kind: "texte", text: "" };
    }

    function add(kind: BlockKind, at = blocks.length) {
        if (blocks.length >= QUEST_LIMITS.blocks) return;
        blocks.splice(at, 0, make(kind));
        inserting = null;
        if (kind === "dialogue") {
            picking = at;
            pickerOpen = true;
        }
    }

    function move(i: number, d: -1 | 1) {
        const j = i + d;
        if (j < 0 || j >= blocks.length) return;
        [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    }

    function remove(i: number) {
        const b = blocks[i];
        const empty = b.kind === "image" ? !b.src : !b.text.trim();
        if (!empty && !confirm("Retirer ce bloc ? Son contenu sera perdu à l’enregistrement.")) return;
        blocks.splice(i, 1);
    }

    function pick(c: CharacterOption) {
        if (picking === null) return;
        const b = blocks[picking];
        if (b?.kind !== "dialogue") return;
        b.characterId = c.id;
        b.name = c.name;
        b.portrait = c.image;
    }

    function freeName(i: number) {
        const b = blocks[i];
        if (b?.kind !== "dialogue") return;
        b.characterId = null;
        b.portrait = null;
    }
</script>

{#snippet adder(at: number, always: boolean)}
    <div class="adder" class:always>
        {#if always || inserting === at}
            {#each Object.entries(BLOCK_KINDS) as [kind, label] (kind)}
                <button type="button" class="btn btn-small" onclick={() => add(kind as BlockKind, at)}>+ {label}</button>
            {/each}
            {#if !always}<button type="button" class="btn btn-small" onclick={() => (inserting = null)}>Annuler</button>{/if}
        {:else}
            <button type="button" class="insert" onclick={() => (inserting = at)} aria-label="Insérer un bloc ici">+ Insérer ici</button>
        {/if}
    </div>
{/snippet}

<div class="block-editor">
    {#each blocks as block, i (i)}
        {#if i > 0}{@render adder(i, false)}{/if}
        <section class="block" aria-label="Bloc {i + 1} : {BLOCK_KINDS[block.kind]}">
            <header>
                <span class="kind">{BLOCK_KINDS[block.kind]}</span>
                <span class="tools">
                    <button type="button" class="btn btn-small" onclick={() => move(i, -1)} disabled={i === 0} aria-label="Monter">↑</button>
                    <button type="button" class="btn btn-small" onclick={() => move(i, 1)} disabled={i === blocks.length - 1} aria-label="Descendre">↓</button>
                    <button type="button" class="btn btn-small btn-danger" onclick={() => remove(i)} aria-label="Retirer le bloc">✕</button>
                </span>
            </header>

            {#if block.kind === "texte"}
                <MarkupTextarea bind:value={block.text} max={QUEST_LIMITS.text} label="Texte du bloc {i + 1}" placeholder="Il était une fois…" minRows={6} />
            {:else if block.kind === "image"}
                <div class="image">
                    <ImageInput name="image-{i}" bind:value={() => block.src || null, (v) => (block.src = v ?? "")} label="Illustration" />
                    {#if block.src}<img class="thumb" src={block.src} alt="" />{/if}
                    <label class="field">
                        Légende (facultative)
                        <input bind:value={block.caption} maxlength={QUEST_LIMITS.caption} placeholder="Le col des Murmures, à l’aube" />
                    </label>
                </div>
            {:else if block.kind === "dialogue"}
                <div class="dialogue">
                    <div class="who">
                        {#if block.characterId}
                            {#if block.portrait}<img src={block.portrait} alt="" />{/if}
                            <strong>{block.name}</strong>
                            <span class="muted small">(fiche)</span>
                            <button type="button" class="btn btn-small" onclick={() => { picking = i; pickerOpen = true; }}>Changer</button>
                            <button type="button" class="btn btn-small" onclick={() => freeName(i)}>Nom libre</button>
                        {:else}
                            <label class="field grow">
                                Nom affiché
                                <input bind:value={block.name} maxlength={QUEST_LIMITS.dialogueName} placeholder="Une voix dans la brume" />
                            </label>
                            <button type="button" class="btn btn-small" onclick={() => { picking = i; pickerOpen = true; }}>Personnage des fiches</button>
                        {/if}
                    </div>
                    {#if !block.characterId}
                        <ImageInput name="portrait-{i}" bind:value={block.portrait} label="Portrait (facultatif)" />
                    {/if}
                    <MarkupTextarea bind:value={block.text} max={QUEST_LIMITS.dialogueText} label="Réplique du bloc {i + 1}" placeholder="« Halte ! Qui va là ? »" minRows={2} />
                </div>
            {/if}
        </section>
    {/each}

    {#if blocks.length < QUEST_LIMITS.blocks}
        {@render adder(blocks.length, true)}
    {:else}
        <p class="muted small">{QUEST_LIMITS.blocks} blocs au plus par étape : continue dans une nouvelle étape.</p>
    {/if}
</div>

<CharacterPicker bind:open={pickerOpen} {characters} onpick={pick} />

<style>
    .block-editor {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .block {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        padding: 0.7rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: var(--surface);
    }

    header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
    }

    .kind {
        font-size: 0.7rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--secondary);
    }

    .tools {
        display: flex;
        gap: 0.3rem;
    }

    .adder {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.35rem;
    }

    .adder.always {
        justify-content: flex-start;
        padding-top: 0.3rem;
    }

    .insert {
        border: 1px dashed transparent;
        border-radius: 999px;
        background: none;
        color: var(--muted);
        font-size: 0.7rem;
        padding: 0.1rem 0.7rem;
        opacity: 0.45;
    }

    .insert:hover,
    .insert:focus-visible {
        opacity: 1;
        border-color: var(--border);
    }

    @media (hover: none) {
        .insert {
            opacity: 0.8;
        }
    }

    .image,
    .dialogue {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .thumb {
        max-height: 14rem;
        width: auto;
        max-width: 100%;
        object-fit: contain;
        align-self: flex-start;
        border-radius: var(--radius);
    }

    .who {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 0.5rem;
    }

    .who img {
        width: 2.4rem;
        height: 2.4rem;
        border-radius: 50%;
        object-fit: cover;
    }

    .field {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.75rem;
        color: var(--muted);
    }

    .field input {
        height: 38px;
        font-size: 15px;
    }

    .grow {
        flex: 1;
        min-width: 12rem;
    }

    .small {
        font-size: 0.75rem;
    }
</style>
