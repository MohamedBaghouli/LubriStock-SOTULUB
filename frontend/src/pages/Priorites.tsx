import { tr, locale } from '../i18';
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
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
import { AttenteCourbe, ChargementDashboard } from '../components/ChargementDashboard';
import type { Cout } from '../components/GraphiquesCouts';
import { Carte, Erreur } from '../components/ui';
import { dinars, libelle, qte, useApi } from '../lib';
import type { Role, User, Unite, EtatDemande } from '../types';
import './dashboard.css';
import './priorites.css';

const Courbe = lazy(() => import('../components/GraphiquesCouts'));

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
  retards: number;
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
type Donnees = { demandes: FileDemandes; couts?: Cout[] } & (
  | { role: 'ADMIN'; totalComptes: number; alertes: number; connexions: { id:number; acteur:string; acteur_id:number | null; date:string }[]; comptages: number; comptes: Comptes; valeur: number; mouvements: Ligne[] }
  | { role: 'MAGASINIER'; ruptures: number; alertes: number; echeances: number; receptions: number; sorties: number; comptages: number; commandes: Livraisons; mouvements: Ligne[] }
  | { role: 'GESTIONNAIRE_STOCK'; valeur: number; ruptures: number; comptages: number; commandes: Livraisons; alertes: Alertes }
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
function indicateurs(d: Donnees, risques: number | undefined, indisponible: boolean): Indicateur[] {
  const file = d.demandes;
  const attente = {
    label: tr(d.role === 'ADMIN' ? 'Demandes en attente' : 'Demandes à examiner'),
    valeur: file.attente,
    legende: tr('En attente de décision'),
    href: liens.attente,
  };
  if (d.role === 'MAINTENANCE')
    return [
      { label: tr('À retirer'), valeur: file.pretes, legende: tr('Demandes prêtes'), href: liens.pretes },
      { label: tr('Mes demandes'), valeur: file.attente, legende: tr('En attente de décision'), href: liens.attente },
      {
        label: tr('Retards'),
        valeur: d.entretien.retards,
        legende: tr('Interventions échues'),
        href: '#/maintenance/retard',
      },
      {
        label: tr('Interventions prévues'),
        valeur: d.entretien.prochaines,
        legende: tr('Aujourd’hui à J+7'),
        href: '#/maintenance/semaine',
      },
    ];
  const validation = {
    label: tr('Inventaires à valider'),
    valeur: d.comptages,
    legende: tr('Feuilles soumises'),
    href: liens.inventaires,
  };
  const seuil = { label: tr('Produits en alerte'), valeur: typeof d.alertes === 'number' ? d.alertes : d.alertes.total,
    legende: tr('Au seuil ou en dessous'), href: '#/catalogue?etat=SEUIL' };
  if (d.role === 'ADMIN') {
    const actifs = d.comptes.reduce((n, r) => n + r._count, 0);
    return [
      {
        label: tr('Valeur du stock'),
        valeur: dinars(d.valeur),
        legende: tr('Coût moyen pondéré'),
        href: '#/rapports/valeur',
      },
      attente,
      validation,
      { label: tr('Comptes actifs'), valeur: actifs, legende: tr('Tous les rôles'), href: liens.comptes },
      { label: tr('Utilisateurs'), valeur: d.totalComptes, legende: tr('Tous les comptes'), href: '#/utilisateurs' },
      { label: tr('Comptes désactivés'), valeur: d.totalComptes - actifs, legende: tr('Archives'), href: '#/archives?module=Utilisateur' },
      seuil,
      { label: tr('Service IA'), valeur: indisponible ? tr('Indisponible') : risques === undefined ? '…' : tr('Disponible'),
        legende: tr('Prédictions'), href: '#/ia' },
    ];
  }
  const ruptures = { label: tr('Produits en rupture'), valeur: d.ruptures, legende: tr('Stock utilisable nul'), href: '#/catalogue?etat=RUPTURE' };
  const commandes = {
    label: tr('Commandes ouvertes'),
    valeur: d.commandes.total,
    legende: tr('Solde à réceptionner'),
    href: liens.commandes,
  };
  if (d.role === 'MAGASINIER')
    return [
      { label: tr('À préparer'), valeur: file.approuvees, legende: tr('Demandes approuvées'), href: liens.approuvees },
      { label: tr('À remettre'), valeur: file.pretes, legende: tr('Demandes prêtes'), href: liens.pretes },
      commandes,
      {
        label: tr('Comptages en cours'),
        valeur: d.comptages,
        legende: tr('Feuilles en brouillon'),
        href: '#/inventaire?etat=BROUILLON',
      },
      ruptures,
      { label: tr('Lots à surveiller'), valeur: d.echeances, legende: tr('Échéance sous 90 jours'), href: '#/lots?etat=EXPIRE_BIENTOT' },
      { label: tr('Réceptions du jour'), valeur: d.receptions, legende: tr('Bons de réception'), href: '#/mouvements?jour=ENTREE' },
      { label: tr('Sorties du jour'), valeur: d.sorties, legende: tr('Bons de sortie'), href: '#/mouvements?jour=SORTIE' },
    ];
  return [
    attente,
    validation,
    seuil,
    commandes,
    ruptures,
    { label: tr('Commandes en retard'), valeur: d.commandes.retards, legende: tr('Réceptions attendues'), href: '#/fournisseurs/commandes?retard=1' },
    { label: tr('Valeur du stock'), valeur: dinars(d.valeur), legende: tr('Coût moyen pondéré'), href: '#/rapports/valeur' },
    { label: tr('Risques de rupture'), valeur: indisponible ? '—' : risques ?? '…',
      legende: tr(indisponible ? 'IA indisponible' : 'Risque élevé · IA'), href: '#/ia/predictions' },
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
  const titre = perso ? tr('Mes dernières demandes') : magasin ? tr('Préparations et remises') : tr(d.role === 'ADMIN' ? 'Demandes en attente' : 'Demandes à examiner');
  return (
    <Carte titre={titre} actions={<Acces href="#/demandes">{tr("Toutes les demandes")}</Acces>}>
      {d.demandes.lignes.length ? (
        d.demandes.lignes.map((l) => (
          <LignePriorite
            key={l.reference}
            icone={l.statut === 'PRETE' ? PackageCheck : ClipboardList}
            titre={l.produit + ' · ' + qte(l.quantite, l.unite)}
            detail={[l.reference, l.equipement, ...(perso ? [] : [l.demandeur])].join(' · ')}
            valeur={
              magasin ? (l.statut === 'PRETE' ? tr('Remettre') : tr('Préparer')) : perso || d.role === 'ADMIN' ? tr(statut[l.statut]) : tr('Examiner')
            }
            href={'#/demandes?ref=' + encodeURIComponent(l.reference)}
          />
        ))
      ) : perso ? (
        <Rien
          texte={tr("Vous n’avez pas encore envoyé de demande.")}
          href="#/demandes/nouvelle"
          lien={tr("Créer une demande")}
        />
      ) : (
        <Rien
          texte={magasin ? tr('Aucune préparation ni remise en attente.') : tr('Toutes les demandes ont été examinées.')}
          href="#/demandes"
          lien={tr("Consulter l’historique")}
        />
      )}
    </Carte>
  );
}
function Commandes({ bons, gestion }: { bons: Livraisons; gestion?: boolean }) {
  return (
    <Carte titre={tr("Réceptions attendues")} actions={<Acces href={liens.commandes}>{tr("Commandes")}</Acces>}>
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
        <Rien texte={tr("Aucune livraison en attente.")} href="#/fournisseurs" lien={tr(gestion ? "Voir les besoins" : "Commandes")} />
      )}
    </Carte>
  );
}
function Entretien({ planning: p }: { planning: Planning }) {
  return (
    <Carte titre={tr("Prochaines interventions")} actions={<Acces href="#/maintenance">{tr("Planning")}</Acces>}>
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
              (i.retard ? tr('Retard · ') : '') + new Date(i.echeance).toLocaleDateString(locale(), { timeZone: 'UTC' })
            }
          />
        ))
      ) : (
        <Rien texte={tr("Aucune intervention planifiée.")} href="#/maintenance" lien={tr("Planifier un entretien")} />
      )}
    </Carte>
  );
}
function Machines({ liste }: { liste: Machine[] }) {
  return (
    <Carte titre={tr("Équipements de l’usine")} actions={<Acces href="#/maintenance/equipements">{tr("Parc complet")}</Acces>}>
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
        <Rien texte={tr("Aucun équipement enregistré.")} href="#/maintenance/equipements" lien={tr("Ajouter un équipement")} />
      )}
    </Carte>
  );
}
function Stocks({ alertes }: { alertes: Alertes }) {
  return (
    <Carte titre={tr("Stocks à surveiller")} actions={<Acces href="#/fournisseurs">{tr("Approvisionner")}</Acces>}>
      {alertes.lignes.length ? (
        alertes.lignes.map((p) => (
          <LignePriorite
            key={p.id}
            icone={Boxes}
            titre={p.designation}
            detail={tr('Seuil ') + qte(p.seuil_alerte, p.unite_base) + tr(' · Libre ') + qte(p.libre, p.unite_base)}
            valeur={qte(p.quantite, p.unite_base)}
            ton={p.niveau === 'SECURITE' ? 'critique' : 'attention'}
            href={'#/catalogue?produit=' + p.id}
          />
        ))
      ) : (
        <Rien
          texte={tr("Tous les produits actifs dépassent leur seuil d’alerte.")}
          href="#/catalogue"
          lien={tr("Catalogue")}
        />
      )}
    </Carte>
  );
}
function Journal({ lignes }: { lignes: Ligne[] }) {
  return (
    <Carte titre={tr("Derniers mouvements")} actions={<Acces href="#/mouvements">{tr("Journal")}</Acces>}>
      {lignes.length ? (
        lignes.map((l) => (
          <LignePriorite
            key={l.id}
            icone={l.type === 'ENTREE' ? ArrowDownLeft : l.type === 'SORTIE' ? ArrowUpRight : ArrowLeftRight}
            titre={l.produit.designation}
            detail={[
              l.reference,
              new Date(l.created_at).toLocaleDateString(locale(), { timeZone: 'Africa/Tunis' }),
              l.utilisateur.nom,
            ].join(' · ')}
            valeur={
              (l.reference.startsWith('RB-') ? tr('Rebut') : libelle(l.type)) +
              ' · ' +
              qte(l.quantite, l.produit.unite_base)
            }
            href={'#/mouvements?ref=' + encodeURIComponent(l.reference)}
          />
        ))
      ) : (
        <Rien texte={tr("Aucun mouvement enregistré.")} href="#/mouvements" lien={tr("Journal")} />
      )}
    </Carte>
  );
}
const roles: Role[] = ['ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER', 'MAINTENANCE'];
function Utilisateurs({ comptes }: { comptes: Comptes }) {
  const total = comptes.reduce((n, r) => n + r._count, 0);
  return (
    <Carte titre={tr("Comptes actifs par rôle")} actions={<Acces href="#/utilisateurs">{tr("Gérer")}</Acces>}>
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
    ['Journal d’activité', '#/utilisateurs/journal', ClipboardList],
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
  const { data: d, erreur, recharger: relire } = useApi<Donnees>('/dashboard/priorites');
  const avecIA = user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK';
  const { data: risques, erreur: erreurIA, recharger: relireIA } =
    useApi<{ libre: number }[]>(avecIA ? '/dashboard/ruptures' : null);
  const recharger = useCallback(() => {
    relire();
    if (avecIA) relireIA();
  }, [relire, relireIA, avecIA]);
  const [jours, setJours] = useState(90);
  const [maj, actualiser] = useState('');
  useEffect(() => {
    if (d)
      actualiser(
        new Date().toLocaleTimeString(locale(), { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' }),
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
        <nav className="flex flex-wrap items-center no-print" aria-label={tr("Raccourcis du tableau de bord")}>
          {raccourcis[user.role].map(([texte, href, Icon], i) => (
            <a key={texte} className={i ? 'btn btn-2' : 'btn'} href={href}>
              <Icon size={17} />
              {tr(texte)}
            </a>
          ))}
          <a className="btn btn-2" href="#/?vue=stock">
            <Warehouse size={17} />
            {tr("Vue du stock")}
          </a>
          <button
            type="button"
            className="btn btn-2 outil"
            aria-label={tr("Actualiser les indicateurs")}
            title={tr("Actualiser")}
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
      {!d && !erreur && <ChargementDashboard courbe={user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK'} />}
      {d && (
        <>
          <Indicateurs kpis={indicateurs(d, risques?.filter(p => p.libre > 0).length, !!erreurIA)} />
          {d.role === 'MAGASINIER' && (
            <a className="lien" href="#/catalogue?etat=SEUIL">
              {tr('Produits en alerte')} · {d.alertes} <ArrowRight size={15} />
            </a>
          )}
          {(d.role === 'ADMIN' || d.role === 'GESTIONNAIRE_STOCK') && d.couts && (
            <Carte
              titre={tr("Coût de la consommation")}
              actions={
                <select
                  className="champ w-auto text-xs"
                  aria-label={tr("Période de consommation")}
                  value={jours}
                  onChange={e => setJours(Number(e.target.value))}
                >
                  {[7, 30, 90].map(n => <option key={n} value={n}>{tr('{n} derniers jours', { n })}</option>)}
                </select>
              }
            >
              <Suspense fallback={<AttenteCourbe />}>
                <Courbe couts={d.couts.slice(-jours)} />
              </Suspense>
            </Carte>
          )}
          <div className="files-metier">
            {d.role === 'ADMIN' && (
              <>
                <Journal lignes={d.mouvements} />
                <Utilisateurs comptes={d.comptes} />
                <Carte titre={tr('Dernières connexions')} actions={<Acces href="#/utilisateurs/journal">{tr('Journal')}</Acces>}>
                  {d.connexions.map(c => <LignePriorite key={c.id} icone={Users} titre={c.acteur}
                    detail={new Date(c.date).toLocaleString(locale(), { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' })}
                    href={'#/utilisateurs/journal?acteur=' + (c.acteur_id ?? '')} />)}
                </Carte>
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
                <Commandes bons={d.commandes} gestion />
              </>
            )}
          </div>
          {maj && <small className="heure-maj">{tr("Dernière actualisation à")} {maj} {tr("· Heure de Tunis")}</small>}
        </>
      )}
    </div>
  );
}
