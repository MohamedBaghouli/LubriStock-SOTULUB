import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Undo2 } from 'lucide-react';
import { Modal } from '../components/Modal';
import BonStock from '../components/BonStock';
import { DetailMouvement, typeMouvement } from '../components/DetailMouvement';
import { useRef, useState } from 'react';
import type { Commande } from '../types';
import { api } from '../api';
import { Bouton, Champ, Erreur, Formulaire, Table, cellule } from '../components/ui';
import { jour, qte, unite, useApi } from '../lib';
import type { Fournisseur, Mouvement, Produit, References, Stock, User } from '../types';

type Props = { remplacement: boolean; produits: Produit[]; refs: References; stocks: Stock[]; apres: () => void };
type Allocation = {
  stock_id: number;
  quantite: number;
  numero_lot: string;
  dluo: string | null;
  emplacement: string;
};

const Choix = ({
  name,
  label,
  items,
  ...p
}: {
  name: string;
  label: string;
  items: [number | string, string][];
} & React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <Champ label={label}>
    <select className="champ" name={name} required {...p}>
      <option value="">{tr("Choisir…")}</option>
      {items.map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
    </select>
  </Champ>
);
const Saisie = ({
  name,
  label,
  ...p
}: { name: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <Champ label={label}>
    <input className="champ" name={name} required {...p} />
  </Champ>
);
const decimal = { type: 'number', min: '0.001', step: '0.001', inputMode: 'decimal' } as const;
const nomStock = (s: Stock) =>
  `${s.code} · ${tr('lot')} ${s.numero_lot} · ${s.emplacement} · ${qte(s.libre, s.unite)}`;

function Reception({ produits, refs, apres, commandeId, valorisation }: Props & { commandeId?: string; valorisation: boolean }) {
  const commandes = useApi<Commande[]>('/commandes');
  const [bon, setBon] = useState('');
  const commande = commandes.data?.find((c) => c.id === Number(commandeId));
  const fournisseurs = useApi<Fournisseur[]>('/fournisseurs');
  const [produitId, setProduit] = useState('');
  const [condId, setCond] = useState('');
  const produit = produits.find((p) => p.id === (commande?.produit_id ?? +produitId));
  const cond = refs.conditionnements.find((c) => c.id === +condId);
  if (bon) return <BonStock reference={bon} />;
  if (commandeId && !commandes.data) return <Erreur message={commandes.erreur} />;
  if (commandeId && !commande) return <Erreur message={tr("Commande introuvable.")} />;
  return (
    <Formulaire
      bouton={tr("Enregistrer la réception")}
      bloque={commande?.reste === 0}
      apres={() => {
        setProduit('');
        setCond('');
        commandes.recharger();
        apres();
      }}
      action={async (v) => {
        const data = commande
          ? {
              ...v,
              commande_id: commande.id,
              produit_id: commande.produit_id,
              fournisseur_id: commande.fournisseur_id,
            }
          : v;
        const r = await api<{ reference: string }>('/mouvements/reception', 'POST', data);
        setBon(r.reference);
        return tr('Réception ') + r.reference + tr(' enregistrée.');
      }}
    >
      <section data-etape={tr("Commande et produit")}>
        {(!commande || valorisation) && <Saisie name="motif" minLength={3} maxLength={500}
          label={tr(commande ? "Motif du remplacement" : "Motif de la réception sans commande")} />}
        <div className="col-span-full">
          <Champ label={tr("Bon de commande")}>
            <select
              className="champ"
              value={commandeId ?? ''}
              onChange={(e) =>
                (location.hash = '#/mouvements/reception' + (e.target.value ? '/' + e.target.value : ''))
              }
            >
              <option value="">{tr("Réception sans commande")}</option>
              {commandes.data
                ?.filter((c) => c.reste > 0 || c === commande)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    BC-{c.id} · {c.produit.code} · {c.fournisseur.nom} {tr("· reste")}{' '}
                    {qte(c.reste, c.produit.unite_base)}
                  </option>
                ))}
            </select>
          </Champ>
          {commande?.reste === 0 && (
            <p className="text-sm mt-2">
              {tr("Commande clôturée.")}{' '}
              <a href="#/fournisseurs" className="underline">
                {tr("Consulter les commandes")}
              </a>
            </p>
          )}
          <Erreur message={fournisseurs.erreur || commandes.erreur} />
        </div>
        <Choix
          name="produit_id"
          label={tr("Produit")}
          disabled={!!commande}
          value={commande?.produit_id ?? produitId}
          onChange={(e) => {
            setProduit(e.target.value);
            setCond('');
          }}
          items={produits.filter((p) => p.actif).map((p) => [p.id, `${p.code} — ${p.designation}`])}
        />
        <Choix
          name="fournisseur_id"
          label={tr("Fournisseur")}
          key={String(produit?.id) + '-' + fournisseurs.data?.length}
          disabled={!!commande}
          defaultValue={commande?.fournisseur_id ?? produit?.fournisseur_id ?? ''}
          items={(fournisseurs.data ?? []).filter(f => f.actif).map((f) => [f.id, f.nom])}
        />
      </section>
      <section data-etape={tr("Livraison et lot")}>
        <Saisie name="bon_livraison" label={tr("N° bon de livraison (BL)")} />
        <Saisie name="numero_lot" label={tr("N° de lot (saisie ou douchette)")} />
        <Saisie name="date_fabrication" label={tr("Date de fabrication")} type="date" required={false} />
        <Saisie name="dluo" label="DLUO" type="date" required={false} />
      </section>
      <section data-etape={tr("Quantité et dépôt")}>
        <Choix
          name="conditionnement_id"
          label={tr("Conditionnement")}
          value={condId}
          onChange={(e) => setCond(e.target.value)}
          items={refs.conditionnements
            .filter((c) => c.unite_base === produit?.unite_base)
            .map((c) => [c.id, c.libelle])}
        />
        {cond?.vrac ? (
          <Saisie name="quantite" label={`${tr('Quantité')} (${unite(cond.unite_base)})`} {...decimal} />
        ) : (
          <Saisie
            name="nombre"
            label={cond ? `Nombre (× ${qte(cond.contenance, cond.unite_base)})` : tr('Nombre')}
            type="number"
            min="1"
            step="1"
          />
        )}
        <Choix
          name="emplacement_id"
          label={tr("Emplacement")}
          items={refs.emplacements.map((e) => [e.id, `${e.code} — ${e.zone}`])}
        />
      </section>
      {valorisation && <section data-etape={tr("Valorisation")}>
        <Saisie
          key={produit?.id}
          name="prix_unitaire"
          label={tr("Prix unitaire (TND)")}
          type="number"
          min="0"
          step="0.001"
          defaultValue={commande?.prix_unitaire ?? produit?.prix_unitaire ?? ''}
          required={false}
        />
        <p className="col-span-full text-sm text-slate-600">
          {tr("Le coût du lot est recalculé selon la quantité restante et le prix de cette livraison.")}
        </p>
      </section>}
    </Formulaire>
  );
}

