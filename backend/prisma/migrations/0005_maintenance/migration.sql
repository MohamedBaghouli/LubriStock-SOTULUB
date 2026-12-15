-- CreateEnum
CREATE TYPE "OperationEntretien" AS ENUM ('VIDANGE', 'GRAISSAGE');

-- CreateEnum
CREATE TYPE "EtatEntretien" AS ENUM ('PLANIFIEE', 'REALISEE', 'ANNULEE');

-- AlterTable
ALTER TABLE "Equipement" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "Intervention" (
    "id" SERIAL NOT NULL,
    "equipement_id" INTEGER NOT NULL,
    "produit_id" INTEGER NOT NULL,
    "operation" "OperationEntretien" NOT NULL,
    "quantite" DECIMAL(14,3) NOT NULL CHECK ("quantite" > 0),
    "echeance" DATE NOT NULL,
    "intervalle_jours" INTEGER CHECK ("intervalle_jours" BETWEEN 1 AND 3650),
    "statut" "EtatEntretien" NOT NULL DEFAULT 'PLANIFIEE',
    "createur_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cloture_id" INTEGER,
    "cloture_at" TIMESTAMP(3),
    "commentaire" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Intervention_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Intervention_statut_echeance_idx" ON "Intervention"("statut", "echeance");

CREATE UNIQUE INDEX "Intervention_planifiee_unique" ON "Intervention"("equipement_id","produit_id","operation","echeance")
WHERE "statut" = 'PLANIFIEE';

-- CreateIndex
CREATE INDEX "Intervention_equipement_id_echeance_idx" ON "Intervention"("equipement_id", "echeance");

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_equipement_id_fkey" FOREIGN KEY ("equipement_id") REFERENCES "Equipement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_produit_id_fkey" FOREIGN KEY ("produit_id") REFERENCES "Produit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_createur_id_fkey" FOREIGN KEY ("createur_id") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_cloture_id_fkey" FOREIGN KEY ("cloture_id") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;
