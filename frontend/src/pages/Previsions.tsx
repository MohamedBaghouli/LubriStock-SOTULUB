import { useState } from 'react';
import { Download, ChartNoAxesCombined, RefreshCw } from 'lucide-react';
import { Bouton, Erreur, Table } from '../components/ui';
import { Modal } from '../components/Modal';
import { dinars, exporterCsv, nombre, qte, useApi } from '../lib';
import type { Produit } from '../types';
import './pilotage.css';

type Prevision = {
  p: Produit;
  risque: boolean;
  alerte: boolean;
  autonomie: number | null;
  rupture: string | null;
  moyenne: number;
  net: number;
  seuil: number;
  attendu: number;
  quantite: number;
  montant: number;
};
const etat = (l: Prevision) =>
  l.p.libre === 0 ? 'Épuisé' : l.risque ? 'Risque de rupture' : l.alerte ? 'Seuil atteint' : 'Disponible';
const date = (l: Prevision) =>
  l.rupture
    ? l.rupture.split('-').reverse().join('/')
    : l.autonomie === null
      ? 'Non estimée'
      : 'Au-delà de 10 ans';
const duree = (l: Prevision) =>
  l.autonomie === null ? 'Non estimée' : l.autonomie === 0 && l.p.libre > 0 ? '< 1 jour' : l.autonomie + ' j';
