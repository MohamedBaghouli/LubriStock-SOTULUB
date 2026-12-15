BEGIN;
CREATE TABLE "Devis" (
  id SERIAL PRIMARY KEY,
  reference TEXT NOT NULL,
  produit_id INTEGER NOT NULL REFERENCES "Produit"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  fournisseur_id INTEGER NOT NULL REFERENCES "Fournisseur"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  quantite DECIMAL(14,3) NOT NULL CHECK (quantite>0),
  prix_unitaire DECIMAL(12,3) NOT NULL CHECK (prix_unitaire>=0),
  delai_jours INTEGER NOT NULL CHECK (delai_jours BETWEEN 0 AND 3650),
  validite DATE NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  createur_id INTEGER NOT NULL REFERENCES "Utilisateur"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  decision_at TIMESTAMP(3),
  decideur_id INTEGER REFERENCES "Utilisateur"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  motif_refus TEXT,
  CHECK ((decision_at IS NULL) = (decideur_id IS NULL)),
  CHECK (motif_refus IS NULL OR decision_at IS NOT NULL)
);
CREATE UNIQUE INDEX "Devis_fournisseur_id_reference_produit_id_key" ON "Devis"(fournisseur_id,reference,produit_id);
CREATE INDEX "Devis_produit_id_idx" ON "Devis"(produit_id);
-- Ne pas inventer de délai contractuel pour les anciens bons.
ALTER TABLE "Commande" ADD COLUMN livraison_prevue DATE,
  ADD COLUMN devis_id INTEGER REFERENCES "Devis"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Commande_devis_id_key" ON "Commande"(devis_id);
CREATE TRIGGER journaliser AFTER INSERT OR UPDATE ON "Devis" FOR EACH ROW EXECUTE FUNCTION tracer_operation();
COMMIT;
