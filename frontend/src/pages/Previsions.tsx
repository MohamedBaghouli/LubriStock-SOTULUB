import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useState } from 'react';
import { Download, ChartNoAxesCombined, RefreshCw } from 'lucide-react';
import { Bouton, Erreur, Table, cellule } from '../components/ui';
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
  montant?: number;
};
const etat = (l: Prevision) =>
  l.p.libre === 0 ? tr('Épuisé') : l.risque ? tr('Risque de rupture') : l.alerte ? tr('Seuil atteint') : tr('Disponible');
const date = (l: Prevision) =>
  l.rupture
    ? l.rupture.split('-').reverse().join('/')
    : l.autonomie === null
      ? tr('Non estimée')
      : tr('Au-delà de 10 ans');
const duree = (l: Prevision) =>
  l.autonomie === null ? tr('Non estimée') : l.autonomie === 0 && l.p.libre > 0 ? '< 1 jour' : l.autonomie + tr(' j');
const moyenne = (l: Prevision) => (l.moyenne > 0 && l.moyenne < 0.001 ? '< 0,001' : nombre(l.moyenne));
function Detail({ ligne: l, jours, fermer }: { ligne: Prevision; jours: number; fermer: () => void }) {
  const p = l.p;
  const q = (n: number) => qte(n, p.unite_base);
  return (
    <Modal lecture titre={tr('Prévision · ') + p.code} icone={ChartNoAxesCombined} fermer={fermer}>
      <p>
        <strong>{p.designation}</strong> · {p.fournisseur ?? tr('Fournisseur non renseigné')}
      </p>
      <dl className="mesures">
        {[
          [tr('Stock libre'), q(p.libre)],
          [tr('Réservé'), q(p.reserve)],
          [tr('À recevoir'), q(l.attendu)],
          [tr('Net sur ') + jours + tr(' j'), q(l.net)],
          [tr('Autonomie'), duree(l)],
          [tr('Épuisement estimé'), date(l)],
          [tr('Seuil calculé'), q(l.seuil)],
          [tr('Stock cible'), q(p.stock_cible)],
          [tr('À commander'), q(l.quantite)],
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
            {tr("Seuil ·")} {q(p.stock_securite)} {tr("de sécurité +")} {q(l.seuil - p.stock_securite)} {tr("sur")}{' '}
            {p.delai_livraison_jours} {tr("j.")}
          </>
        ) : (
          <>
            {tr("Seuil d’alerte retenu ·")} {q(l.seuil)}.{' '}
            {p.delai_livraison_jours === null ? tr('Délai fournisseur inconnu.') : ''}
          </>
        )}
      </p>
      <p className="mt-1">
        {l.quantite > 0 ? (
          <>
            {tr("Besoin ·")} {q(Math.max(p.stock_cible, l.seuil))} − {q(p.libre)} {tr("libres −")} {q(l.attendu)} {tr("à recevoir.")}
          </>
        ) : l.alerte ? (
          tr('La cible est couverte par le stock libre et les commandes en cours.')
        ) : (
          tr('Stock libre supérieur au seuil.')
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
        ...(l.montant !== undefined && { 'Estimation TND': +l.montant.toFixed(3) }),
        État: etat(l),
      })),
    );
  return (
    <section className="space-y-3">
      <BarreFiltres
        label={tr("Filtres et actions des prévisions")}
        filtres={[
          { label: tr('Historique de consommation'), value: jours, onChange: v => periode(+v), options: [30, 60, 90].map(n => ({ value: String(n), label: tr('{n} derniers jours', { n }) })) },
          { label: tr('Besoins'), value: filtre, onChange: filtrer, options: [
            { value: 'tous', label: tr('Tous les produits') }, { value: 'achats', label: tr('À commander') }, { value: 'risque', label: tr('Risque de rupture') },
          ] },
        ]}
        actions={[
          { label: tr('Actualiser les prévisions'), icon: <RefreshCw className="size-4" />, isIconOnly: true, tooltip: tr('Actualiser'), onClick: recharger },
          { label: tr('Exporter en CSV'), icon: <Download className="size-4" />, isDisabled: !lignes.length, onClick: csv },
        ]}
      />
      <Erreur message={erreur} />
      {data && (
        <>
          <div className="mesures synthese">
            <div>
              <span>{tr(commander ? "Budget estimé" : "Produits")}</span>
              <strong>{commander ? dinars(lignes.reduce((n, l) => n + (l.montant ?? 0), 0)) : lignes.length}</strong>
            </div>
            <div>
              <span>{tr("Produits à commander")}</span>
              <strong>{lignes.filter((l) => l.quantite > 0).length}</strong>
            </div>
            <div>
              <span>{tr("Rupture ou risque avant livraison")}</span>
              <strong>{lignes.filter((l) => l.risque).length}</strong>
            </div>
          </div>
        </>
      )}
      <div className="carte registre">
        <Table
          key={jours + filtre}
          attente={!data && !erreur}
          vide={tr("Aucun produit pour ce filtre")}
          colonnes={[tr('Produit'), tr('Stock libre'), tr('Moyenne / j'), tr('Autonomie'), tr('À recevoir'), tr('À commander'), '']}
          lignes={lignes.map((l) => {
            const { p } = l;
            const q = (n: number) => qte(n, p.unite_base);
            return [
              cellule(p.code, <div className="grid gap-1">
                <button className="lien text-left" onClick={() => ouvrir(l)}>
                  {p.code}
                </button>
                <small>{p.designation}</small>
              </div>),
              cellule(p.libre, <div className="grid gap-1">
                <strong>{q(p.libre)}</strong>
                <small className={l.risque ? 'text-red-700' : ''}>{etat(l)}</small>
              </div>),
              cellule(l.moyenne, moyenne(l) + ' ' + (p.unite_base === 'KG' ? 'kg' : 'L')),
              cellule(l.autonomie, <div className="grid gap-1">
                <strong>{duree(l)}</strong>
                <small>
                  {p.delai_livraison_jours === null
                    ? tr('Délai inconnu')
                    : tr('Délai ') + p.delai_livraison_jours + tr(' j')}
                </small>
              </div>),
              cellule(l.attendu, q(l.attendu)),
              cellule(l.quantite, <div className="grid gap-1">
                <strong>{q(l.quantite)}</strong>
                {l.quantite > 0 && l.montant !== undefined && <small>{dinars(l.montant)}</small>}
              </div>),
              commander && l.quantite > 0 ? (
                <Bouton secondaire onClick={() => commander(p, l.quantite)}>
                  {tr("Commander")}
                </Bouton>
              ) : (
                <button className="lien" onClick={() => ouvrir(l)}>
                  {tr("Détails")}
                </button>
              ),
            ];
          })}
        />
      </div>
      <p className="text-sm text-slate-500">
        {tr("Autonomie estimée sur")} {jours} {tr("jours de sorties nettes des retours, hors livraisons et péremptions futures. Sélectionnez un code pour consulter le calcul et la date estimée.")}
      </p>
      {detail && <Detail ligne={detail} jours={jours} fermer={() => ouvrir(undefined)} />}
    </section>
  );
}
