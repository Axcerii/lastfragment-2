// Jeu de données de développement : deux comptes et de quoi remplir une fiche de jeu complète.
//
//   node prisma/seed-dev.mjs          crée (ou recrée) les données
//   node prisma/seed-dev.mjs --clean  les supprime
//
// Tout ce qui est créé ici est préfixé « dev_ » ou « [dev] » pour être retiré sans toucher au reste.
// À ne jamais lancer sur la base de production : les mots de passe ci-dessous sont publics.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

if (process.env.NODE_ENV === 'production') {
	console.error('Refus : ce script est réservé au développement.');
	process.exit(1);
}

const prisma = new PrismaClient();
const TAG = '[dev]';

const ACCOUNTS = {
	mj: { login: 'dev_mj', password: 'DevMaitre2026', role: 10 },
	player: { login: 'dev_joueur', password: 'DevJoueur2026', role: 0 }
};

async function clean() {
	await prisma.expedition.deleteMany({ where: { player: { login: { startsWith: 'dev_' } } } });
	// Missions d'expédition de démonstration, et les missions proposées qui en viennent (chez tous les joueurs).
	const missions = await prisma.expeditionMission.findMany({ where: { name: { startsWith: TAG } }, select: { id: true } });
	if (missions.length) {
		const ids = new Set(missions.map((m) => m.id));
		const offers = await prisma.expeditionOffer.findMany({ select: { id: true, mission: true } });
		const stale = offers.filter((o) => ids.has(o.mission?.missionId)).map((o) => o.id);
		if (stale.length) await prisma.expeditionOffer.deleteMany({ where: { id: { in: stale } } });
		await prisma.expeditionMission.deleteMany({ where: { id: { in: [...ids] } } });
	}
	// Quête et carte de démonstration : la suppression de la quête emporte chapitres, étapes et avancées.
	await prisma.quest.deleteMany({ where: { title: { startsWith: TAG } } });
	await prisma.card.deleteMany({ where: { template: { name: { startsWith: TAG } } } });
	await prisma.cardTemplate.deleteMany({ where: { name: { startsWith: TAG } } });
	await prisma.player.deleteMany({ where: { login: { startsWith: 'dev_' } } });
	await prisma.itemInPlayer.deleteMany({ where: { item: { name: { startsWith: TAG } } } });
	await prisma.character.deleteMany({ where: { name: { startsWith: TAG } } });
	await prisma.item.deleteMany({ where: { name: { startsWith: TAG } } });
	await prisma.food.deleteMany({ where: { name: { startsWith: TAG } } });
	await prisma.skill.deleteMany({ where: { name: { startsWith: TAG } } });
	await prisma.badge.deleteMany({ where: { name: { startsWith: TAG } } });
}