const moyenne = (l: Prevision) => (l.moyenne > 0 && l.moyenne < 0.001 ? '< 0,001' : nombre(l.moyenne));
function Detail({ ligne: l, jours, fermer }: { ligne: Prevision; jours: number; fermer: () => void }) {
  const p = l.p;
  const q = (n: number) => qte(n, p.unite_base);
  return (
    <Modal lecture titre={'Prévision · ' + p.code} icone={ChartNoAxesCombined} fermer={fermer}>
      <p>
        <strong>{p.designation}</strong> · {p.fournisseur ?? 'Fournisseur non renseigné'}
      </p>
      <dl className="mesures">
        {[
          ['Stock libre', q(p.libre)],
          ['Réservé', q(p.reserve)],
          ['À recevoir', q(l.attendu)],
          ['Net sur ' + jours + ' j', q(l.net)],
          ['Autonomie', duree(l)],
          ['Épuisement estimé', date(l)],
          ['Seuil calculé', q(l.seuil)],
          ['Stock cible', q(p.stock_cible)],
          ['À commander', q(l.quantite)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p>
        {l.seuil > p.seuil_alerte ? (
          <>
            Seuil · {q(p.stock_securite)} de sécurité + {q(l.seuil - p.stock_securite)} sur{' '}
            {p.delai_livraison_jours} j.
          </>
        ) : (
          <>
            Seuil d’alerte retenu · {q(l.seuil)}.{' '}
            {p.delai_livraison_jours === null ? 'Délai fournisseur inconnu.' : ''}
          </>
        )}
      </p>
      <p className="mt-1">
        {l.quantite > 0 ? (
          <>
            Besoin · {q(Math.max(p.stock_cible, l.seuil))} − {q(p.libre)} libres − {q(l.attendu)} à recevoir.
          </>
        ) : l.alerte ? (
          'La cible est couverte par le stock libre et les commandes en cours.'
        ) : (
          'Stock libre supérieur au seuil.'
        )}
      </p>
    </Modal>
  );
}

export default function Previsions({ commander }: { commander?: (p: Produit, q: number) => void }) {
  const [jours, periode] = useState(30);
  const [filtre, filtrer] = useState('tous');
  const [detail, ouvrir] = useState<Prevision>();
  const { data, erreur, recharger } = useApi<Prevision[]>('/rapports/previsions?jours=' + jours, true);
  const lignes = (data ?? []).filter(
    (l) => filtre === 'tous' || (filtre === 'risque' ? l.risque : l.quantite > 0),
  );
  const csv = () =>
    exporterCsv(
      'previsions-' + jours + 'j',
      lignes.map((l) => ({
        Code: l.p.code,
        Produit: l.p.designation,
        Fournisseur: l.p.fournisseur,
        Unité: l.p.unite_base,
        'Délai (j)': l.p.delai_livraison_jours,
        'Stock libre': l.p.libre,
        Réservé: l.p.reserve,
        'Consommation nette': l.net,
        'Période (j)': jours,
        'Moyenne / jour': +l.moyenne.toFixed(6),
        'Autonomie (j)': l.autonomie,
        'Épuisement estimé': date(l),
        'Seuil calculé': l.seuil,
        'À recevoir': l.attendu,
        'À commander': l.quantite,
        'Estimation TND': +l.montant.toFixed(3),
        État: etat(l),
      })),
    );
  return (
    <section className="space-y-3">
      <div className="barre no-print filtres-pilotage">
        <select
          className="champ"
          value={jours}
          aria-label="Historique de consommation"
          onChange={(e) => periode(+e.target.value)}
        >
          {[30, 60, 90].map((n) => (
            <option value={n} key={n}>
              {n} derniers jours
            </option>
          ))}
        </select>
        <select
          className="champ"
          value={filtre}
          aria-label="Besoins"
          onChange={(e) => filtrer(e.target.value)}
        >
          <option value="tous">Tous les produits</option>
          <option value="achats">À commander</option>
          <option value="risque">Risque de rupture</option>
        </select>
        <button className="outil" aria-label="Actualiser les prévisions" onClick={recharger}>
          <RefreshCw />
        </button>
        <Bouton secondaire disabled={!lignes.length} onClick={csv}>
          <Download size={16} />
          Exporter en CSV
        </Bouton>
      </div>
      <Erreur message={erreur} />
      {data && (
        <>
          <div className="mesures synthese">
            <div>
              <span>Budget estimé</span>
              <strong>{dinars(lignes.reduce((n, l) => n + l.montant, 0))}</strong>
            </div>
            <div>
              <span>Produits à commander</span>
              <strong>{lignes.filter((l) => l.quantite > 0).length}</strong>
            </div>
            <div>
              <span>Rupture ou risque avant livraison</span>
              <strong>{lignes.filter((l) => l.risque).length}</strong>
            </div>
          </div>
        </>
      )}
      <div className="carte registre">
        <Table
          key={jours + filtre}
          attente={!data && !erreur}
          vide="Aucun produit pour ce filtre"
          colonnes={['Produit', 'Stock libre', 'Moyenne / j', 'Autonomie', 'À recevoir', 'À commander', '']}
          lignes={lignes.map((l) => {
            const { p } = l;
            const q = (n: number) => qte(n, p.unite_base);
            return [
              <div className="grid gap-1">
                <button className="lien text-left" onClick={() => ouvrir(l)}>
                  {p.code}
                </button>
                <small>{p.designation}</small>
              </div>,
              <div className="grid gap-1">
                <strong>{q(p.libre)}</strong>
                <small className={l.risque ? 'text-red-700' : ''}>{etat(l)}</small>
              </div>,
              moyenne(l) + ' ' + (p.unite_base === 'KG' ? 'kg' : 'L'),
              <div className="grid gap-1">
                <strong>{duree(l)}</strong>
                <small>
                  {p.delai_livraison_jours === null
                    ? 'Délai inconnu'
                    : 'Délai ' + p.delai_livraison_jours + ' j'}
                </small>
              </div>,
              q(l.attendu),
              <div className="grid gap-1">
                <strong>{q(l.quantite)}</strong>
                {l.quantite > 0 && <small>{dinars(l.montant)}</small>}
              </div>,
              commander && l.quantite > 0 ? (
                <Bouton secondaire onClick={() => commander(p, l.quantite)}>
                  Commander
                </Bouton>
              ) : (
                <button className="lien" onClick={() => ouvrir(l)}>
                  Détails
                </button>
              ),
            ];
          })}
        />
      </div>
      <p className="text-sm text-slate-500">
        Autonomie estimée sur {jours} jours de sorties nettes des retours, hors livraisons et péremptions
        futures. Sélectionnez un code pour consulter le calcul et la date estimée.
      </p>
      {detail && <Detail ligne={detail} jours={jours} fermer={() => ouvrir(undefined)} />}
    </section>
  );
}
