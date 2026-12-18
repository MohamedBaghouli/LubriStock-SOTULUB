BEGIN;
ALTER TABLE "Utilisateur" ADD COLUMN "changement_mdp_requis" BOOLEAN NOT NULL DEFAULT true;
CREATE OR REPLACE FUNCTION tracer_operation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  auteur integer := nullif(current_setting('lubri.acteur', true), '')::integer;
  ancien jsonb;
  nouveau jsonb;
  champs text[];
  libelle text;
  operation text := CASE WHEN TG_OP = 'INSERT' THEN 'Création' ELSE 'Modification' END;
BEGIN
  IF auteur IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'Utilisateur' THEN
    nouveau := jsonb_build_object('nom', NEW.nom, 'email', NEW.email, 'role', NEW.role, 'actif', NEW.actif);
    IF TG_OP = 'UPDATE' THEN
      ancien := jsonb_build_object('nom', OLD.nom, 'email', OLD.email, 'role', OLD.role, 'actif', OLD.actif);
      IF OLD.actif <> NEW.actif THEN
        operation := CASE WHEN NEW.actif THEN 'Réactivation' ELSE 'Désactivation' END;
      ELSIF OLD.role <> NEW.role THEN operation := 'Changement de rôle';
      ELSIF OLD.session_version <> NEW.session_version THEN operation := 'Sessions révoquées';
      END IF;
    END IF;
  ELSE
    nouveau := to_jsonb(NEW);
    IF TG_OP = 'UPDATE' THEN ancien := to_jsonb(OLD); END IF;
  END IF;
  libelle := COALESCE(nouveau->>'reference', nouveau->>'code', nouveau->>'nom', nouveau->>'libelle',
    CASE WHEN TG_TABLE_NAME = 'LigneInventaire' THEN 'Inventaire n°' || (nouveau->>'inventaire_id') || ' · stock n°' || (nouveau->>'stock_id')
         WHEN TG_TABLE_NAME = 'Intervention' THEN initcap(nouveau->>'operation') || ' n°' || NEW.id
         ELSE TG_TABLE_NAME || ' n°' || NEW.id END);
  IF TG_TABLE_NAME = 'Mouvement' THEN operation := CASE nouveau->>'type'
    WHEN 'ENTREE' THEN 'Entrée'
    WHEN 'AJUSTEMENT_INVENTAIRE' THEN 'Ajustement d’inventaire'
    ELSE initcap(nouveau->>'type') END;
  ELSIF TG_TABLE_NAME = 'Commande' AND TG_OP = 'UPDATE' THEN operation := 'Annulation';
  ELSIF TG_TABLE_NAME = 'LigneInventaire' THEN operation := 'Comptage';
  ELSIF TG_OP = 'UPDATE' AND ancien->>'statut' IS DISTINCT FROM nouveau->>'statut' THEN
    operation := 'Changement de statut';
  END IF;
  -- Conserver uniquement les données métier modifiées.
  SELECT array_agg(k) INTO champs FROM jsonb_object_keys(nouveau) AS k
    WHERE k NOT IN ('id','version','created_at','vue_par_demandeur')
      AND nouveau->k IS DISTINCT FROM ancien->k AND (ancien IS NOT NULL OR nouveau->k <> 'null'::jsonb);
  IF champs IS NULL AND operation <> 'Sessions révoquées' THEN RETURN NEW; END IF;
  INSERT INTO "Journal" (acteur_id, acteur, role, domaine, action, cible_id, cible, avant, apres)
    SELECT id, nom, role, TG_TABLE_NAME, operation, NEW.id, libelle,
      (SELECT jsonb_object_agg(key,value) FROM jsonb_each(ancien) WHERE key = ANY(champs)),
      (SELECT jsonb_object_agg(key,value) FROM jsonb_each(nouveau) WHERE key = ANY(champs))
    FROM "Utilisateur" WHERE id = auteur;
  RETURN NEW;
END $$;

COMMIT;
