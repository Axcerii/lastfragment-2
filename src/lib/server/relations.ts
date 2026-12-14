import { prisma } from './prisma';

/** Un personnage lié, tel qu'il s'affiche en bas d'une fiche. */
export interface RelationView {
	/** Identifiant du personnage lié (lien vers sa fiche). */
	id: number;
	name: string;
	signature: string | null;
	title: string | null;
	image: string | null;
	country: string;
	dead: boolean;
	/** Texte de la relation (« Sœurs », « Mentor »…). */
	info: string;
	/** Mentions réservées au MJ : pourquoi les joueurs ne voient pas cette relation. */
	flags: string[];
}

const LINKED = {
	id: true,
	name: true,
	signature: true,
	title: true,
	image: true,
	country: true,
	dead: true,
	visibility: true,
	censored: true
} as const;

/**
 * Relations d'un personnage, triées par type de relation puis par nom (voir `byTypeThenName`).
 *
 * Une relation A → B s'affiche sur les deux fiches. Si le MJ a aussi écrit B → A, c'est ce texte-là
 * qui s'affiche sur la fiche de B (chaque fiche préfère la relation écrite de son côté).
 *
 * Les joueurs ne voient rien sur une fiche censurée, ni les relations vers une fiche cachée ou
 * censurée : le lien en dirait trop. Le MJ voit tout, avec la raison en mention.
 */
export async function relationsOf(
	character: { id: number; censored: boolean },
	isAdmin: boolean
): Promise<RelationView[]> {
	if (character.censored && !isAdmin) return [];

	const rows = await prisma.relation.findMany({
		where: { OR: [{ characterId: character.id }, { relatedId: character.id }] },
		include: { character: { select: LINKED }, related: { select: LINKED } },
		orderBy: { id: 'asc' }
	});

	const byOther = new Map<number, RelationView>();
	for (const row of rows) {
		const own = row.characterId === character.id;
		const other = own ? row.related : row.character;
		if (other.id === character.id) continue;
		if (byOther.has(other.id) && !own) continue; // le texte écrit de ce côté-ci l'emporte

		const flags = [...(other.visibility ? [] : ['Caché']), ...(other.censored ? ['Censuré'] : [])];
		if (flags.length && !isAdmin) continue;

		const view: RelationView = {
			id: other.id,
			name: other.name,
			signature: other.signature,
			title: other.title,
			image: other.image,
			country: other.country,
			dead: other.dead,
			info: row.info,
			flags
		};
		byOther.set(other.id, view);
	}
	return [...byOther.values()].sort(byTypeThenName);
}

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

/**
 * Ordre d'affichage : les relations de même type ensemble (« Ami » avant « Mentor » avant « Sœur »),
 * puis les personnages par ordre alphabétique. Ni la casse ni les accents ne séparent deux types.
 */
export function byTypeThenName(
	a: Pick<RelationView, 'info' | 'name' | 'id'>,
	b: Pick<RelationView, 'info' | 'name' | 'id'>
): number {
	return (
		collator.compare(a.info.trim(), b.info.trim()) || collator.compare(a.name, b.name) || a.id - b.id
	);
}
