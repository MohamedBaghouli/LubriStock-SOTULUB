-- Lecture seule après migration. Chaque ligne indique une incohérence à examiner.
WITH actifs AS (
  SELECT r.stock_id, SUM(r.quantite) AS reserve
  FROM "Reservation" r JOIN "Demande" d ON d.id=r.demande_id
  WHERE d.statut IN ('APPROUVEE','PRETE') GROUP BY r.stock_id
), constats AS (
  SELECT 'Stock sur-réservé' AS controle, s.id AS objet
  FROM actifs a JOIN "Stock" s ON s.id=a.stock_id
  JOIN "Conditionnement" c ON c.id=s.conditionnement_id
  WHERE a.reserve > s.nb_pleins*c.contenance+s.quantite_entamee
  UNION ALL
  SELECT 'Réservation incomplète ou produit différent', d.id
  FROM "Demande" d LEFT JOIN "Reservation" r ON r.demande_id=d.id
  LEFT JOIN "Stock" s ON s.id=r.stock_id LEFT JOIN "Lot" l ON l.id=s.lot_id
  WHERE d.statut IN ('APPROUVEE','PRETE','LIVREE') GROUP BY d.id
  HAVING COALESCE(SUM(r.quantite),0)<>d.quantite OR BOOL_OR(l.produit_id<>d.produit_id)
  UNION ALL
  SELECT 'Remise et bon de sortie', d.id
  FROM "Demande" d LEFT JOIN "Mouvement" m ON m.demande_id=d.id GROUP BY d.id
  HAVING COALESCE(SUM(m.quantite),0)<>CASE WHEN d.statut='LIVREE' THEN d.quantite ELSE 0 END
     OR COUNT(DISTINCT m.reference)>1 OR BOOL_OR(m.type<>'SORTIE' OR m.produit_id<>d.produit_id
        OR m.equipement_id IS DISTINCT FROM d.equipement_id) FILTER (WHERE m.id IS NOT NULL)
  UNION ALL
  SELECT 'Historique de la demande', d.id FROM "Demande" d
  WHERE d.statut IS DISTINCT FROM (
    SELECT h.statut FROM "ActionDemande" h WHERE h.demande_id=d.id ORDER BY h.id DESC LIMIT 1
  )
  UNION ALL
  SELECT 'Intervention et demande', d.id FROM "Demande" d
  JOIN "Intervention" i ON i.id=d.intervention_id
  WHERE i.produit_id<>d.produit_id OR i.equipement_id<>d.equipement_id
  UNION ALL
  SELECT 'Réception et commande', c.id FROM "Commande" c
  JOIN "Mouvement" m ON m.commande_id=c.id JOIN "Lot" l ON l.id=m.lot_id GROUP BY c.id
  HAVING SUM(m.quantite)>c.quantite OR BOOL_OR(m.type<>'ENTREE' OR m.produit_id<>c.produit_id
    OR l.fournisseur_id IS DISTINCT FROM c.fournisseur_id)
  UNION ALL
  SELECT 'Devis et commande', c.id FROM "Commande" c JOIN "Devis" d ON d.id=c.devis_id
  WHERE d.decision_at IS NULL OR d.motif_refus IS NOT NULL OR d.produit_id<>c.produit_id
    OR d.fournisseur_id<>c.fournisseur_id OR d.quantite<>c.quantite OR d.prix_unitaire<>c.prix_unitaire
)
SELECT * FROM constats ORDER BY controle, objet;
