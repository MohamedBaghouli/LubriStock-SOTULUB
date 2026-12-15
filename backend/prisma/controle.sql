-- Requête de contrôle en lecture seule. Une base cohérente ne renvoie aucune ligne.
-- Compatible avec le schéma initial et le schéma après migration.
WITH physique AS (
  SELECT s.lot_id, s.emplacement_id, s.conditionnement_id,
         s.nb_pleins * c.contenance + s.quantite_entamee AS quantite
  FROM "Stock" s JOIN "Conditionnement" c ON c.id = s.conditionnement_id
), journal AS (
  SELECT lot_id, emplacement_id, conditionnement_id, SUM(q) AS quantite
  FROM (
    SELECT lot_id, source_id AS emplacement_id, conditionnement_id, -quantite AS q
    FROM "Mouvement" WHERE source_id IS NOT NULL
    UNION ALL
    SELECT lot_id, destination_id, conditionnement_id, quantite
    FROM "Mouvement" WHERE destination_id IS NOT NULL
  ) m GROUP BY lot_id, emplacement_id, conditionnement_id
), valeur AS (
  SELECT lot_id, SUM(CASE WHEN source_id IS NULL THEN 1 WHEN destination_id IS NULL THEN -1 ELSE 0 END
                        * quantite * prix_unitaire) AS montant
  FROM "Mouvement" GROUP BY lot_id
), anomalies AS (
  SELECT 'Solde physique / journal' AS controle,
         CONCAT('Lot ', lot_id, ', emplacement ', emplacement_id, ', conditionnement ', conditionnement_id) AS objet,
         COALESCE(p.quantite,0) - COALESCE(j.quantite,0) AS ecart
  FROM physique p FULL JOIN journal j USING (lot_id, emplacement_id, conditionnement_id)
  UNION ALL
  SELECT 'Capacité dépassée', e.code, GREATEST(SUM(p.quantite) - e.capacite, 0)
  FROM physique p JOIN "Emplacement" e ON p.emplacement_id = e.id GROUP BY e.id
  UNION ALL
  SELECT 'Unité de conditionnement', CONCAT('Lot ', l.id), 1
  FROM physique s JOIN "Lot" l ON l.id=s.lot_id JOIN "Produit" p ON p.id=l.produit_id
  JOIN "Conditionnement" c ON c.id=s.conditionnement_id
  WHERE c.unite_base <> p.unite_base
  UNION ALL
  SELECT 'Valorisation (TND)', CONCAT('Lot ', l.id),
         ROUND(SUM(s.quantite) * l.prix_unitaire - v.montant, 3)
  FROM physique s JOIN "Lot" l ON l.id=s.lot_id JOIN valeur v ON v.lot_id=l.id GROUP BY l.id,v.montant
)
SELECT controle, objet, ecart FROM anomalies WHERE ecart <> 0 ORDER BY controle, objet;
