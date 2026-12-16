<script lang="ts">
    import { MAX_RELATION_TEXT, type Option, type RelationRow } from "$lib/admin/fields";

    // Relations d'un personnage, dans sa fiche MJ : une ligne par personnage lié. Le premier texte
    // s'affiche sur cette fiche-ci (et sur l'autre si le second est vide) ; le second, facultatif,
    // remplace le premier sur la fiche du personnage lié. Les lignes partent en champs répétés
    // (`<name>_other`, `<name>_info`, `<name>_back`) ; le serveur remet la table à l'image de la liste.
    let {
        name,
        value = [],
        options = [],
        selfId = null,
        back = true,
        placeholder = "Sœurs, Mentor, Rivale…",
        infoLabel = "Sur cette fiche",
        addLabel = "+ Ajouter une relation",
        emptyLabel = "Aucune relation.",
    }: {
        name: string;
        value?: RelationRow[] | null;
        /** Tous les personnages (identifiant et nom). */
        options?: Option[];
        /** Le personnage de la fiche, absent des choix ; `null` pour une création. */
        selfId?: number | null;
        /** Troisième colonne : le texte affiché sur la fiche du personnage lié. Sans elle (lieux de
         *  la carte), une ligne n'a que le personnage et son rôle. */
        back?: boolean;
        placeholder?: string;
        infoLabel?: string;
        addLabel?: string;
        emptyLabel?: string;
    } = $props();

    type Row = { key: number; other: number | ""; info: string; back: string };

    let next = 0;
    const initial = (): Row[] => (value ?? []).map((r) => ({ key: next++, other: r.other, info: r.info, back: r.back }));
    let rows = $state(initial());

    let choices = $derived(options.filter((o) => o.value !== selfId));
    let labelOf = $derived(new Map(options.map((o) => [o.value, o.label])));

    function add() {
        rows.push({ key: next++, other: "", info: "", back: "" });
    }

    function remove(key: number) {
        rows = rows.filter((r) => r.key !== key);
    }

    /** Un personnage déjà lié sur une autre ligne n'est plus proposé (une relation par paire). */
    const takenElsewhere = (row: Row, id: Option["value"]) => rows.some((r) => r !== row && r.other === id);
</script>

<input type="hidden" name="{name}_present" value="1" />

<div class="relations">
    {#if rows.length > 0}
        <div class="head" class:no-back={!back} aria-hidden="true">
            <span>Personnage lié</span>
            <span>{infoLabel}</span>
            {#if back}
                <span>Sur sa fiche, si différent</span>
            {/if}
            <span></span>
        </div>
    {/if}

    {#each rows as row, i (row.key)}
        {@const other = row.other === "" ? null : labelOf.get(row.other)}
        <div class="row" class:no-back={!back}>
            <select name="{name}_other" bind:value={row.other} required aria-label="Personnage lié n°{i + 1}">
                <option value="" disabled>Choisir…</option>
                {#each choices as o (o.value)}
                    <option value={o.value} disabled={takenElsewhere(row, o.value)}>{o.label}</option>
                {/each}
            </select>
            <input
                type="text"
                name="{name}_info"
                bind:value={row.info}
                required
                maxlength={MAX_RELATION_TEXT}
                {placeholder}
                aria-label="{infoLabel}, ligne {i + 1}"
            />
            {#if back}
                <input
                    type="text"
                    name="{name}_back"
                    bind:value={row.back}
                    maxlength={MAX_RELATION_TEXT}
                    placeholder={other ? `Chez ${other} : le même` : "Le même"}
                    aria-label="Relation affichée sur la fiche du personnage lié, ligne {i + 1}"
                />
            {/if}
            <button type="button" class="btn btn-small remove" onclick={() => remove(row.key)} aria-label="Retirer la ligne {i + 1}">✕</button>
        </div>
    {:else}
        <p class="muted empty">{emptyLabel}</p>
    {/each}

    <button type="button" class="btn btn-small add" onclick={add}>{addLabel}</button>
</div>

<style>
    .relations {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .head,
    .row {
        display: grid;
        grid-template-columns: minmax(9rem, 1fr) minmax(9rem, 1.3fr) minmax(9rem, 1.3fr) auto;
        gap: 0.5rem;
        align-items: center;
    }

    .head.no-back,
    .row.no-back {
        grid-template-columns: minmax(7rem, 1fr) minmax(7rem, 1fr) auto;
    }

    .head span {
        font-size: 0.8rem;
        color: var(--muted, #aaa);
    }

    .row select,
    .row input {
        min-width: 0;
    }

    .remove {
        width: 2.2rem;
    }

    .add {
        align-self: flex-start;
    }

    .empty {
        font-size: 0.9rem;
    }

    /* Sur un écran étroit, chaque relation tient sur deux lignes. */
    @media (max-width: 700px) {
        .head {
            display: none;
        }

        .row,
        .row.no-back {
            grid-template-columns: 1fr auto;
            padding-bottom: 0.6rem;
            border-bottom: 1px solid var(--border);
        }

        .row select {
            grid-column: 1 / 2;
        }

        .row input {
            grid-column: 1 / -1;
        }

        .remove {
            grid-column: 2;
            grid-row: 1;
        }
    }
</style>
