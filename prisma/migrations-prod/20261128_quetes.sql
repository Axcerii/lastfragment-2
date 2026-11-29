-- Jeu de cartes : quêtes (aventures écrites par le MJ, en chapitres et en étapes).
--
-- Migration sans perte : six tables nouvelles, et leurs clés étrangères. Aucune table existante
-- n'est modifiée ; les données existantes ne changent pas. Les clés étrangères pointent vers
-- `players` et `cards` sans les toucher.
--   - `quests`          : les aventures (titre, résumé, couverture, statut) ;
--   - `quest_chapters`  : leurs chapitres (date d'ouverture, verrou collectif) ;
--   - `quest_steps`     : les étapes (texte, images, dialogues, condition, récompense) ;
--   - `quest_progress`  : l'avancée de chaque joueur ;
--   - `quest_finishes`  : les chapitres terminés par chaque joueur ;
--   - `quest_shown`     : les cartes montrées (une carte ne sert qu'une fois par étape et par verrou).
--
-- Trois façons de l'appliquer (une seule suffit) :
--   1. Redéployer : le service Docker `migrate` lance `prisma db push`, qui crée exactement ces
--      tables (il refuse de lui-même tout changement qui perdrait des données).
--   2. Sur une base locale (DATABASE_URL du .env) : `npx prisma db push`, même garantie.
--   3. À la main, après une sauvegarde : exécuter ce fichier avec un compte MySQL qui a les droits
--      CREATE, ALTER et REFERENCES. Ne pas le relancer une seconde fois (MySQL refuserait de créer
--      une table déjà présente, sans rien casser).
--
-- Pour vérifier avant ou après :
--   SHOW TABLES LIKE 'quest%';

-- CreateTable
CREATE TABLE `quests` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `slug` VARCHAR(80) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `summary` TEXT NULL,
    `cover` VARCHAR(255) NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'brouillon',
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `quests_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quest_chapters` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `quest_id` INTEGER NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `title` VARCHAR(120) NOT NULL,
    `opens_at` DATETIME(3) NULL,
    `lock` JSON NULL,
    `lock_filled_at` DATETIME(3) NULL,
    `start_step_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quest_chapters_quest_id_position_idx`(`quest_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quest_steps` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `chapter_id` INTEGER NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `title` VARCHAR(80) NOT NULL,
    `blocks` JSON NOT NULL,
    `gate` JSON NOT NULL,
    `reward` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `quest_steps_chapter_id_position_idx`(`chapter_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quest_progress` (
    `quest_id` INTEGER NOT NULL,
    `player_id` INTEGER NOT NULL,
    `chapter_id` INTEGER NULL,
    `step_id` INTEGER NULL,
    `path` JSON NOT NULL,
    `rewarded` JSON NOT NULL,
    `misses` JSON NOT NULL,
    `finished_at` DATETIME(3) NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `quest_progress_player_id_idx`(`player_id`),
    PRIMARY KEY (`quest_id`, `player_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quest_finishes` (
    `chapter_id` INTEGER NOT NULL,
    `player_id` INTEGER NOT NULL,
    `finished_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quest_finishes_player_id_idx`(`player_id`),
    PRIMARY KEY (`chapter_id`, `player_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quest_shown` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `card_id` INTEGER NOT NULL,
    `player_id` INTEGER NULL,
    `step_id` INTEGER NULL,
    `chapter_id` INTEGER NULL,
    `line` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quest_shown_player_id_idx`(`player_id`),
    INDEX `quest_shown_card_id_idx`(`card_id`),
    UNIQUE INDEX `quest_shown_step_id_card_id_key`(`step_id`, `card_id`),
    UNIQUE INDEX `quest_shown_chapter_id_card_id_key`(`chapter_id`, `card_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `quest_chapters` ADD CONSTRAINT `quest_chapters_quest_id_fkey` FOREIGN KEY (`quest_id`) REFERENCES `quests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_steps` ADD CONSTRAINT `quest_steps_chapter_id_fkey` FOREIGN KEY (`chapter_id`) REFERENCES `quest_chapters`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_progress` ADD CONSTRAINT `quest_progress_quest_id_fkey` FOREIGN KEY (`quest_id`) REFERENCES `quests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_progress` ADD CONSTRAINT `quest_progress_player_id_fkey` FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_finishes` ADD CONSTRAINT `quest_finishes_chapter_id_fkey` FOREIGN KEY (`chapter_id`) REFERENCES `quest_chapters`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_finishes` ADD CONSTRAINT `quest_finishes_player_id_fkey` FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_shown` ADD CONSTRAINT `quest_shown_card_id_fkey` FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_shown` ADD CONSTRAINT `quest_shown_player_id_fkey` FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_shown` ADD CONSTRAINT `quest_shown_step_id_fkey` FOREIGN KEY (`step_id`) REFERENCES `quest_steps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_shown` ADD CONSTRAINT `quest_shown_chapter_id_fkey` FOREIGN KEY (`chapter_id`) REFERENCES `quest_chapters`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

