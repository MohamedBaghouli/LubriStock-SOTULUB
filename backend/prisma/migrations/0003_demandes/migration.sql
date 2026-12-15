-- CreateEnum
CREATE TYPE "EtatDemande" AS ENUM ('EN_ATTENTE', 'APPROUVEE', 'PRETE', 'LIVREE', 'REFUSEE', 'ANNULEE');

-- AlterTable
ALTER TABLE "Mouvement" ADD COLUMN     "demande_id" INTEGER;

-- CreateTable
CREATE TABLE "Demande" (
    "id" SERIAL NOT NULL,
    "produit_id" INTEGER NOT NULL,
    "equipement_id" INTEGER NOT NULL,
    "demandeur_id" INTEGER NOT NULL,
    "quantite" DECIMAL(14,3) NOT NULL CHECK ("quantite" > 0),
    "motif" TEXT NOT NULL,
    "statut" "EtatDemande" NOT NULL DEFAULT 'EN_ATTENTE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Demande_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reservation" (
    "demande_id" INTEGER NOT NULL,
    "stock_id" INTEGER NOT NULL,
    "quantite" DECIMAL(14,3) NOT NULL CHECK ("quantite" > 0),

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("demande_id","stock_id")
);

-- CreateTable
CREATE TABLE "ActionDemande" (
    "id" SERIAL NOT NULL,
    "demande_id" INTEGER NOT NULL,
    "auteur_id" INTEGER NOT NULL,
    "statut" "EtatDemande" NOT NULL,
    "commentaire" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActionDemande_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Demande_demandeur_id_id_idx" ON "Demande"("demandeur_id", "id");

-- CreateIndex
CREATE INDEX "Demande_statut_id_idx" ON "Demande"("statut", "id");

-- CreateIndex
CREATE INDEX "Reservation_stock_id_idx" ON "Reservation"("stock_id");

-- CreateIndex
CREATE INDEX "ActionDemande_demande_id_id_idx" ON "ActionDemande"("demande_id", "id");

-- CreateIndex
CREATE INDEX "Mouvement_demande_id_idx" ON "Mouvement"("demande_id");

-- AddForeignKey
ALTER TABLE "Mouvement" ADD CONSTRAINT "Mouvement_demande_id_fkey" FOREIGN KEY ("demande_id") REFERENCES "Demande"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Demande" ADD CONSTRAINT "Demande_produit_id_fkey" FOREIGN KEY ("produit_id") REFERENCES "Produit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Demande" ADD CONSTRAINT "Demande_equipement_id_fkey" FOREIGN KEY ("equipement_id") REFERENCES "Equipement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Demande" ADD CONSTRAINT "Demande_demandeur_id_fkey" FOREIGN KEY ("demandeur_id") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_demande_id_fkey" FOREIGN KEY ("demande_id") REFERENCES "Demande"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_stock_id_fkey" FOREIGN KEY ("stock_id") REFERENCES "Stock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionDemande" ADD CONSTRAINT "ActionDemande_demande_id_fkey" FOREIGN KEY ("demande_id") REFERENCES "Demande"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionDemande" ADD CONSTRAINT "ActionDemande_auteur_id_fkey" FOREIGN KEY ("auteur_id") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
