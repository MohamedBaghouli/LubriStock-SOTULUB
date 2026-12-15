import Tracabilite from './Tracabilite';
import { Trash2 } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useState } from 'react';
import { api } from '../api';
import { Badge, Recherche, Bouton, Carte, Champ, Erreur, Formulaire, Table } from '../components/ui';
import { jour, nombre, qte, useApi } from '../lib';
import type { References, Stock, User } from '../types';

export default function Lots({
  user,
  lotId,
  unite,
  trace,
}: {
  user: User;
  lotId: number;
  unite: string;
  trace?: string;
}) {
  const stocks = useApi<Stock[]>('/stocks');
  const refs = useApi<References>(trace === undefined ? '/references' : null);
  const [selection, selectionner] = useState(lotId);
  const [filtreUnite, filtrerUnite] = useState(unite === 'L' || unite === 'KG' ? unite : '');
  const [recherche, setRecherche] = useState('');
  const [statut, setStatut] = useState('');
  const [rebut, setRebut] = useState<Stock>();
  const [plan, setPlan] = useState(location.hash === '#/lots/plan');
  const peutRebuter = user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK';

  const filtres = (stocks.data ?? []).filter(
    (s) =>
      (!selection || selection === s.id) &&
      (!filtreUnite || filtreUnite === s.unite) &&
      (!statut || s.statut === statut) &&
      `${s.numero_lot} ${s.code} ${s.designation} ${s.emplacement}`
        .toLowerCase()
        .includes(recherche.toLowerCase()),
  );
  return (
    <div className="space-y-4">
      <nav className="onglets no-print">
        <button
          aria-pressed={!plan && trace === undefined}
          onClick={() => {
            if (trace !== undefined || plan) location.hash = '/lots';
            setPlan(false);
          }}
        >
          Suivi des lots
        </button>
        <button aria-pressed={trace !== undefined} onClick={() => (location.hash = '/lots/trace')}>
          Traçabilité
        </button>
        <button
          aria-pressed={plan}
          onClick={() => {
            if (trace !== undefined) location.hash = '/lots/plan';
            setPlan(true);
          }}
        >
          Plan du dépôt
        </button>
      </nav>
      <Erreur message={stocks.erreur || refs.erreur} />
      {trace !== undefined ? (
        <Tracabilite trace={trace} stocks={stocks.data} />
      ) : !plan ? (
        <>
          <section className="barre no-print">
            <Recherche
              nom="Lot, produit ou emplacement"
              valeur={recherche}
              modifier={(v) => {
                selectionner(0);
                setRecherche(v);
              }}
            />
            <select
              className="champ"
              aria-label="État des lots"
              value={statut}
              onChange={(e) => setStatut(e.target.value)}
            >
              <option value="">Tous les états</option>
              <option value="OK">Hors alerte</option>
              <option value="EXPIRE_BIENTOT">Échéance sous 90 jours</option>
              <option value="EXPIRE">Expirés</option>
            </select>
            <select
              aria-label="Unité de stock"
              className="champ"
              value={filtreUnite}
              onChange={(e) => filtrerUnite(e.target.value)}
            >
              <option value="">Toutes les unités</option>
              <option value="L">Litres</option>
              <option value="KG">Kilogrammes</option>
            </select>
            {!!selection && (
              <a className="btn btn-2" href="#/lots">
                Tous les lots
              </a>
            )}
          </section>
          <section className="carte registre">
            {rebut && (
              <Modal compacte titre="Mise au rebut" icone={Trash2} fermer={() => setRebut(undefined)}>
                <h3 className="mb-3 font-semibold">
                  {rebut.code} · {rebut.numero_lot} · {rebut.emplacement}
                </h3>
                <Formulaire
                  danger
                  key={rebut.id}
                  bouton="Confirmer la mise au rebut"
                  action={async (v) => {
                    const { reference } = await api<{ reference: string }>('/mouvements/rebut', 'POST', {
                      stock_id: rebut.id,
                      ...v,
                    });

                    stocks.recharger();
                    setRebut(undefined);
                    return 'Mise au rebut ' + reference + ' enregistrée.';
                  }}
                >
                  <Champ label={'Quantité sur ' + qte(rebut.libre, rebut.unite)}>
                    <input
                      name="quantite"
                      required
                      className="champ"
                      type="number"
                      min=".001"
                      step=".001"
                      max={rebut.libre}
                    />
                  </Champ>
                  <Champ label="Motif">
                    <input className="champ" name="motif" required />
                  </Champ>
                </Formulaire>
              </Modal>
            )}
            <Table
              key={recherche + statut + filtreUnite + selection}
              attente={!stocks.data && !stocks.erreur}
              colonnes={[
                'Produit',
                'Lot',
                'DLUO',
                'Emplacement',
                'Conditionnement',
                'Pleins',
                'Entamé / vrac',
                'Total',
                'État',
                '',
              ]}
              lignes={filtres.map((s) => [
                s.designation,
                <a className="lien" href={'#/lots/trace/' + s.lot_id}>
                  {s.numero_lot}
                </a>,
                jour(s.dluo),
                s.emplacement,
                s.conditionnement,
                s.vrac ? '—' : s.nb_pleins,
                qte(s.quantite_entamee, s.unite),
                <>
                  {qte(s.quantite, s.unite)}
                  {s.reserve > 0 && (
                    <div className="text-xs text-slate-400">Réservé · {qte(s.reserve, s.unite)}</div>
                  )}
                </>,
                <Badge statut={s.statut} />,
                peutRebuter && (
                  <Bouton
                    secondaire
                    disabled={!s.libre}
                    onClick={() => {
                      setRebut(s);
                    }}
                  >
                    Rebut
                  </Bouton>
                ),
              ])}
            />
          </section>
        </>
      ) : (
        <Carte titre="Plan du dépôt (capacité en L ou kg équivalent)">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {refs.data?.emplacements.map((e) => {
              const ici = (stocks.data ?? []).filter((s) => s.emplacement_id === e.id);
              const occupe = ici.reduce((a, s) => a + s.quantite, 0);
              const taux = e.capacite ? Math.round((occupe / e.capacite) * 100) : 0;
              return (
                <div key={e.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                  <p className="font-semibold">
                    {e.code} <span className="font-normal text-slate-500">{e.zone}</span>
                  </p>
                  <p className="text-xs text-slate-400">
                    {e.depot} · {e.rack}
                  </p>
                  <div className="my-2 h-3 rounded bg-slate-100">
                    <div
                      className={`h-3 rounded ${taux > 85 ? 'bg-red-500' : 'bg-sky-600'}`}
                      style={{ width: `${Math.min(100, taux)}%` }}
                    />
                  </div>
                  <p>
                    {nombre(occupe)} / {nombre(e.capacite)} ({taux} %)
                  </p>
                  <ul className="mt-1 text-xs text-slate-500">
                    {ici.map((s) => (
                      <li key={s.id}>
                        <a className="lien" href={'#/lots/trace/' + s.lot_id}>
                          {s.code} · {s.numero_lot}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Carte>
      )}
    </div>
  );
}
