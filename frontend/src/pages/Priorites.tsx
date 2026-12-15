import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  ArrowLeftRight,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  PackageCheck,
  Plus,
  RefreshCw,
  Truck,
  Users,
  Wrench,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { Indicateurs, type Indicateur } from '../components/Indicateurs';
import { Carte, Erreur } from '../components/ui';
import { dinars, libelle, qte, useApi } from '../lib';
import type { Role, User, Unite, EtatDemande } from '../types';
import './dashboard.css';
import './priorites.css';

type FileDemandes = {
  attente: number;
  approuvees: number;
  pretes: number;
  lignes: {
    reference: string;
    statut: EtatDemande;
    produit: string;
    quantite: number;
    unite: Unite;
    equipement: string;
    demandeur: string;
  }[];
};
type Livraisons = {
  total: number;
  lignes: { id: number; produit: string; unite: Unite; fournisseur: string; reste: number }[];
};
type Ligne = {
  id: number;
  reference: string;
  type: string;
  created_at: string;
  quantite: number;
  produit: { designation: string; unite_base: Unite };
  utilisateur: { nom: string };
};
type Machine = { code: string; nom: string; atelier: string };
type Planning = {
  retards: number;
  prochaines: number;
  equipements: Machine[];
  lignes: {
    id: number;
    operation: string;
    echeance: string;
    retard: boolean;
    equipement: Machine;
    produit: { code: string };
  }[];
};
type Alertes = {
  total: number;
  lignes: {
    id: number;
    designation: string;
    unite_base: Unite;
    quantite: number;
    libre: number;
    niveau: string;
    seuil_alerte: number;
  }[];
};
type Comptes = { role: Role; _count: number }[];
type Donnees = { demandes: FileDemandes } & (
  | { role: 'ADMIN'; comptages: number; comptes: Comptes; valeur: number; mouvements: Ligne[] }
  | { role: 'MAGASINIER'; comptages: number; commandes: Livraisons; mouvements: Ligne[] }
  | { role: 'GESTIONNAIRE_STOCK'; comptages: number; commandes: Livraisons; alertes: Alertes }
  | { role: 'MAINTENANCE'; entretien: Planning }
);
const liens = {
  attente: '#/demandes?etat=EN_ATTENTE',
  approuvees: '#/demandes?etat=APPROUVEE',
  pretes: '#/demandes?etat=PRETE',
  commandes: '#/fournisseurs/commandes',
  inventaires: '#/inventaire?etat=SOUMIS',
  comptes: '#/utilisateurs?actifs=1',
};
const titres: Record<Role, string> = {
  ADMIN: 'Administration · Activité du dépôt',
  GESTIONNAIRE_STOCK: 'Gestion de stock · Validations et approvisionnement',
  MAGASINIER: 'Magasin · Préparations, remises et réceptions',
  MAINTENANCE: 'Maintenance · Mes demandes et planning de l’usine',
};
function indicateurs(d: Donnees): Indicateur[] {
  const file = d.demandes;
  const attente = {
    label: 'Demandes à examiner',
    valeur: file.attente,
    legende: 'En attente de décision',
    href: liens.attente,
  };
  if (d.role === 'MAINTENANCE')
    return [
      { label: 'À retirer', valeur: file.pretes, legende: 'Demandes prêtes', href: liens.pretes },
      { label: 'Mes demandes', valeur: file.attente, legende: 'En attente de décision', href: liens.attente },
      {
        label: 'Retards',
        valeur: d.entretien.retards,
        legende: 'Interventions échues',
        href: '#/maintenance/retard',
      },
      {
        label: 'Interventions prévues',
        valeur: d.entretien.prochaines,
        legende: 'Aujourd’hui à J+7',
        href: '#/maintenance/semaine',
      },
    ];
  const validation = {
    label: 'Inventaires à valider',
    valeur: d.comptages,
    legende: 'Feuilles soumises',
    href: liens.inventaires,
  };
  if (d.role === 'ADMIN')
    return [
      {
        label: 'Valeur du stock',
        valeur: dinars(d.valeur),
        legende: 'Coût moyen pondéré',
        href: '#/rapports/valeur',
      },
      attente,
      validation,
      {
        label: 'Comptes actifs',
        valeur: d.comptes.reduce((n, r) => n + r._count, 0),
        legende: 'Tous les rôles',
        href: liens.comptes,
      },
    ];
  const commandes = {
    label: 'Commandes ouvertes',
    valeur: d.commandes.total,
    legende: 'Solde à réceptionner',
    href: liens.commandes,
  };
  if (d.role === 'MAGASINIER')
    return [
      { label: 'À préparer', valeur: file.approuvees, legende: 'Demandes approuvées', href: liens.approuvees },
      { label: 'À remettre', valeur: file.pretes, legende: 'Demandes prêtes', href: liens.pretes },
      commandes,
      {
        label: 'Comptages en cours',
        valeur: d.comptages,
        legende: 'Feuilles en brouillon',
        href: '#/inventaire?etat=BROUILLON',
      },
    ];
  return [
    attente,
    validation,
    {
      label: 'Produits en alerte',
      valeur: d.alertes.total,
      legende: 'Au seuil ou en dessous',
      href: '#/catalogue?etat=SEUIL',
    },
    commandes,
  ];
}
function Acces({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="lien" href={href}>
      {children}
      <ArrowRight size={15} />
    </a>
  );
}
function LignePriorite({
  icone: Icon,
  href,
  titre,
  detail,
  valeur,
  ton,
}: {
  icone: LucideIcon;
  href: string;
  titre: string;
  detail: string;
  valeur?: string;
  ton?: 'attention' | 'critique';
}) {
  return (
    <a className="ligne-priorite" data-ton={ton} href={href}>
      <span className="symbole">
        <Icon size={18} />
      </span>
      <span className="objet">
        <b>{titre}</b>
        <small>{detail}</small>
      </span>
      {valeur && <strong>{valeur}</strong>}
      <ChevronRight size={16} />
    </a>
  );
}
function Rien({ texte, href, lien }: { texte: string; href: string; lien: string }) {
  return (
    <div className="file-vide">
      <CheckCircle2 size={24} />
      <p>{texte}</p>
      <Acces href={href}>{lien}</Acces>
    </div>
  );
}
const statut: Record<EtatDemande, string> = {
  EN_ATTENTE: 'En attente',
  APPROUVEE: 'Approuvée',
  PRETE: 'À retirer',
  ANNULEE: 'Annulée',
  REFUSEE: 'Refusée',
  LIVREE: 'Remise',
};
function Demandes({ d }: { d: Donnees }) {
  const perso = d.role === 'MAINTENANCE';
  const magasin = d.role === 'MAGASINIER';
  const titre = perso ? 'Mes dernières demandes' : magasin ? 'Préparations et remises' : 'Demandes à examiner';
  return (
    <Carte titre={titre} actions={<Acces href="#/demandes">Toutes les demandes</Acces>}>
      {d.demandes.lignes.length ? (
        d.demandes.lignes.map((l) => (
          <LignePriorite
            key={l.reference}
            icone={l.statut === 'PRETE' ? PackageCheck : ClipboardList}
            titre={l.produit + ' · ' + qte(l.quantite, l.unite)}
            detail={[l.reference, l.equipement, ...(perso ? [] : [l.demandeur])].join(' · ')}
            valeur={
              magasin ? (l.statut === 'PRETE' ? 'Remettre' : 'Préparer') : perso ? statut[l.statut] : 'Examiner'
            }
            href={'#/demandes?ref=' + encodeURIComponent(l.reference)}
          />
        ))
      ) : perso ? (
        <Rien
          texte="Vous n’avez pas encore envoyé de demande."
          href="#/demandes/nouvelle"
          lien="Créer une demande"
        />
      ) : (
        <Rien
          texte={magasin ? 'Aucune préparation ni remise en attente.' : 'Toutes les demandes ont été examinées.'}
          href="#/demandes"
          lien="Consulter l’historique"
        />
      )}
    </Carte>
  );
}
function Commandes({ bons }: { bons: Livraisons }) {
  return (
    <Carte titre="Réceptions attendues" actions={<Acces href={liens.commandes}>Commandes</Acces>}>
      {bons.lignes.length ? (
        bons.lignes.map((c) => (
          <LignePriorite
            key={c.id}
            icone={Truck}
            titre={c.produit}
            detail={'BC-' + c.id + ' · ' + c.fournisseur}
            valeur={qte(c.reste, c.unite)}
            href={'#/mouvements/reception/' + c.id}
          />
        ))
      ) : (
        <Rien texte="Aucune livraison en attente." href="#/fournisseurs" lien="Voir les besoins" />
      )}
    </Carte>
  );
}
function Entretien({ planning: p }: { planning: Planning }) {
  return (
    <Carte titre="Prochaines interventions" actions={<Acces href="#/maintenance">Planning</Acces>}>
      {p.lignes.length ? (
        p.lignes.map((i) => (
          <LignePriorite
            key={i.id}
            icone={i.retard ? Clock3 : CalendarDays}
            titre={libelle(i.operation) + ' · ' + i.equipement.nom}
            detail={i.equipement.code + ' · ' + i.equipement.atelier + ' · ' + i.produit.code}
            href={'#/maintenance?intervention=' + i.id}
            ton={i.retard ? 'critique' : undefined}
            valeur={
              (i.retard ? 'Retard · ' : '') + new Date(i.echeance).toLocaleDateString('fr-FR', { timeZone: 'UTC' })
            }
          />
        ))
      ) : (
        <Rien texte="Aucune intervention planifiée." href="#/maintenance" lien="Planifier un entretien" />
      )}
    </Carte>
  );
}
function Machines({ liste }: { liste: Machine[] }) {
  return (
    <Carte titre="Équipements de l’usine" actions={<Acces href="#/maintenance/equipements">Parc complet</Acces>}>
      {liste.length ? (
        liste.map((e) => (
          <LignePriorite
            key={e.code}
            icone={Wrench}
            titre={e.nom}
            detail={e.atelier}
            valeur={e.code}
            href={'#/maintenance/equipements?machine=' + encodeURIComponent(e.code)}
          />
        ))
      ) : (
        <Rien texte="Aucun équipement enregistré." href="#/maintenance/equipements" lien="Ajouter un équipement" />
      )}
    </Carte>
  );
}
function Stocks({ alertes }: { alertes: Alertes }) {
  return (
    <Carte titre="Stocks à surveiller" actions={<Acces href="#/fournisseurs">Approvisionner</Acces>}>
      {alertes.lignes.length ? (
        alertes.lignes.map((p) => (
          <LignePriorite
            key={p.id}
            icone={Boxes}
            titre={p.designation}
            detail={'Seuil ' + qte(p.seuil_alerte, p.unite_base) + ' · Libre ' + qte(p.libre, p.unite_base)}
            valeur={qte(p.quantite, p.unite_base)}
            ton={p.niveau === 'SECURITE' ? 'critique' : 'attention'}
            href={'#/catalogue?produit=' + p.id}
          />
        ))
      ) : (
        <Rien
          texte="Tous les produits actifs dépassent leur seuil d’alerte."
          href="#/catalogue"
          lien="Catalogue"
        />
      )}
    </Carte>
  );
}
function Journal({ lignes }: { lignes: Ligne[] }) {
  return (
    <Carte titre="Derniers mouvements" actions={<Acces href="#/mouvements">Journal</Acces>}>
      {lignes.length ? (
        lignes.map((l) => (
          <LignePriorite
            key={l.id}
            icone={l.type === 'ENTREE' ? ArrowDownLeft : l.type === 'SORTIE' ? ArrowUpRight : ArrowLeftRight}
            titre={l.produit.designation}
            detail={[
              l.reference,
              new Date(l.created_at).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' }),
              l.utilisateur.nom,
            ].join(' · ')}
            valeur={
              (l.reference.startsWith('RB-') ? 'Rebut' : libelle(l.type)) +
              ' · ' +
              qte(l.quantite, l.produit.unite_base)
            }
            href={'#/mouvements?ref=' + encodeURIComponent(l.reference)}
          />
        ))
      ) : (
        <Rien texte="Aucun mouvement enregistré." href="#/mouvements" lien="Journal" />
      )}
    </Carte>
  );
}
const roles: Role[] = ['ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER', 'MAINTENANCE'];
function Utilisateurs({ comptes }: { comptes: Comptes }) {
  const total = comptes.reduce((n, r) => n + r._count, 0);
  return (
    <Carte titre="Comptes actifs par rôle" actions={<Acces href="#/utilisateurs">Gérer</Acces>}>
      <div className="profils-actifs">
        {roles.map((role) => {
          const n = comptes.find((c) => c.role === role)?._count ?? 0;
          return (
            <a key={role} href={liens.comptes + '&role=' + role}>
              <span>{libelle(role)}</span>
              <b>{n}</b>
              <span className="piste">
                <i style={{ width: (100 * n) / Math.max(1, total) + '%' }} />
              </span>
            </a>
          );
        })}
      </div>
    </Carte>
  );
}
const raccourcis: Record<Role, [string, string, LucideIcon][]> = {
  ADMIN: [
    ['Utilisateurs', '#/utilisateurs', Users],
    ['Réception', '#/mouvements/reception', ArrowDownLeft],
  ],
  MAINTENANCE: [
    ['Nouvelle demande', '#/demandes/nouvelle', Plus],
    ['Planning', '#/maintenance', CalendarDays],
  ],
  MAGASINIER: [
    ['Réception', '#/mouvements/reception', ArrowDownLeft],
    ['Sortie', '#/mouvements/sortie', ArrowUpRight],
  ],
  GESTIONNAIRE_STOCK: [
    ['Approvisionner', '#/fournisseurs', Truck],
    ['Inventaires', '#/inventaire', ClipboardList],
  ],
};
export default function Priorites({ user }: { user: User }) {
  const { data: d, erreur, recharger } = useApi<Donnees>('/dashboard/priorites');
  const [maj, actualiser] = useState('');
  useEffect(() => {
    if (d)
      actualiser(
        new Date().toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' }),
      );
  }, [d]);
  useEffect(() => {
    const relire = () => {
      if (!document.hidden) recharger();
    };
    const timer = window.setInterval(relire, 60000);
    window.addEventListener('focus', relire);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', relire);
    };
  }, [recharger]);
  return (
    <div className="dashboard priorites">
      <header className="page-head">
        <section>
          <h1>Tableau de bord</h1>
          <p>{titres[user.role]}</p>
        </section>
        <nav className="flex flex-wrap items-center no-print" aria-label="Raccourcis du tableau de bord">
          {raccourcis[user.role].map(([texte, href, Icon], i) => (
            <a key={texte} className={i ? 'btn btn-2' : 'btn'} href={href}>
              <Icon size={17} />
              {texte}
            </a>
          ))}
          <a className="btn btn-2" href="#/?vue=stock">
            <Warehouse size={17} />
            Vue du stock
          </a>
          <button
            type="button"
            className="btn btn-2 outil"
            aria-label="Actualiser les indicateurs"
            title="Actualiser"
            onClick={() => {
              recharger();
              window.dispatchEvent(new Event('stock-modifie'));
            }}
          >
            <RefreshCw size={16} />
          </button>
        </nav>
      </header>
      <Erreur message={erreur} />
      {!d && !erreur && <p role="status">Chargement des indicateurs…</p>}
      {d && (
        <>
          <Indicateurs kpis={indicateurs(d)} />
          <div className="files-metier">
            {d.role === 'ADMIN' && (
              <>
                <Journal lignes={d.mouvements} />
                <Utilisateurs comptes={d.comptes} />
                <Demandes d={d} />
              </>
            )}
            {d.role === 'MAINTENANCE' && (
              <>
                <Entretien planning={d.entretien} />
                <Demandes d={d} />
                <Machines liste={d.entretien.equipements} />
              </>
            )}
            {d.role === 'MAGASINIER' && (
              <>
                <Demandes d={d} />
                <Commandes bons={d.commandes} />
                <Journal lignes={d.mouvements} />
              </>
            )}
            {d.role === 'GESTIONNAIRE_STOCK' && (
              <>
                <Demandes d={d} />
                <Stocks alertes={d.alertes} />
                <Commandes bons={d.commandes} />
              </>
            )}
          </div>
          {maj && <small className="heure-maj">Dernière actualisation à {maj} · Heure de Tunis</small>}
        </>
      )}
    </div>
  );
}