async function seed() {
	const character = await prisma.character.create({
		data: {
			name: `${TAG} Mannequin`,
			title: "Cobaye d'entraînement",
			visibility: 0,
			current: 0,
			flux: 'Création de Paille',
			dragon: 'Goliath',
			race: 'Humain',
			country: 'Augeaime',
			image: '/uploads/personnages/placeholder.png',
			category: 'Test',
			description: 'Personnage factice servant à vérifier la fiche de jeu.\nIl ne ressent rien.',
			statistics: {
				create: {
					qdf: 1500, pv: 2100, endurance: 900,
					maitrise: 35, strength: 62, defense: 48, vitesse: 40, accuracy: 30,
					perception: 55, furtivite: 20, charisme: 45, eloquence: 60, intelligence: 72
				}
			},
			passives: {
				create: [
					{ name: 'Colosse', description: 'Sa carrure le rend plus fort, mais plus lent.', active: true, statistics: 'FOR,VIT', maths: 'x1.1,-5' },
					{ name: 'Alcoolique', description: 'En forme après un verre, diminué sans.', active: false, statistics: 'FOR,DEF', maths: 'x1.05,x1.05', inactiveMaths: 'x0.9,x0.9' }
				]
			}
		}
	});

	const hash = (password) => bcrypt.hash(password, 10);
	const mj = await prisma.player.create({
		data: { login: ACCOUNTS.mj.login, password: await hash(ACCOUNTS.mj.password), role: ACCOUNTS.mj.role, team: 0 }
	});
	const player = await prisma.player.create({
		data: {
			login: ACCOUNTS.player.login,
			password: await hash(ACCOUNTS.player.password),
			role: ACCOUNTS.player.role,
			team: 0,
			money: 12600,
			characterId: character.id
		}
	});

	const item = (name, category, rarity, weight, description, armor) =>
		prisma.item.create({
			data: {
				name: `${TAG} ${name}`, category, rarity, weight, description,
				armors: armor ? { create: { name, statistics: armor[0], values: armor[1] } } : undefined
			}
		});

	const casque = await item('Casque de fer', 'Casque', 2, 1, 'Un casque cabossé.', ['DEF,PER', '8,-3']);
	const plastron = await item('Plastron de fer', 'Torse', 3, 3, 'Lourd, mais solide.', ['DEF,VIT', '15,-10']);
	const sacADos = await item('Sac à dos', 'Torse', 1, 1, 'Double la capacité de port quand il est porté.', ['VIT', '-2']);
	const epee = await item('Épée de fer', 'Arme', 2, 2, 'Une lame simple.');
	const fiole = await item('Fiole de soin', 'Fiole', 4, 1, 'Rend un peu de santé.');
	const lettre = await item('Lettre scellée', 'Important', 5, 0, 'À remettre en main propre.');
	const sacNourriture = await item('Sac de nourriture', 'Sac', 1, 1, 'De quoi tenir quelques jours.');
	const minerai = await item('Minerai de fer', 'Materiaux', 1, 2, 'Brut.');

	const own = (it, localisation, extra = {}) =>
		prisma.itemInPlayer.create({ data: { itemId: it.id, playerId: player.id, localisation, ...extra } });

	await own(casque, 'main', { equipped: true });
	await own(plastron, 'main');
	await own(sacADos, 'coffre');
	await own(epee, 'main');
	await own(fiole, 'sac', { quantity: 3 });
	await own(lettre, 'sac');
	await own(minerai, 'cheval');
	const bag = await own(sacNourriture, 'sac');
	await prisma.itemInPlayer.create({ data: { itemId: minerai.id, playerId: null, localisation: 'commun', quantity: 4 } });

	const pain = await prisma.food.create({ data: { name: `${TAG} Pain`, weight: 1, type: 'rations', price: 2 } });
	const pomme = await prisma.food.create({ data: { name: `${TAG} Pomme`, weight: 1, type: 'fruits', price: 1 } });
	await prisma.foodInBag.createMany({
		data: [
			{ itemInPlayerId: bag.id, foodId: pain.id, quantity: 4 },
			{ itemInPlayerId: bag.id, foodId: pomme.id, quantity: 2 }
		]
	});

	await prisma.skill.createMany({
		data: [
			{ statistics: 'Force', level: 20, name: `${TAG} Poigne`, description: 'Porte une charge lourde sans effort.' },
			{ statistics: 'Force', level: 50, name: `${TAG} Frappe lourde`, description: 'Un coup qui fait reculer la cible.' },
			{ statistics: 'Force', level: 80, name: `${TAG} Briseur`, description: 'Brise une arme ou un bouclier adverse.' },
			{ statistics: 'Intelligence', level: 40, name: `${TAG} Analyse`, description: 'Repère une faiblesse chez un adversaire.' },
			{ statistics: 'Endurance', level: 600, name: `${TAG} Second souffle`, description: 'Récupère un peu d’endurance une fois par combat.' },
			{ statistics: 'Endurance', level: 1400, name: `${TAG} Infatigable`, description: 'Ignore la fatigue pendant un tour.' }
		]
	});

	await prisma.playerBadge.createMany({
		data: [
			{ playerId: player.id, badge: 'Goliath', used: true },
			{ playerId: player.id, badge: 'Aqua', used: true },
			{ playerId: player.id, badge: 'Drii' },
			{ playerId: player.id, badge: 'Drii' }
		]
	});
	await prisma.badgeFusion.create({ data: { playerId: player.id, badge1: 'Goliath', badge2: 'Aqua' } });
	await prisma.badge.create({
		data: { badges: 'Aqua:Goliath', name: `${TAG} Marée de boue`, description: 'Ralentit tous les ennemis proches pendant un tour.' }
	});

	await seedQuest(mj.id, player.id);
}

/**
 * Quête de démonstration : deux chapitres, un choix, une énigme, une demande précise
 * (« Légendaire Personnage, lignée Goliath, usure ≥ 0,90 ») et un verrou collectif de trois cartes
 * Goliath. La carte qui convient est créée « retirée » (elle ne tombe d'aucun booster) et donnée
 * en deux exemplaires au joueur, un au MJ.
 */
