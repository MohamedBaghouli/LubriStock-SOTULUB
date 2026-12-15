-- Initial schema

CREATE TYPE "Role" AS ENUM ('ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER', 'MAINTENANCE');

CREATE TYPE "UniteBase" AS ENUM ('L', 'KG');

CREATE TYPE "Categorie" AS ENUM ('HUILE_MOTEUR', 'HUILE_HYDRAULIQUE', 'HUILE_ENGRENAGE', 'GRAISSE', 'FLUIDE_DE_COUPE', 'HUILE_DE_BASE', 'AUTRE');

CREATE TYPE "TypeBase" AS ENUM ('MINERALE', 'SEMI_SYNTHETIQUE', 'SYNTHETIQUE');

CREATE TYPE "TypeGrade" AS ENUM ('ISO_VG', 'SAE', 'NLGI', 'AUCUN');

CREATE TYPE "TypeMouvement" AS ENUM ('ENTREE', 'SORTIE', 'TRANSFERT', 'RETOUR', 'AJUSTEMENT_INVENTAIRE');

CREATE TYPE "StatutInventaire" AS ENUM ('BROUILLON', 'SOUMIS', 'VALIDE', 'ANNULE');

CREATE TABLE "Utilisateur" (
  "id" SERIAL NOT NULL,
  "email" TEXT NOT NULL,
  "nom" TEXT NOT NULL,
  "mot_de_passe_hash" TEXT NOT NULL,
  "role" "Role" NOT NULL,
  "actif" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Utilisateur_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Fournisseur" (
  "id" SERIAL NOT NULL,
  "nom" TEXT NOT NULL,
  "contact" TEXT,
  "telephone" TEXT,
  "email" TEXT,
  "adresse" TEXT,
  "delai_livraison_jours" INTEGER NOT NULL DEFAULT 7,
  CONSTRAINT "Fournisseur_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Produit" (
  "id" SERIAL NOT NULL,
  "code" TEXT NOT NULL,
  "designation" TEXT NOT NULL,
  "marque" TEXT NOT NULL,
  "categorie" "Categorie" NOT NULL,
  "type_base" "TypeBase" NOT NULL,
  "type_grade" "TypeGrade" NOT NULL,
  "grade" TEXT,
  "unite_base" "UniteBase" NOT NULL,
  "seuil_alerte" DECIMAL(14,3) NOT NULL,
  "stock_securite" DECIMAL(14,3) NOT NULL,
  "stock_cible" DECIMAL(14,3) NOT NULL,
  "prix_unitaire" DECIMAL(12,3) NOT NULL,
  "fds_url" TEXT,
  "fds_revision" DATE,
  "ft_url" TEXT,
  "actif" BOOLEAN NOT NULL DEFAULT true,
  "fournisseur_id" INTEGER,
  CONSTRAINT "Produit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Conditionnement" (
  "id" SERIAL NOT NULL,
  "libelle" TEXT NOT NULL,
  "unite_base" "UniteBase" NOT NULL,
  "contenance" DECIMAL(14,3) NOT NULL,
  "vrac" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "Conditionnement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Emplacement" (
  "id" SERIAL NOT NULL,
  "code" TEXT NOT NULL,
  "depot" TEXT NOT NULL,
  "zone" TEXT NOT NULL,
  "rack" TEXT NOT NULL,
  "capacite" DECIMAL(14,3) NOT NULL,
  CONSTRAINT "Emplacement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Equipement" (
  "id" SERIAL NOT NULL,
  "code" TEXT NOT NULL,
  "nom" TEXT NOT NULL,
  "atelier" TEXT NOT NULL,
  CONSTRAINT "Equipement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Lot" (
  "id" SERIAL NOT NULL,
  "produit_id" INTEGER NOT NULL,
  "numero_lot" TEXT NOT NULL,
  "date_fabrication" DATE,
  "dluo" DATE,
  "date_reception" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "prix_unitaire" DECIMAL(12,3) NOT NULL,
  "fournisseur_id" INTEGER,
  CONSTRAINT "Lot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Stock" (
  "id" SERIAL NOT NULL,
  "lot_id" INTEGER NOT NULL,
  "emplacement_id" INTEGER NOT NULL,
  "conditionnement_id" INTEGER NOT NULL,
  "nb_pleins" INTEGER NOT NULL DEFAULT 0,
  "quantite_entamee" DECIMAL(14,3) NOT NULL DEFAULT 0,
  CONSTRAINT "Stock_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Mouvement" (
  "id" SERIAL NOT NULL,
  "reference" TEXT NOT NULL,
  "type" "TypeMouvement" NOT NULL,
  "produit_id" INTEGER NOT NULL,
  "lot_id" INTEGER NOT NULL,
  "conditionnement_id" INTEGER NOT NULL,
  "quantite" DECIMAL(14,3) NOT NULL,
  "source_id" INTEGER,
  "destination_id" INTEGER,
  "equipement_id" INTEGER,
  "demandeur" TEXT,
  "document_ref" TEXT,
  "motif" TEXT,
  "derogation_fefo" BOOLEAN NOT NULL DEFAULT false,
  "prix_unitaire" DECIMAL(12,3) NOT NULL,
  "utilisateur_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Mouvement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Inventaire" (
  "id" SERIAL NOT NULL,
  "libelle" TEXT NOT NULL,
  "statut" "StatutInventaire" NOT NULL DEFAULT 'BROUILLON',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "valide_at" TIMESTAMP(3),
  "createur_id" INTEGER NOT NULL,
  "valideur_id" INTEGER,
  CONSTRAINT "Inventaire_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LigneInventaire" (
  "id" SERIAL NOT NULL,
  "inventaire_id" INTEGER NOT NULL,
  "stock_id" INTEGER NOT NULL,
  "theorique_pleins" INTEGER NOT NULL,
  "theorique_entame" DECIMAL(14,3) NOT NULL,
  "compte_pleins" INTEGER,
  "compte_entame" DECIMAL(14,3),
  CONSTRAINT "LigneInventaire_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Utilisateur_email_key" ON "Utilisateur"("email");

CREATE UNIQUE INDEX "Fournisseur_nom_key" ON "Fournisseur"("nom");

CREATE UNIQUE INDEX "Produit_code_key" ON "Produit"("code");

CREATE INDEX "Produit_categorie_idx" ON "Produit"("categorie");

CREATE UNIQUE INDEX "Conditionnement_libelle_key" ON "Conditionnement"("libelle");

CREATE UNIQUE INDEX "Emplacement_code_key" ON "Emplacement"("code");

CREATE UNIQUE INDEX "Equipement_code_key" ON "Equipement"("code");

CREATE UNIQUE INDEX "Lot_produit_id_numero_lot_key" ON "Lot"("produit_id", "numero_lot");

CREATE INDEX "Lot_dluo_idx" ON "Lot"("dluo");

CREATE UNIQUE INDEX "Stock_lot_id_emplacement_id_conditionnement_id_key" ON "Stock"("lot_id", "emplacement_id", "conditionnement_id");

CREATE INDEX "Stock_emplacement_id_idx" ON "Stock"("emplacement_id");

CREATE INDEX "Mouvement_produit_id_created_at_idx" ON "Mouvement"("produit_id", "created_at");

CREATE INDEX "Mouvement_equipement_id_idx" ON "Mouvement"("equipement_id");

CREATE INDEX "Mouvement_reference_idx" ON "Mouvement"("reference");

CREATE UNIQUE INDEX "LigneInventaire_inventaire_id_stock_id_key" ON "LigneInventaire"("inventaire_id", "stock_id");

ALTER TABLE "Produit" ADD CONSTRAINT "Produit_fournisseur_id_fkey" FOREIGN KEY ("fournisseur_id") REFERENCES "Fournisseur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Lot" ADD CONSTRAINT "Lot_produit_id_fkey" FOREIGN KEY ("produit_id") REFERENCES "Produit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Lot" ADD CONSTRAINT "Lot_fournisseur_id_fkey" FOREIGN KEY ("fournisseur_id") REFERENCES "Fournisseur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Stock" ADD CONSTRAINT "Stock_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Stock" ADD CONSTRAINT "Stock_emplacement_id_fkey" FOREIGN KEY ("emplacement_id") REFERENCES "Emplacement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Stock" ADD CONSTRAINT "Stock_conditionnement_id_fkey" FOREIGN KEY ("conditionnement_id") REFERENCES "Conditionnement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Mouvement" ADD CONSTRAINT "Mouvement_produit_id_fkey" FOREIGN KEY ("produit_id") REFERENCES "Produit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Mouvement" ADD CONSTRAINT "Mouvement_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Mouvement" ADD CONSTRAINT "Mouvement_conditionnement_id_fkey" FOREIGN KEY ("conditionnement_id") REFERENCES "Conditionnement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Mouvement" ADD CONSTRAINT "Mouvement_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "Emplacement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Mouvement" ADD CONSTRAINT "Mouvement_destination_id_fkey" FOREIGN KEY ("destination_id") REFERENCES "Emplacement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Mouvement" ADD CONSTRAINT "Mouvement_equipement_id_fkey" FOREIGN KEY ("equipement_id") REFERENCES "Equipement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Mouvement" ADD CONSTRAINT "Mouvement_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Inventaire" ADD CONSTRAINT "Inventaire_createur_id_fkey" FOREIGN KEY ("createur_id") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Inventaire" ADD CONSTRAINT "Inventaire_valideur_id_fkey" FOREIGN KEY ("valideur_id") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "LigneInventaire" ADD CONSTRAINT "LigneInventaire_inventaire_id_fkey" FOREIGN KEY ("inventaire_id") REFERENCES "Inventaire"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LigneInventaire" ADD CONSTRAINT "LigneInventaire_stock_id_fkey" FOREIGN KEY ("stock_id") REFERENCES "Stock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Business integrity rules (not expressible in Prisma)
CREATE SEQUENCE ref_mouvement_seq;
ALTER TABLE "Stock" ADD CONSTRAINT stock_non_negatif CHECK (nb_pleins >= 0 AND quantite_entamee >= 0);
ALTER TABLE "Conditionnement" ADD CONSTRAINT contenance_positive CHECK (contenance > 0);
ALTER TABLE "Produit" ADD CONSTRAINT seuils_coherents CHECK (stock_securite >= 0 AND seuil_alerte >= stock_securite AND stock_cible >= seuil_alerte AND prix_unitaire >= 0);
ALTER TABLE "Lot" ADD CONSTRAINT dates_lot CHECK (dluo IS NULL OR date_fabrication IS NULL OR dluo > date_fabrication);
ALTER TABLE "Mouvement" ADD CONSTRAINT quantite_positive CHECK (quantite > 0);
ALTER TABLE "Mouvement" ADD CONSTRAINT sens_mouvement CHECK (
  CASE type
    WHEN 'ENTREE' THEN source_id IS NULL AND destination_id IS NOT NULL
    WHEN 'RETOUR' THEN source_id IS NULL AND destination_id IS NOT NULL
    WHEN 'SORTIE' THEN source_id IS NOT NULL AND destination_id IS NULL
    WHEN 'TRANSFERT' THEN source_id IS NOT NULL AND destination_id IS NOT NULL AND source_id <> destination_id
    ELSE (source_id IS NULL) <> (destination_id IS NULL)
  END);

-- Immutable audit trail
CREATE FUNCTION interdire_modification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Les mouvements de stock sont immuables';
END $$;
CREATE TRIGGER mouvement_immuable BEFORE UPDATE OR DELETE ON "Mouvement"
  FOR EACH ROW EXECUTE FUNCTION interdire_modification();
CREATE TRIGGER mouvement_no_truncate BEFORE TRUNCATE ON "Mouvement"
  FOR EACH STATEMENT EXECUTE FUNCTION interdire_modification();
