BEGIN;
ALTER TABLE "Fournisseur" ADD COLUMN actif boolean NOT NULL DEFAULT true;
ALTER TABLE "Equipement" ADD COLUMN actif boolean NOT NULL DEFAULT true;
CREATE TABLE "Archive" (
  id serial PRIMARY KEY, module text NOT NULL, source_id integer NOT NULL,
  reference text NOT NULL, libelle text NOT NULL, statut text NOT NULL, motif text NOT NULL,
  commentaire text, personne_id integer, acteur_id integer, acteur text, role "Role",
  archivee_le timestamp(3), restauree_le timestamp(3), supprimee_le timestamp(3)
);
CREATE INDEX "Archive_module_source_id_idx" ON "Archive"(module,source_id);
CREATE INDEX "Archive_archivee_le_id_idx" ON "Archive"(archivee_le,id);
-- Une suppression conserve la trace de l'occurrence, même après expiration d'un devis.
CREATE UNIQUE INDEX archive_occurrence ON "Archive"(module,source_id) WHERE restauree_le IS NULL;

-- Seules les informations utiles au registre sont projetées. Aucune copie des comptes complets.
CREATE VIEW sources_archives AS
 SELECT 'Utilisateur'::text module, id source_id, 'USR-'||id reference, nom libelle,
   'DESACTIVE'::text statut, NULL::int personne_id, NULL::int auteur, NULL::timestamp date_source
 FROM "Utilisateur" WHERE NOT actif
 UNION ALL SELECT 'Produit',id,code,designation,'DESACTIVE',NULL,NULL,NULL FROM "Produit" WHERE NOT actif
 UNION ALL SELECT 'Fournisseur',id,'FR-'||id,nom,'DESACTIVE',NULL,NULL,NULL FROM "Fournisseur" WHERE NOT actif
 UNION ALL SELECT 'Equipement',id,code,nom,'DESACTIVE',NULL,NULL,NULL FROM "Equipement" WHERE NOT actif
 UNION ALL SELECT 'Inventaire',id,'INV-'||id,libelle,statut::text,NULL,NULL,NULL
 FROM "Inventaire" WHERE statut IN ('ANNULE','VALIDE')
 UNION ALL SELECT 'Intervention',i.id,'INT-'||i.id,e.nom||' · '||i.operation::text,i.statut::text,NULL,i.cloture_id,i.cloture_at
 FROM "Intervention" i JOIN "Equipement" e ON e.id=i.equipement_id WHERE i.statut IN ('ANNULEE','REALISEE')
 UNION ALL SELECT 'Demande',d.id,'DEM-'||to_char(d.created_at + interval '1 hour','YYYY')||'-'||lpad(d.id::text,greatest(6,length(d.id::text)),'0'),
   p.designation,d.statut::text,d.demandeur_id,h.auteur_id,h.created_at
 FROM "Demande" d JOIN "Produit" p ON p.id=d.produit_id
 LEFT JOIN LATERAL (SELECT auteur_id,created_at FROM "ActionDemande" WHERE demande_id=d.id AND statut=d.statut ORDER BY id DESC LIMIT 1) h ON true
 WHERE d.statut IN ('ANNULEE','REFUSEE','LIVREE')
 UNION ALL SELECT 'Commande',c.id,'BC-'||c.id,f.nom||' · '||p.code,
   CASE WHEN c.annule_at IS NULL THEN 'LIVREE' ELSE 'ANNULEE' END,NULL,c.annule_par,c.annule_at
 FROM "Commande" c JOIN "Fournisseur" f ON f.id=c.fournisseur_id JOIN "Produit" p ON p.id=c.produit_id
 WHERE c.annule_at IS NOT NULL OR c.quantite=(SELECT sum(quantite) FROM "Mouvement" WHERE commande_id=c.id)
 UNION ALL SELECT 'Devis',d.id,d.reference,f.nom||' · '||p.code,
   CASE WHEN d.motif_refus IS NOT NULL THEN 'REFUSE' WHEN d.decision_at IS NULL THEN 'EXPIRE' ELSE 'ACCEPTE' END,
   NULL,d.decideur_id,COALESCE(d.decision_at,(d.validite+1)::timestamp - interval '1 hour')
 FROM "Devis" d JOIN "Fournisseur" f ON f.id=d.fournisseur_id JOIN "Produit" p ON p.id=d.produit_id
 WHERE d.decision_at IS NOT NULL OR d.validite < (now() AT TIME ZONE 'Africa/Tunis')::date;

CREATE FUNCTION classer_archive() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  auteur_id_courant int := nullif(current_setting('lubri.acteur',true),'')::int;
  raison text := nullif(current_setting('lubri.motif_archive',true),'');