async function seedQuest(mjId, playerId) {
	const template = await prisma.cardTemplate.create({
		data: {
			type: 'personnage',
			rarity: 4,
			name: `${TAG} Gardien d’argile`,
			status: 'retiree',
			inAll: false,
			printed: 3,
			face: {
				subtitle: 'Carte de démonstration',
				dragons: 'Goliath-Pura',
				accent: '#84583C',
				finish: 'or',
				frame: 'sport',
				facts: [{ label: 'Pays', value: 'Mudan' }]
			}
		}
	});
	await prisma.card.createMany({
		data: [
			{ templateId: template.id, ownerId: playerId, serial: 1, wear: 0.93, origin: 'mj' },
			{ templateId: template.id, ownerId: playerId, serial: 2, wear: 0.95, origin: 'mj' },
			{ templateId: template.id, ownerId: mjId, serial: 3, wear: 0.61, origin: 'mj' }
		]
	});

	const goliath = { templateId: null, setId: null, rarity: null, rarityUp: false, wear: null, wearUp: false, lineage: 'Goliath' };
	const quest = await prisma.quest.create({
		data: {
			title: `${TAG} Le Col des Murmures`,
			slug: 'dev-le-col-des-murmures',
			status: 'publiee',
			summary: 'Une brume étrange descend du col. Ceux qui s’y aventurent reviennent en parlant d’une **voix**.'
		}
	});
	const ch1 = await prisma.questChapter.create({
		data: {
			questId: quest.id,
			position: 1,
			title: 'La brume',
			lock: {
				kind: 'cartes',
				title: 'Le sceau du sanctuaire',
				text: 'Le sceau ne cède qu’à la terre de *Goliath*. Montrez ensemble **trois cartes** de sa lignée.',
				lines: [{ ...goliath, target: 3 }],
				reward: { points: 10, boosters: 0, held: [], cards: [] }
			}
		}
	});
	const ch2 = await prisma.questChapter.create({ data: { questId: quest.id, position: 2, title: 'Le secret du roi' } });

	const step = (chapterId, position, title, blocks, gate, reward = undefined) =>
		prisma.questStep.create({ data: { chapterId, position, title, blocks, gate, ...(reward ? { reward } : {}) } });
	const s1 = await step(ch1.id, 1, 'Le carrefour', [
		{ kind: 'texte', text: '## Le carrefour\nLa brume est si épaisse que tu ne vois plus tes mains.\n\nDeux chemins s’ouvrent devant toi.' },
		{ kind: 'dialogue', characterId: null, name: 'Une voix dans la brume', portrait: null, text: '« Le ruisseau ment. Le col, lui, se souvient. »' }
	], { kind: 'suite', label: 'Continuer', next: null });
	const s2 = await step(ch1.id, 2, 'Le ruisseau', [
		{ kind: 'texte', text: 'Une pierre gravée barre le passage :\n\n> Je cours sans jambes, je murmure sans bouche.\n> Qui suis-je ?' }
	], { kind: 'enigme', answers: ['une rivière', 'la rivière', 'le ruisseau'], hint: 'Écoute ce qui coule à tes pieds.', next: null });
	const s3 = await step(ch1.id, 3, 'Le col', [
		{ kind: 'texte', text: 'Au sommet, une statue d’argile tend la main. Elle attend qu’on lui montre un **gardien** aussi abîmé qu’elle.' }
	], { kind: 'cartes', label: 'Montrer', lines: [{ ...goliath, rarity: 4, type: 'personnage', wearMin: 0.9, count: 1 }], next: null }, { points: 5, boosters: 0, held: [], cards: [] });
	const s4 = await step(ch1.id, 4, 'Le sanctuaire', [{ kind: 'texte', text: 'La brume se dissipe. Devant toi, les portes du sanctuaire.' }], {
		kind: 'fin',
		label: 'Terminer le chapitre'
	});
	await prisma.questStep.update({
		where: { id: s1.id },
		data: { gate: { kind: 'choix', options: [{ label: 'Suivre le ruisseau', next: s2.id }, { label: 'Grimper vers le col', next: s3.id }] } }
	});
	await prisma.questStep.update({ where: { id: s2.id }, data: { gate: { kind: 'enigme', answers: ['une rivière', 'la rivière', 'le ruisseau'], hint: 'Écoute ce qui coule à tes pieds.', next: s4.id } } });
	await prisma.questStep.update({
		where: { id: s3.id },
		data: { gate: { kind: 'cartes', label: 'Montrer', lines: [{ ...goliath, rarity: 4, type: 'personnage', wearMin: 0.9, count: 1 }], next: s4.id } }
	});
	await prisma.questChapter.update({ where: { id: ch1.id }, data: { startStepId: s1.id } });

	// Expéditions : six cartes de plus pour que le joueur puisse composer une équipe de cinq, dont deux
	// chasseurs (« Métier : Chasseur » au verso) pour les places réservées.
	const hunter = [{ label: 'Métier', value: 'Chasseur' }];
	const extra = [
		['monstre', 2, `${TAG} Chapardeur de démo`, 'Yinva', 0.52, []],
		['arme', 3, `${TAG} Lame de démo`, 'Pura', 0.08, []],
		['objet', 1, `${TAG} Fiole de démo`, 'Aqua', 0.3, []],
		['lieu', 2, `${TAG} Col de démo`, 'Goliath', 0.71, []],
		['personnage', 2, `${TAG} Traqueuse de démo`, 'Drii', 0.4, hunter],
		['personnage', 1, `${TAG} Piégeur de démo`, 'Lada', 0.66, hunter]
	];
	for (const [type, rarity, name, dragons, wear, facts] of extra) {
		const t = await prisma.cardTemplate.create({
			data: { type, rarity, name, status: 'retiree', inAll: false, printed: 1, face: { subtitle: 'Carte de démonstration', dragons, facts } }
		});
		await prisma.card.create({ data: { templateId: t.id, ownerId: playerId, serial: 1, wear, origin: 'mj' } });
	}
	await seedMissions();

	const e1 = await step(ch2.id, 1, 'Épilogue', [{ kind: 'texte', text: 'Le roi t’attendait. *Tu en as mis, du temps.*' }], { kind: 'fin', label: 'Terminer l’aventure' });
	await prisma.questChapter.update({ where: { id: ch2.id }, data: { startStepId: e1.id } });
}

