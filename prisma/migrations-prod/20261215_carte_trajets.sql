-- Carte d'Arthera, suite : les chemins, les réglages des trajets et l'illustration d'un lieu.
-- À appliquer après 20261215_carte.sql.
--
-- - `map_places.image` : illustration facultative d'un lieu (adresse d'un WebP du dossier d'envoi).
-- - `map_places.ink` : couleur du symbole d'un lieu (une couleur de dragon), vide : celle par défaut.
-- - `map_routes` : un chemin tracé par le MJ (route, chemin, voie maritime ou fluviale), avec son
--   allure et les pays qu'il traverse (un pays fermé cache ses chemins aux joueurs).
-- - `map_settings` : une ligne (id 1), créée par le site au premier enregistrement des réglages :
--   échelle de la carte et modes de transport (à pied, à cheval, en bateau…) avec leur vitesse.
--   Tant qu'elle n'existe pas, la carte utilise les réglages par défaut.
--
-- Migration sans perte : deux colonnes facultatives ajoutées à `map_places` (vides pour les lieux
-- déjà posés) et deux tables nouvelles. Les données existantes ne changent pas.
--
-- Trois façons de l'appliquer (une seule suffit) :
--   1. Redéployer : le service Docker `migrate` lance `prisma db push`, qui fait exactement ces
--      changements (il refuse de lui-même tout changement qui perdrait des données).
--   2. Sur une base locale (DATABASE_URL du .env) : `npx prisma db push`, même garantie.
--   3. À la main, après une sauvegarde : exécuter ce fichier avec un compte MySQL qui a les droits
--      CREATE et ALTER. Ne pas le relancer une seconde fois (MySQL refuserait d'ajouter une colonne
--      ou de créer une table déjà présente, sans rien casser).
--
-- Pour vérifier avant ou après :
--   SHOW COLUMNS FROM `map_places` WHERE Field IN ('image', 'ink');
--   SHOW TABLES LIKE 'map_%';

-- AlterTable
ALTER TABLE `map_places` ADD COLUMN `image` VARCHAR(255) NULL,
    ADD COLUMN `ink` VARCHAR(16) NULL;

-- CreateTable
CREATE TABLE `map_routes` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(255) NOT NULL DEFAULT '',
    `kind` VARCHAR(16) NOT NULL,
    `points` JSON NOT NULL,
    `pace` DOUBLE NOT NULL DEFAULT 1,
    `description` TEXT NOT NULL,
    `countries` VARCHAR(255) NOT NULL DEFAULT '',
    `visible` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `map_settings` (
    `id` INTEGER NOT NULL,
    `config` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
