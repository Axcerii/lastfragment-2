// Relations d'un personnage telles que sa fiche MJ les édite, et passage aux lignes de la table.
//
// En base, une ligne A → B (texte T) s'affiche sur les deux fiches ; une seconde ligne B → A
// remplace le texte sur la fiche de B. L'éditeur montre donc, pour chaque personnage lié B :
//   - `info` : le texte affiché sur la fiche de A ;
//   - `back` : le texte affiché sur la fiche de B quand il diffère (vide : le même).
import { MAX_RELATION_TEXT, type RelationRow } from './fields';

/** Ligne de la table `relations`. */
export interface RelationRecord {
	id: number;
	characterId: number;
	relatedId: number;
	info: string;
}

const MAX_ROWS = 200;

type Pair = { fwd?: RelationRecord; back?: RelationRecord; first: number };

function pairs(self: number, existing: RelationRecord[]): Map<number, Pair> {
	const byOther = new Map<number, Pair>();
	for (const r of [...existing].sort((a, b) => a.id - b.id)) {
		const own = r.characterId === self;
		const other = own ? r.relatedId : r.characterId;
		if (other === self || (!own && r.relatedId !== self)) continue;
		const pair = byOther.get(other) ?? { first: r.id };
		if (own) pair.fwd = r;
		else pair.back = r;
		byOther.set(other, pair);
	}
	return byOther;
}

/** Les lignes de l'éditeur, dans l'ordre où les relations ont été créées. */
export function toRows(self: number, existing: RelationRecord[]): RelationRow[] {
	return [...pairs(self, existing).entries()]
		.sort(([, a], [, b]) => a.first - b.first)
		.map(([other, { fwd, back }]) => {
			const info = (fwd ?? back)!.info;
			return { other, info, back: fwd && back && back.info !== fwd.info ? back.info : '' };
		});
}

/**
 * Lit les lignes envoyées par l'éditeur (champs répétés `<name>_other`, `_info`, `_back`).
 * `self` : le personnage de la fiche, `null` pour une création.
 */
export function parseRows(
	others: unknown[],
	infos: unknown[],
	backs: unknown[],
	self: number | null
): { ok: true; rows: RelationRow[] } | { ok: false; error: string } {
	if (others.length !== infos.length || others.length !== backs.length) {
		return { ok: false, error: 'Relations : formulaire incomplet, rechargez la page.' };
	}
	if (others.length > MAX_ROWS) return { ok: false, error: `Relations : ${MAX_ROWS} au plus.` };

	const rows: RelationRow[] = [];
	const seen = new Set<number>();
	for (let i = 0; i < others.length; i++) {
		const line = `Relation n°${i + 1}`;
		const other = Number(String(others[i] ?? ''));
		if (!Number.isInteger(other) || other <= 0) return { ok: false, error: `${line} : choisissez le personnage lié.` };
		if (other === self) return { ok: false, error: `${line} : un personnage ne peut pas être lié à lui-même.` };
		if (seen.has(other)) return { ok: false, error: `${line} : ce personnage est déjà lié plus haut.` };
		seen.add(other);
		const info = String(infos[i] ?? '').trim();
		const back = String(backs[i] ?? '').trim();
		if (!info) return { ok: false, error: `${line} : le texte de la relation est vide.` };
		if (info.length > MAX_RELATION_TEXT || back.length > MAX_RELATION_TEXT) {
			return { ok: false, error: `${line} : ${MAX_RELATION_TEXT} caractères au plus.` };
		}
		rows.push({ other, info, back: back === info ? '' : back });
	}
	return { ok: true, rows };
}

/** Ce qu'il faut écrire pour que la table corresponde aux lignes de l'éditeur. */
export interface RelationPlan {
	create: { characterId: number; relatedId: number; info: string }[];
	update: { id: number; info: string }[];
	remove: number[];
}

/**
 * Compare l'existant et les lignes voulues. Les lignes déjà en base sont gardées (et seulement
 * retouchées) quand c'est possible, pour ne pas changer leur ordre sur la fiche des autres.
 */
export function planRows(self: number, existing: RelationRecord[], rows: RelationRow[]): RelationPlan {
	const plan: RelationPlan = { create: [], update: [], remove: [] };
	const byOther = pairs(self, existing);
	const set = (r: RelationRecord, info: string) => {
		if (r.info !== info) plan.update.push({ id: r.id, info });
	};

	for (const { other, info, back } of rows) {
		const { fwd, back: rev } = byOther.get(other) ?? {};
		byOther.delete(other);
		if (!back || back === info) {
			// Un seul texte pour les deux fiches : une seule ligne.
			if (fwd) {
				set(fwd, info);
				if (rev) plan.remove.push(rev.id);
			} else if (rev) {
				set(rev, info);
			} else {
				plan.create.push({ characterId: self, relatedId: other, info });
			}
		} else {
			if (fwd) set(fwd, info);
			else plan.create.push({ characterId: self, relatedId: other, info });
			if (rev) set(rev, back);
			else plan.create.push({ characterId: other, relatedId: self, info: back });
		}
	}

	// Personnages retirés de la liste : leurs lignes partent, dans les deux sens.
	for (const { fwd, back } of byOther.values()) {
		if (fwd) plan.remove.push(fwd.id);
		if (back) plan.remove.push(back.id);
	}
	return plan;
}
