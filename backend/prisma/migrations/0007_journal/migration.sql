BEGIN;
ALTER TABLE "Utilisateur" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0;

-- Identité conservée telle qu'elle était au moment de l'action.
CREATE TABLE "Journal" (
  "id" SERIAL PRIMARY KEY,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acteur_id" INTEGER,
  "acteur" TEXT NOT NULL,
  "role" "Role",
  "domaine" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "cible_id" INTEGER,
  "cible" TEXT NOT NULL,
  "avant" JSONB,
  "apres" JSONB
);
CREATE INDEX "Journal_date_id_idx" ON "Journal" ("date", "id");
CREATE INDEX "Journal_acteur_id_date_idx" ON "Journal" ("acteur_id", "date");
CREATE INDEX "Journal_domaine_date_idx" ON "Journal" ("domaine", "date");

-- L'identité est locale à la transaction. Les imports et le jeu de démonstration
-- hors session utilisateur ne sont pas attribués à un opérateur.
CREATE FUNCTION tracer_operation() RETURNS trigger LANGUAGE plpgsql AS $$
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
    nouveau := jsonb_build_object('nom', NEW.nom, 'role', NEW.role, 'actif', NEW.actif);
    IF TG_OP = 'UPDATE' THEN
      ancien := jsonb_build_object('nom', OLD.nom, 'role', OLD.role, 'actif', OLD.actif);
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

DO $$
DECLARE entite text;
BEGIN
  FOREACH entite IN ARRAY ARRAY['Utilisateur','Produit','Fournisseur','Equipement','Commande','Inventaire','Demande','Intervention','Mouvement']
  LOOP
    EXECUTE format('CREATE TRIGGER journaliser AFTER INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION tracer_operation()', entite);
  END LOOP;
END $$;
CREATE TRIGGER journaliser AFTER UPDATE ON "LigneInventaire" FOR EACH ROW EXECUTE FUNCTION tracer_operation();

CREATE FUNCTION conserver_journal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Le journal est en lecture seule';
END $$;
CREATE TRIGGER lecture_seule BEFORE UPDATE OR DELETE OR TRUNCATE ON "Journal" FOR EACH STATEMENT EXECUTE FUNCTION conserver_journal();
COMMIT;
