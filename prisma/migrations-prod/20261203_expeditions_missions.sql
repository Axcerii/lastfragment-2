-- Jeu de cartes : missions d'expédition écrites par le MJ (une fiche par mission, avec son pays,
-- ses emplacements réservés, ses prérequis, sa durée, ses lots).
--
-- Migration sans perte : une table nouvelle, `expedition_missions`. Aucune autre table n'est modifiée,
-- et rien n'est touché en dehors des expéditions :
--   - les expéditions parties gardent leur mission figée et rentrent normalement ;
--   - les missions proposées sous l'ancien format (`expedition_offers`) sont remplacées par le site
--     à la prochaine visite de chaque joueur, par des missions tirées parmi celles du MJ ;
--   - dans `expedition_settings`, les anciens réglages (lieux, durées, cartes par équipe…) sont
--     ignorés, puis retirés au premier enregistrement des réglages : ils vivent désormais dans
--     chaque mission. L'ouverture, les missions proposées, les expéditions simultanées et la table
--     de lots générale sont gardées.
--
-- À appliquer après 20261129_expeditions.sql. Trois façons (une seule suffit) :
--   1. Redéployer : le service Docker `migrate` lance `prisma db push`, qui crée exactement cette
--      table (il refuse de lui-même tout changement qui perdrait des données).
--   2. Sur une base locale (DATABASE_URL du .env) : `npx prisma db push`, même garantie.
--   3. À la main, après une sauvegarde : exécuter ce fichier avec un compte MySQL qui a le droit
--      CREATE. Ne pas le relancer une seconde fois (MySQL refuserait de créer une table déjà présente).
--
-- Pour vérifier avant ou après :
--   SHOW TABLES LIKE 'expedition%';

-- CreateTable
CREATE TABLE `expedition_missions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'brouillon',
    `weight` INTEGER NOT NULL DEFAULT 3,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `data` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `expedition_missions_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
