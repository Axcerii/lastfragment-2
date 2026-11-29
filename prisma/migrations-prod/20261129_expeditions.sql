-- Jeu de cartes : expéditions (missions tirées au hasard, équipes de cartes, lots au retour).
--
-- Migration sans perte : quatre tables nouvelles, et leurs clés étrangères. Aucune table existante
-- n'est modifiée ; les clés étrangères pointent vers `players` et `cards` sans les toucher.
--   - `expedition_settings` : réglages du MJ (durées, lots, lieux…), une seule ligne ;
--   - `expedition_offers`   : missions proposées à chaque joueur ;
--   - `expeditions`         : expéditions parties, leur score, leur retour et leur butin ;
--   - `expedition_cards`    : cartes parties en expédition (bloquées jusqu'au retour).
--
-- À appliquer après 20261128_quetes.sql. Trois façons (une seule suffit) :
--   1. Redéployer : le service Docker `migrate` lance `prisma db push`, qui crée exactement ces
--      tables (il refuse de lui-même tout changement qui perdrait des données).
--   2. Sur une base locale (DATABASE_URL du .env) : `npx prisma db push`, même garantie.
--   3. À la main, après une sauvegarde : exécuter ce fichier avec un compte MySQL qui a les droits
--      CREATE, ALTER et REFERENCES. Ne pas le relancer une seconde fois.
--
-- Pour vérifier avant ou après :
--   SHOW TABLES LIKE 'expedition%';

-- CreateTable
CREATE TABLE `expedition_settings` (
    `id` INTEGER NOT NULL,
    `config` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expedition_offers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `player_id` INTEGER NOT NULL,
    `mission` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NOT NULL,

    INDEX `expedition_offers_player_id_idx`(`player_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expeditions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `player_id` INTEGER NOT NULL,
    `mission` JSON NOT NULL,
    `score` DOUBLE NOT NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ends_at` DATETIME(3) NOT NULL,
    `claimed_at` DATETIME(3) NULL,
    `result` JSON NULL,

    INDEX `expeditions_player_id_claimed_at_idx`(`player_id`, `claimed_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expedition_cards` (
    `card_id` INTEGER NOT NULL,
    `expedition_id` INTEGER NOT NULL,

    INDEX `expedition_cards_expedition_id_idx`(`expedition_id`),
    PRIMARY KEY (`card_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `expedition_offers` ADD CONSTRAINT `expedition_offers_player_id_fkey` FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expeditions` ADD CONSTRAINT `expeditions_player_id_fkey` FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expedition_cards` ADD CONSTRAINT `expedition_cards_card_id_fkey` FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expedition_cards` ADD CONSTRAINT `expedition_cards_expedition_id_fkey` FOREIGN KEY (`expedition_id`) REFERENCES `expeditions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

