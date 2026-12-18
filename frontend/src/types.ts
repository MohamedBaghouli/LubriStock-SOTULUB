export type Role = 'ADMIN' | 'GESTIONNAIRE_STOCK' | 'MAGASINIER' | 'MAINTENANCE';
export type User = { id: number; nom: string; role: Role; email: string; changement_mdp_requis: boolean; photo?: string | null };
export type Unite = 'L' | 'KG';
export type Produit = {
  id: number; code: string; designation: string; marque: string; categorie: string; type_base: string;
  type_grade: string; grade: string | null; unite_base: Unite; seuil_alerte: number; stock_securite: number;
  stock_cible: number; prix_unitaire?: number; fds_url: string | null; ft_url: string | null; fds_revision: string | null;
  actif: boolean; fournisseur_id: number | null; fournisseur: string | null; delai_livraison_jours: number | null;
  reserve: number; libre: number; quantite: number; quantite_expiree: number; niveau: 'OK' | 'ALERTE' | 'SECURITE';
};
export type Stock = {
  lot_id: number;
  id: number; numero_lot: string; date_fabrication: string | null; dluo: string | null; jours: number | null;
  statut: 'OK' | 'EXPIRE_BIENTOT' | 'EXPIRE'; produit_id: number; code: string; designation: string; unite: Unite;
  emplacement_id: number; emplacement: string; zone: string; conditionnement: string; vrac: boolean;
  nb_pleins: number; quantite_entamee: number; quantite: number; libre: number; reserve: number; valeur?: number; cout_unitaire?: number;
};
export type References = {
  conditionnements: { id: number; libelle: string; unite_base: Unite; contenance: number; vrac: boolean }[];
  emplacements: { id: number; code: string; depot: string; zone: string; rack: string; capacite: number }[];
  equipements: { id: number; code: string; nom: string; atelier: string }[];
};
export type Mouvement = {
  lot_id:number; fournisseur:string|null; conditionnement:string; dluo:string|null;
  id: number; date: string; reference: string; type: string; produit_id: number; code: string; designation: string;
  unite: Unite; numero_lot: string; quantite: number; source: string | null; destination: string | null;
  equipement: string | null; demandeur: string | null; document_ref: string | null; motif: string | null;
  derogation_fefo: boolean; utilisateur: string; prix_unitaire?: number; commande_id: number | null;
};
export type Commande = {
  archive: boolean;
  livraison_prevue:string|null;retard:number|null;devis:{reference:string}|null;
  id: number; produit_id: number; fournisseur_id: number; created_at: string; quantite: number; prix_unitaire?: number;
  statut: 'OUVERTE' | 'PARTIELLE' | 'LIVREE' | 'ANNULEE'; recu: number; reste: number;
  produit: Pick<Produit, 'code' | 'designation' | 'unite_base'>; fournisseur: { nom: string }; createur: { nom: string };
  receptions: { reference: string; document_ref: string; quantite: string }[];
};
export type Fournisseur = { actif: boolean; id: number; nom: string; contact: string | null; telephone: string | null; email: string | null; adresse: string | null; delai_livraison_jours: number };
export type Groupe = { nom: string; unite: Unite; quantite: number; cout?: number };

export type EtatDemande = 'EN_ATTENTE' | 'APPROUVEE' | 'PRETE' | 'LIVREE' | 'REFUSEE' | 'ANNULEE';
export type Demande = {
  archive: boolean;
  id: number; reference: string; version: number; created_at: string; statut: EtatDemande;
  produit_id: number; equipement_id: number; demandeur_id: number; vue_par_demandeur: boolean; intervention_id: number | null;
  motif: string; quantite: number; demandeur: { nom: string }; bon: string | null;
  produit: Pick<Produit,'code'|'designation'|'unite_base'>;
  equipement: References['equipements'][number];
  lots: {lot: string; emplacement: string; conditionnement: string; dluo: string | null; expire: boolean; quantite: number}[];
  historique: {id: number; statut: EtatDemande; commentaire: string | null; created_at: string; auteur: {nom: string}}[];
};