/**
 * Missions d'expédition de démonstration : une chasse qui réserve trois places aux chasseurs (le
 * joueur n'en a que deux : il lui en manque un), une battue qui en réserve deux (il peut partir), et
 * un brouillon que les joueurs ne voient pas.
 */
async function seedMissions() {
	const none = { templateId: null, setId: null, rarity: null, rarityUp: false, wear: null, wearUp: false };
	const hunters = { ...none, fact: { label: 'Métier', value: 'Chasseur' } };
	const plan = (over) => ({
		country: null,
		text: '',
		image: null,
		groups: [{ count: 5, criteria: null }],
		objectives: [],
		randomObjectives: 0,
		bonus: null,
		minMinutes: 60,
		maxMinutes: 240,
		drawsMin: 1,
		drawsMax: 3,
		lots: null,
		...over
	});
	await prisma.expeditionMission.createMany({
		data: [
			{
				name: `${TAG} Chasse aux ours`,
				status: 'publiee',
				weight: 6,
				sortOrder: 1,
				data: plan({
					country: 'Augeaime',
					text: 'Un ours énorme terrorise les bûcherons du col. Il faut des **chasseurs** aguerris.',
					groups: [{ count: 3, criteria: hunters }, { count: 2, criteria: null }],
					objectives: [{ criteria: { ...none, lineage: 'Goliath' }, count: 1, points: 15 }],
					randomObjectives: 1,
					bonus: { lineage: 'hasard', points: 5 },
					minMinutes: 60,
					maxMinutes: 360,
					lots: [
						{ name: 'Peau d’ours', weight: 3, reward: { points: 25, boosters: 0, held: [], cards: [] } },
						{ name: 'Griffe porte-bonheur', weight: 1, reward: { points: 0, boosters: 1, held: [], cards: [] } }
					]
				})
			},
			{
				name: `${TAG} Battue aux loups`,
				status: 'publiee',
				weight: 3,
				sortOrder: 2,
				data: plan({
					country: 'Edenia',
					text: 'Les loups rôdent autour des fermes de la lisière.',
					groups: [{ count: 2, criteria: hunters }, { count: 3, criteria: null }],
					objectives: [{ criteria: { ...none, type: 'monstre' }, count: 1, points: 10 }],
					bonus: { lineage: 'Pura', points: 4 },
					minMinutes: 30,
					maxMinutes: 120,
					drawsMax: 2
				})
			},
			{ name: `${TAG} Mission en brouillon`, status: 'brouillon', weight: 3, sortOrder: 3, data: plan({ country: 'Mudan', text: 'Pas encore prête.' }) }
		]
	});
}

await clean();
if (process.argv.includes('--clean')) {
	console.log('Données de développement supprimées.');
} else {
	await seed();
	console.log(`Données de développement créées. Comptes : ${ACCOUNTS.mj.login} (MJ) et ${ACCOUNTS.player.login} (joueur) — mots de passe en tête de ce fichier.`);
}
await prisma.$disconnect();
