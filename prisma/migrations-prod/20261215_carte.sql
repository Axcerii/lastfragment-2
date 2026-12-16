-- Carte d'Arthera (/outils/carte) : les lieux de la carte et les personnages qui leur sont liés.
--
-- - `map_places` : un lieu par ligne. Les pays (une ligne par zone du dessin, colonne `zone`) sont
--   créés par le site lui-même à la première visite de la carte : Augeaime et Saxifra ouverts aux
--   joueurs, les autres fermés. Les territoires (`shape`) et les jetons (capitale, ville, village,
--   point d'intérêt) sont ajoutés par le MJ sur la carte.
-- - `map_place_characters` : un personnage lié à un lieu, avec son rôle (« Maire », « Habitant »…).
--   Supprimer un lieu ou un personnage supprime ses liens.
--
-- Migration sans perte : deux tables nouvelles. Aucune table existante n'est modifiée ; les
-- données existantes ne changent pas.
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
--   SHOW TABLES LIKE 'map_place%';

-- CreateTable
CREATE TABLE `map_places` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kind` VARCHAR(16) NOT NULL,
    `zone` VARCHAR(32) NULL,
    `country` VARCHAR(32) NULL,
    `name` VARCHAR(255) NOT NULL,
    `signature` VARCHAR(255) NULL,
    `description` TEXT NOT NULL,
    `x` DOUBLE NOT NULL DEFAULT 0,
    `y` DOUBLE NOT NULL DEFAULT 0,
    `shape` JSON NULL,
    `color` VARCHAR(16) NULL,
    `visible` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `map_places_zone_key`(`zone`),
    INDEX `map_places_country_idx`(`country`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `map_place_characters` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `place_id` INTEGER NOT NULL,
    `character_id` INTEGER NOT NULL,
    `info` VARCHAR(255) NOT NULL,

    INDEX `map_place_characters_character_id_idx`(`character_id`),
    UNIQUE INDEX `map_place_characters_place_id_character_id_key`(`place_id`, `character_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `map_place_characters` ADD CONSTRAINT `map_place_characters_place_id_fkey` FOREIGN KEY (`place_id`) REFERENCES `map_places`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `map_place_characters` ADD CONSTRAINT `map_place_characters_character_id_fkey` FOREIGN KEY (`character_id`) REFERENCES `characters`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
