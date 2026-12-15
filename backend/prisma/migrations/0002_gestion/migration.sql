BEGIN;
ALTER TABLE "Stock" ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "LigneInventaire" ADD COLUMN version_stock INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT comptes_non_negatifs CHECK (compte_pleins >= 0 AND compte_entame >= 0);

CREATE FUNCTION version_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.nb_pleins, NEW.quantite_entamee) IS DISTINCT FROM (OLD.nb_pleins, OLD.quantite_entamee) THEN
    NEW.version := OLD.version + 1;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER version_stock BEFORE UPDATE ON "Stock" FOR EACH ROW EXECUTE FUNCTION version_stock();

ALTER TABLE "Lot" ALTER COLUMN prix_unitaire TYPE DECIMAL(21,12),
  ADD CONSTRAINT prix_lot_positif CHECK (prix_unitaire >= 0);
CREATE TABLE "Commande" (
  id SERIAL PRIMARY KEY,
  produit_id INTEGER NOT NULL REFERENCES "Produit"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  fournisseur_id INTEGER NOT NULL REFERENCES "Fournisseur"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  quantite DECIMAL(14,3) NOT NULL CHECK (quantite > 0),
  prix_unitaire DECIMAL(12,3) NOT NULL CHECK (prix_unitaire >= 0),
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  createur_id INTEGER NOT NULL REFERENCES "Utilisateur"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  annule_at TIMESTAMP(3),
  annule_par INTEGER REFERENCES "Utilisateur"(id) ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "Commande_produit_id_idx" ON "Commande"(produit_id);
ALTER TABLE "Mouvement" ALTER COLUMN prix_unitaire TYPE DECIMAL(21,12),
  ADD COLUMN commande_id INTEGER REFERENCES "Commande"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT commande_entree CHECK (commande_id IS NULL OR type = 'ENTREE'),
  ADD CONSTRAINT prix_mouvement_positif CHECK (prix_unitaire >= 0);
CREATE INDEX "Mouvement_commande_id_idx" ON "Mouvement"(commande_id);
CREATE INDEX "Mouvement_type_document_ref_idx" ON "Mouvement"(type, document_ref);
COMMIT;