function Sortie({ produits, refs, stocks, apres, user }: Props & { user: User }) {
  const [produitId, setProduit] = useState('');
  const [quantite, setQuantite] = useState('');
  const [fefo, setFefo] = useState<Allocation[]>();
  const [manuel, setManuel] = useState('');
  const [erreur, setErreur] = useState('');
  const [bon, setBon] = useState('');
  const produit = produits.find((p) => p.id === +produitId);
  const peutDeroger = user.role === 'GESTIONNAIRE_STOCK';
  const demande = useRef(0);
  const reinitialiser = () => {
    demande.current++;
    setFefo(undefined);
    setManuel('');
    setErreur('');
  };

  async function proposer() {
    reinitialiser();
    const numero = demande.current;
    try {
      const lots = await api<Allocation[]>(`/mouvements/fefo?produit_id=${produitId}&quantite=${quantite}`);
      if (demande.current === numero) setFefo(lots);
    } catch (e) {
      if (demande.current === numero) setErreur((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      {!bon && (
        <Formulaire
          bouton={tr("Valider la sortie")}
          bloque={!manuel && !fefo}
          apres={() => {
            setProduit('');
            setQuantite('');
            reinitialiser();
            apres();
          }}
          action={async (v) => {
            const r = await api<{ reference: string }>('/mouvements/sortie', 'POST', {
              produit_id: produitId,
              quantite,
              equipement_id: v.equipement_id,
              demandeur: v.demandeur, motif: v.motif,
              ...(manuel
                ? {
                    lignes: [{ stock_id: +manuel, quantite: +quantite }],
                    motif_derogation: v.motif_derogation,
                  }
                : { lignes: fefo, confirmer_fefo: true }),
            });
            setBon(r.reference);
            return tr('Bon de sortie {ref} créé.', { ref: r.reference });
          }}
        >
          <section data-etape={tr("Produit et quantité")}>
            <Choix
              name="produit_id"
              label={tr("Produit")}
              value={produitId}
              onChange={(e) => {
                setProduit(e.target.value);
                reinitialiser();
              }}
              items={produits.map((p) => [
                p.id,
                `${p.code} — ${p.designation} (${qte(p.libre, p.unite_base)})`,
              ])}
            />
            <Saisie
              name="quantite"
              label={`${tr('Quantité')}${produit ? ` (${unite(produit.unite_base)})` : ''}`}
              {...decimal}
              value={quantite}
              onChange={(e) => {
                setQuantite(e.target.value);
                reinitialiser();
              }}
            />
            <div className="action-fefo flex items-end">
              <Bouton secondaire disabled={!produitId || !(+quantite > 0)} onClick={proposer}>
                {tr("Proposer les lots (FEFO)")}
              </Bouton>
            </div>
          </section>
          <section data-etape={tr("Destinataire")}>
            <Saisie name="motif" minLength={3} maxLength={500} label={tr("Motif de la sortie directe")} />
            <Saisie name="demandeur" label={tr("Technicien / demandeur")} />
            <Choix
              name="equipement_id"
              label={tr("Machine / équipement")}
              items={refs.equipements.map((e) => [e.id, `${e.code} — ${e.nom}`])}
            />
          </section>
          <section data-etape={tr("Lots à prélever")}>
            {peutDeroger && (
              <Choix
                name="lot_manuel"
                label={tr("Lot imposé (facultatif)")}
                required={false}
                value={manuel}
                onChange={(e) => setManuel(e.target.value)}
                items={stocks
                  .filter((s) => s.libre > 0 && s.produit_id === +produitId && s.statut !== 'EXPIRE')
                  .map((s) => [s.id, nomStock(s)])}
              />
            )}
            {manuel && (
              <Saisie
                name="motif_derogation"
                label={tr("Motif si l'ordre FEFO n'est pas respecté")}
                required={false}
              />
            )}
            <div className="col-span-full">
              <Erreur message={erreur} />
              <div className="relance-fefo">
                <Bouton secondaire disabled={!!manuel} onClick={proposer}>
                  {tr("Proposer les lots (FEFO)")}
                </Bouton>
              </div>
              {!fefo && !manuel && (
                <p className="text-sm text-slate-600">
                  {tr("Demandez la proposition FEFO pour vérifier les lots avant la sortie.")}
                </p>
              )}
              {fefo && !manuel && (
                <div className="rounded-lg bg-sky-50 p-3 text-sm">
                  <p className="mb-1 font-medium">{tr("Lots à prélever (premier expiré, premier sorti)")}</p>
                  {fefo.map((a) => (
                    <p key={a.stock_id}>
                      {tr("Lot")} <b>{a.numero_lot}</b> · {a.emplacement} {tr('· DLUO')} {jour(a.dluo)} ·{' '}
                      {produit && qte(a.quantite, produit.unite_base)}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </section>
        </Formulaire>
      )}
      {bon && <BonStock reference={bon} />}
    </div>
  );
}

function Transfert({ refs, stocks, apres, remplacement }: Props) {
  return (
    <Formulaire
      bouton={tr("Transférer")}
      apres={apres}
      action={async (v) =>
        tr('Transfert {ref} enregistré.', { ref: (await api<{ reference: string }>('/mouvements/transfert', 'POST', v)).reference })
      }
    >
      <Choix
        name="stock_id"
        label={tr("Stock d'origine")}
        items={stocks.filter((s) => s.libre > 0).map((s) => [s.id, nomStock(s)])}
      />
      <Choix
        name="destination_id"
        label={tr("Destination")}
        items={refs.emplacements.map((e) => [e.id, `${e.code} — ${e.zone}`])}
      />
      <Saisie name="quantite" label={tr("Quantité (unité de base)")} {...decimal} />
      <Saisie name="motif" label={tr(remplacement ? "Motif du remplacement" : "Motif")} required={remplacement} minLength={remplacement ? 3 : undefined} maxLength={500} />
    </Formulaire>
  );
}

function Retour({ refs, apres, remplacement }: Props) {
  const [page, setPage] = useState(1);
  const [recherche, setRecherche] = useState('');
  const [choix, setChoix] = useState('');
  type Ligne = Pick<Mouvement, 'id' | 'reference' | 'code' | 'numero_lot' | 'unite' | 'source' | 'date'> & {
    reste: number;
  };
  const sorties = useApi<{ lignes: Ligne[]; suite: boolean }>(
    `/sorties?page=${page}&recherche=${encodeURIComponent(recherche)}`,
  );
  const selection = sorties.data?.lignes.find((m) => m.id === +choix);
  function changer(n: number) {
    setPage(n);
    setChoix('');
  }
  return (
    <>
      <div className="recherche-sortie mb-4 flex flex-wrap items-center gap-2">
        <input
          className="champ flex-1 min-w-40"
          aria-label={tr("Rechercher un bon de sortie")}
          type="search"
          placeholder={tr("Référence du bon de sortie")}
          value={recherche}
          onChange={(e) => {
            setRecherche(e.target.value);
            changer(1);
          }}
        />
        <Bouton
          secondaire
          aria-label={tr("Page précédente des sorties")}
          disabled={page === 1}
          onClick={() => changer(page - 1)}
        >
          {tr("Précédent")}
        </Bouton>
        <span className="text-sm">{tr("Page")} {page}</span>
        <Bouton
          secondaire
          aria-label={tr("Page suivante des sorties")}
          disabled={!sorties.data?.suite}
          onClick={() => changer(page + 1)}
        >
          {tr("Suivant")}
        </Bouton>
      </div>
      <Erreur message={sorties.erreur} />
      {sorties.data && !sorties.data.lignes.some((m) => m.reste > 0) && (
        <p className="mb-3 text-sm">{tr("Aucun solde à retourner sur cette page.")}</p>
      )}
      <Formulaire
        bouton={tr("Enregistrer le retour")}
        bloque={!selection}
        apres={() => {
          setChoix('');
          sorties.recharger();
          apres();
        }}
        action={async (v) =>
          tr('Retour {ref} enregistré.', { ref: (await api<{ reference: string }>('/mouvements/retour', 'POST', v)).reference })
        }
      >
        <section data-etape={tr("Origine et dépôt")}>
          <Choix
            name="mouvement_id"
            label={tr("Sortie d'origine")}
            value={choix}
            onChange={(e) => setChoix(e.target.value)}
            items={(sorties.data?.lignes ?? [])
              .filter((m) => m.reste > 0)
              .map((m) => [
                m.id,
                `${m.reference} · ${m.code} · ${tr('lot')} ${m.numero_lot} · ${m.source} · ${tr('reste')} ${qte(m.reste, m.unite)}`,
              ])}
          />
          <Choix
            name="emplacement_id"
            label={tr("Emplacement de retour")}
            items={refs.emplacements.map((e) => [e.id, `${e.code} — ${e.zone}`])}
          />
        </section>
        <section data-etape={tr("Quantité et motif")}>
          <Saisie
            name="quantite"
            label={
              selection
                ? tr('Quantité retournée (max. ') + qte(selection.reste, selection.unite) + ')'
                : tr('Quantité retournée')
            }
            max={selection?.reste}
            {...decimal}
          />
          <Saisie name="motif" label={tr(remplacement ? "Motif du remplacement" : "Motif")} required={remplacement} minLength={remplacement ? 3 : undefined} maxLength={500} />
        </section>
      </Formulaire>
    </>
  );
}

const ACTIONS = [
  ['reception', 'Réception', ArrowDownLeft],
  ['sortie', 'Sortie', ArrowUpRight],
  ['transfert', 'Transfert', ArrowLeftRight],
  ['retour', 'Retour', Undo2],
] as const;
export default function Mouvements({
  user,
  onglet,
  commandeId,
}: {
  user: User;
  onglet?: string;
  commandeId?: string;
}) {
  const operation = ACTIONS.find(([k]) => k === onglet);
  const article = onglet === 'reception' || onglet === 'sortie';
  const physique = onglet === 'sortie' || onglet === 'transfert';
  const produits = useApi<Produit[]>(article ? '/produits' : null);
  const refs = useApi<References>(operation ? '/references' : null);
  const stocks = useApi<Stock[]>(physique ? '/stocks' : null);
  const operationJour = new URLSearchParams(location.hash.split('?')[1]).get('jour');
  const duJour = operationJour === 'ENTREE' || operationJour === 'SORTIE';
  const journal = useApi<Mouvement[]>(duJour ? '/mouvements?aujourd_hui=1&type=' + operationJour : '/mouvements');
  const [mot, chercher] = useState(() => new URLSearchParams(location.hash.split('?')[1]).get('ref') ?? '');
  const [type, filtrer] = useState('');
  const [detail, voir] = useState<Mouvement>();
  const lignes = journal.data ?? [];
  const fermer = () => {
    location.replace('#/mouvements');
  };
  const erreur = produits.erreur || refs.erreur || stocks.erreur;
  if (operation && ((article && !produits.data) || !refs.data || (physique && !stocks.data)))
    return erreur ? <Erreur message={erreur} /> : <p role="status">{tr("Chargement du dépôt…")}</p>;
  const props: Props = {
    remplacement: user.role === 'GESTIONNAIRE_STOCK',
    produits: produits.data ?? [],
    refs: refs.data ?? { conditionnements: [], emplacements: [], equipements: [] },
    stocks: stocks.data ?? [],
    apres: () => {
      produits.recharger();
      stocks.recharger();
      journal.recharger();
      if (onglet !== 'sortie' && onglet !== 'reception') fermer();
    },
  };
  return (
    <section className="space-y-4">
      {user.role === 'GESTIONNAIRE_STOCK' && <p className="no-print">{tr("En cas de remplacement du magasinier, justifiez chaque mouvement.")}</p>}
      {user.role !== 'ADMIN' && <nav className="flex flex-wrap gap-2 no-print" aria-label={tr("Opérations de stock")}>
        {ACTIONS.map(([k, nom, Icon], i) => (
          <a key={k} href={'#/mouvements/' + k} className={i ? 'btn btn-2' : 'btn'}>
            <Icon size={18} />
            {tr(nom)}
          </a>
        ))}
      </nav>}
      {operation && (
        <Modal titre={tr(operation[1])} icone={operation[2]} fermer={fermer}>
          {onglet === 'sortie' ? (
            <Sortie {...props} user={user} />
          ) : onglet === 'transfert' ? (
            <Transfert {...props} />
          ) : onglet === 'retour' ? (
            <Retour {...props} />
          ) : (
            <Reception valorisation={user.role !== 'MAGASINIER'} key={commandeId} {...props} commandeId={commandeId} />
          )}
        </Modal>
      )}
      {detail && <DetailMouvement ligne={detail} fermer={() => voir(undefined)} />}
      <section className="carte">
        <h2>{tr(duJour ? (operationJour === 'ENTREE' ? 'Réceptions du jour' : 'Sorties du jour') : 'Journal des mouvements')}</h2>
        {duJour && <a className="lien" href="#/mouvements">{tr('Journal des mouvements')}</a>}
        <BarreFiltres
          label={tr("Filtres des mouvements")}
          recherche={{ nom: tr('Référence, lot ou produit'), valeur: mot, modifier: chercher }}
          filtres={[{
            label: tr('Filtrer par opération'), value: type, onChange: filtrer,
            options: [{ value: '', label: tr('Toutes les opérations') }, ...[...new Set(lignes.map(typeMouvement))].map(value => ({ value, label: value }))],
          }]}
          reinitialiser={mot || type ? () => { chercher(''); filtrer(''); } : undefined}
        />
        <Erreur message={journal.erreur || erreur} />
        <Table
          key={type + mot}
          attente={!journal.data && !journal.erreur}
          colonnes={[
            tr('Date'),
            tr('Référence'),
            tr('Opération'),
            tr('Produit / lot'),
            tr('Quantité'),
            tr('Origine'),
            tr('Destination'),
            tr('Utilisateur'),
          ]}
          lignes={lignes
            .filter(
              (m) =>
                (!type || type === typeMouvement(m)) &&
                [m.reference, m.designation, m.numero_lot, m.code]
                  .join(' ')
                  .toLowerCase()
                  .includes(mot.toLowerCase()),
            )
            .map((m) => [
              cellule(m.date, jour(m.date)),
              cellule(m.reference, <button className="lien" onClick={() => voir(m)}>
                {m.reference}
              </button>),
              typeMouvement(m),
              cellule(m.code + ' ' + m.numero_lot, <>
                {m.code}
                <p className="text-xs text-slate-500">{m.numero_lot}</p>
              </>),
              cellule(m.quantite, qte(m.quantite, m.unite)),
              m.source ?? '—',
              m.destination ?? m.equipement ?? '—',
              m.utilisateur,
            ])}
        />
        {lignes.length >= 500 && (
          <p className="mt-3 text-sm text-slate-600">{tr("Recherche limitée aux 500 derniers mouvements.")}</p>
        )}
      </section>
    </section>
  );
}
