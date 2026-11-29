// Cartes parties en expédition : elles restent à leur propriétaire mais ne peuvent servir nulle part
// avant le retour de leur équipe (une ligne de `expedition_cards` par carte).

import { prisma } from '../prisma';
import { CardError } from './settings';

/** Refuse clairement une carte partie en expédition (sinon elle passerait pour « plus à toi »). */
export async function refuseAway(raw: unknown) {
	const ids = (Array.isArray(raw) ? raw.flat(2) : []).filter((id): id is number => typeof id === 'number' && Number.isInteger(id));
	if (ids.length && (await prisma.expeditionCard.count({ where: { cardId: { in: ids } } }))) {
		throw new CardError('Une de ces cartes est partie en expédition : elle revient avec son équipe.', 409);
	}
}
