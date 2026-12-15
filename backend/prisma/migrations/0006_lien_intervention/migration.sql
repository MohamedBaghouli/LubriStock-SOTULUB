ALTER TABLE "Demande" ADD COLUMN "intervention_id" INTEGER REFERENCES "Intervention"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Demande_intervention_id_idx" ON "Demande"("intervention_id");
CREATE UNIQUE INDEX "Demande_intervention_active" ON "Demande"("intervention_id")
  WHERE "intervention_id" IS NOT NULL AND "statut" NOT IN ('REFUSEE', 'ANNULEE');
