-- Signature en Artrish des personnages et des monstres, et relations entre personnages.
--
-- - `signature` : le nom tel qu'il s'écrit en Artrish (« Filia » pour Phillia). Vide (NULL) :
--   le nom lui-même est écrit en Artrish.
-- - `relations` : deux personnages et le texte de leur relation (« Sœurs », « Mentor »…),
--   affichés en bas de leurs fiches. Supprimer un personnage supprime ses relations.
--
-- Migration sans perte : deux colonnes ajoutées (nullables, sans valeur à remplir) et une
-- table nouvelle. Aucune colonne renommée, modifiée ou supprimée ; les données existantes ne
-- changent pas.
--
-- Trois façons de l'appliquer (une seule suffit) :
--   1. Redéployer : le service Docker `migrate` lance `prisma db push`, qui fait exactement
--      ces changements (il refuse de lui-même tout changement qui perdrait des données).
--   2. Sur une base locale (DATABASE_URL du .env) : `npx prisma db push`, même garantie.
--   3. À la main, après une sauvegarde : exécuter ce fichier avec un compte MySQL qui a les droits
--      ALTER, CREATE et REFERENCES. Ne pas le relancer une seconde fois (MySQL refuserait d'ajouter
--      une colonne ou une table déjà présente, sans rien casser).
--
-- Pour vérifier avant ou après :
--   SHOW COLUMNS FROM `characters` LIKE 'signature';
--   SHOW COLUMNS FROM `monsters` LIKE 'signature';
--   SHOW TABLES LIKE 'relations';

ALTER TABLE `characters` ADD COLUMN `signature` VARCHAR(255) NULL;

ALTER TABLE `monsters` ADD COLUMN `signature` VARCHAR(255) NULL;

CREATE TABLE `relations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `character_id` INTEGER NOT NULL,
    `related_id` INTEGER NOT NULL,
    `info` VARCHAR(255) NOT NULL,

    INDEX `relations_related_id_idx`(`related_id`),
    UNIQUE INDEX `relations_character_id_related_id_key`(`character_id`, `related_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `relations` ADD CONSTRAINT `relations_character_id_fkey` FOREIGN KEY (`character_id`) REFERENCES `characters`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `relations` ADD CONSTRAINT `relations_related_id_fkey` FOREIGN KEY (`related_id`) REFERENCES `characters`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