BEGIN
  IF TG_ARGV[0]='actif' THEN
   IF NEW.actif THEN
    UPDATE "Archive" SET restauree_le=now() AT TIME ZONE 'UTC'
      WHERE module=TG_TABLE_NAME AND source_id=NEW.id AND restauree_le IS NULL;
    RETURN NEW;
   END IF;
  END IF;
  INSERT INTO "Archive"(module,source_id,reference,libelle,statut,motif,commentaire,personne_id,acteur_id,acteur,role,archivee_le)
  SELECT s.module,s.source_id,s.reference,s.libelle,s.statut,
    CASE WHEN raison IS NULL THEN s.statut ELSE 'MANUEL' END,raison,s.personne_id,u.id,u.nom,u.role,now() AT TIME ZONE 'UTC'
  FROM sources_archives s LEFT JOIN "Utilisateur" u ON u.id=auteur_id_courant
  WHERE s.module=TG_TABLE_NAME AND s.source_id=NEW.id AND s.statut IN ('DESACTIVE','ANNULE','ANNULEE','REFUSE','REFUSEE')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Utilisateur','Produit','Fournisseur','Equipement'] LOOP
    EXECUTE format('CREATE TRIGGER archive_etat AFTER UPDATE OF actif ON %I FOR EACH ROW WHEN (OLD.actif IS DISTINCT FROM NEW.actif) EXECUTE FUNCTION classer_archive(''actif'')',t);
    EXECUTE format('CREATE TRIGGER archive_initiale AFTER INSERT ON %I FOR EACH ROW WHEN (NOT NEW.actif) EXECUTE FUNCTION classer_archive(''actif'')',t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['Inventaire','Intervention','Demande'] LOOP
    EXECUTE format('CREATE TRIGGER archive_etat AFTER UPDATE OF statut ON %I FOR EACH ROW WHEN (OLD.statut IS DISTINCT FROM NEW.statut) EXECUTE FUNCTION classer_archive(''statut'')',t);
  END LOOP;
END $$;
CREATE TRIGGER archive_etat AFTER UPDATE OF annule_at ON "Commande" FOR EACH ROW WHEN (NEW.annule_at IS NOT NULL) EXECUTE FUNCTION classer_archive('annulation');
CREATE TRIGGER archive_etat AFTER UPDATE OF motif_refus ON "Devis" FOR EACH ROW WHEN (NEW.motif_refus IS NOT NULL) EXECUTE FUNCTION classer_archive('refus');

INSERT INTO "Archive"(module,source_id,reference,libelle,statut,motif,personne_id,acteur_id,acteur,role,archivee_le)
SELECT s.module,s.source_id,s.reference,s.libelle,s.statut,s.statut,s.personne_id,coalesce(s.auteur,j.acteur_id),
  coalesce(j.acteur,u.nom),j.role,coalesce(s.date_source,j.date)
FROM sources_archives s LEFT JOIN "Utilisateur" u ON u.id=s.auteur
LEFT JOIN LATERAL (SELECT acteur_id,acteur,role,date FROM "Journal"
 WHERE domaine=s.module AND cible_id=s.source_id AND
 ((s.statut='DESACTIVE' AND apres->>'actif'='false') OR apres->>'statut'=s.statut OR
 (s.module='Commande' AND action='Annulation') OR (s.module='Devis' AND apres->>'motif_refus' IS NOT NULL))
 ORDER BY id DESC LIMIT 1) j ON true
WHERE s.statut IN ('DESACTIVE','ANNULE','ANNULEE','REFUSE','REFUSEE','EXPIRE');

-- La reprise historique ci-dessus ne génère pas de nouvelles actions dans le journal.
CREATE FUNCTION tracer_classement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "Journal"(acteur_id,acteur,role,domaine,action,cible_id,cible,apres)
  VALUES (NEW.acteur_id,coalesce(NEW.acteur,'Système'),NEW.role,NEW.module,'Archivage',NEW.source_id,NEW.reference,
    jsonb_build_object('motif',NEW.motif));
  RETURN NEW;
END $$;
CREATE TRIGGER tracer_classement AFTER INSERT ON "Archive" FOR EACH ROW
  WHEN (NEW.motif <> 'MANUEL') EXECUTE FUNCTION tracer_classement();

CREATE VIEW registre_archives AS
 SELECT id,module,source_id,reference,libelle,statut,motif,
   coalesce(commentaire, CASE module
     WHEN 'Devis' THEN (SELECT d.motif_refus FROM "Devis" d WHERE d.id=a.source_id)
     WHEN 'Intervention' THEN (SELECT i.commentaire FROM "Intervention" i WHERE i.id=a.source_id)
     WHEN 'Demande' THEN (SELECT h.commentaire FROM "ActionDemande" h
       WHERE h.demande_id=a.source_id AND h.statut::text=a.statut ORDER BY h.id DESC LIMIT 1)
   END) commentaire, personne_id,acteur_id,acteur,role,archivee_le,
   NULL::text destinataire, NULL::text categorie
 FROM "Archive" a WHERE restauree_le IS NULL AND supprimee_le IS NULL
 UNION ALL
 SELECT n.id,'Notification',n.source_id,'NOT-'||n.id,n.titre,n.motif::text,n.motif::text,n.message,
   n.destinataire_id,CASE WHEN n.motif='MASQUEE' THEN u.id END,CASE WHEN n.motif='MASQUEE' THEN u.nom END,
   n.role,n.archivee_le,u.nom,n.categorie::text
 FROM "NotificationArchive" n JOIN "Utilisateur" u ON u.id=n.destinataire_id;
COMMIT;
