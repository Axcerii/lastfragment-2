-- Jeu de cartes : interrupteur « Quêtes et expéditions » de l'Espace MJ.
--
-- Migration sans perte : une colonne ajoutée avec une valeur par défaut. Rien n'est renommé,
-- modifié ni supprimé.
--   - `card_settings.quests_public` vaut 0 : les quêtes restent cachées aux joueurs tant que le MJ
--     ne les a pas rendues publiques (le MJ, lui, les voit toujours).
--
-- À appliquer après 20261128_quetes.sql et 20261129_expeditions.sql. Trois façons (une seule suffit) :
--   1. Redéployer : le service Docker `migrate` lance `prisma db push`, qui ajoute exactement cette
--      colonne (il refuse de lui-même tout changement qui perdrait des données).
--   2. Sur une base locale (DATABASE_URL du .env) : `npx prisma db push`, même garantie.
--   3. À la main, après une sauvegarde : exécuter ce fichier avec un compte MySQL qui a le droit
--      ALTER. Ne pas le relancer une seconde fois (MySQL refuserait d'ajouter une colonne déjà présente).
--
-- Pour vérifier avant ou après :
--   SHOW COLUMNS FROM `card_settings` LIKE 'quests_public';

ALTER TABLE `card_settings` ADD COLUMN `quests_public` BOOLEAN NOT NULL DEFAULT false;
