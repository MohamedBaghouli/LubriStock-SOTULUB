import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Erreur, Table, cellule } from '../components/ui';
import { dinars, exporterCsv, nombre, qte, useApi } from '../lib';
import './pilotage.css';

type Total = { L: number; KG: number; cout: number };
type Ligne = { atelier: string; code: string; machine: string; actuel: Total; precedent: Total };
type Periode = { du: string; au: string };
type Bilan = { periode: Periode; avant: Periode; lignes: Ligne[] };
const periode = (p: Periode) => [p.du, p.au].map((d) => d.split('-').reverse().join('/')).join(' – ');
const arrondi = (v: number) => Math.round(v * 1000) / 1000;
const somme = (lignes: Ligne[], k: 'actuel' | 'precedent') =>
  lignes.reduce(
    (t, l) => ({
      L: arrondi(t.L + l[k].L),
      KG: arrondi(t.KG + l[k].KG),
      cout: t.cout + l[k].cout,
    }),
    { L: 0, KG: 0, cout: 0 },
  );
const ecart = (a: number, b: number) => arrondi(a - b);
const signe = (n: number) => (n > 0 ? '+' : '');

export default function Finances() {
  const courant = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' })
    .format(new Date())
    .slice(0, 7);
  const [mois, choisir] = useState(courant);
  const [atelier, filtrer] = useState('');
  const { data, erreur } = useApi<Bilan>('/rapports/finances?mois=' + (mois || courant));
  const groupes = new Map<string, Ligne[]>();
  for (const l of data?.lignes ?? []) {
    if (!groupes.has(l.atelier)) groupes.set(l.atelier, []);
    groupes.get(l.atelier)!.push(l);
  }
  const lignes = atelier
    ? (groupes.get(atelier) ?? [])
    : [...groupes]
        .map(([a, l]) => ({
          atelier: a,
          code: '',
          machine: '',
          actuel: somme(l, 'actuel'),
          precedent: somme(l, 'precedent'),
        }))
        .sort((a, b) => b.actuel.cout - a.actuel.cout);
  const actuel = somme(lignes, 'actuel');
  const avant = somme(lignes, 'precedent');
  const diff = ecart(actuel.cout, avant.cout);
  const max = Math.max(1, ...lignes.map((l) => Math.abs(l.actuel.cout)));
  function exporter() {
    if (!data) return;
    exporterCsv(
      'bilan-' + (mois || courant),
      lignes.map((l) => ({
        Période: periode(data.periode),
        Comparaison: periode(data.avant),
        Atelier: l.atelier,
        ...(atelier ? { Code: l.code, Équipement: l.machine } : {}),
        Litres: l.actuel.L,
        'Litres précédents': l.precedent.L,
        Kilogrammes: l.actuel.KG,
        'Kilogrammes précédents': l.precedent.KG,
        'Coût TND': arrondi(l.actuel.cout),
        'Coût précédent TND': arrondi(l.precedent.cout),
        'Écart TND': ecart(l.actuel.cout, l.precedent.cout),
      })),
    );
  }
  return (
    <section className="space-y-3">
      <BarreFiltres
        label={tr("Filtres et actions du bilan mensuel")}
        dates={[{ label: tr('Mois du bilan'), type: 'month', value: mois, min: '1000-01', max: courant, onChange: v => { choisir(v); filtrer(''); } }]}
        filtres={[{ label: tr('Atelier'), value: atelier, onChange: filtrer, options: [
          { value: '', label: tr('Tous les ateliers') }, ...[...groupes.keys()].sort().map(value => ({ value, label: value })),
        ] }]}
        actions={[
          { label: tr('Exporter en CSV'), icon: <Download className="size-4" />, isDisabled: !lignes.length, onClick: exporter },
          { label: tr('Imprimer'), icon: <Printer className="size-4" />, isDisabled: !lignes.length, onClick: () => window.print() },
        ]}
      />
      <Erreur message={erreur} />
      {!erreur && !data && <p role="status">{tr("Chargement du bilan…")}</p>}
      {data && (
        <>
          <header className="flex items-baseline flex-wrap justify-between gap-1">
            <h2 className="font-semibold">{tr("Coût net ·")} {atelier || tr('Tous les ateliers')}</h2>
            <p className="text-sm text-slate-500">
              {periode(data.periode)} {tr("· Comparé au")} {periode(data.avant)}
            </p>
          </header>
          <div className="mesures synthese">
            <div>
              <span>{tr("Coût de la période")}</span>
              <strong>{dinars(actuel.cout)}</strong>
              <small>{tr("Précédent ·")} {dinars(avant.cout)}</small>
            </div>
            <div>
              <span>{tr("Écart de coût")}</span>
              <strong>
                {signe(diff)}
                {dinars(diff)}
              </strong>
              <small>
                {avant.cout > 0
                  ? signe(diff) + nombre(Math.round((diff / avant.cout) * 1000) / 10) + ' %'
                  : avant.cout === 0
                    ? tr('Coût précédent nul')
                    : tr('Coût précédent négatif')}
              </small>
            </div>
            <div>
              <span>{tr("Consommation nette")}</span>
              <strong>
                {qte(actuel.L, 'L')} · {qte(actuel.KG, 'KG')}
              </strong>
              <small>
                {tr("Précédent ·")} {qte(avant.L, 'L')} · {qte(avant.KG, 'KG')}
              </small>
            </div>
          </div>
          <section className="carte registre">
            <Table
              key={atelier + mois}
              colonnes={[
                atelier ? tr('Équipement') : tr('Atelier'),
                tr('Litres'),
                tr('Kilogrammes'),
                tr('Coût précédent'),
                tr('Coût net'),
                tr('Écart'),
              ]}
              vide={tr("Aucune sortie ni aucun retour sur les deux périodes")}
              lignes={lignes.map((l) => {
                const delta = ecart(l.actuel.cout, l.precedent.cout);
                return [
                  cellule(atelier ? l.code : l.atelier, atelier ? (
                    <div className="grid">
                      <strong>{l.code}</strong>
                      <small>{l.machine}</small>
                    </div>
                  ) : (
                    <a
                      href="#/rapports/finances"
                      className="lien"
                      onClick={(e) => {
                        e.preventDefault();
                        filtrer(l.atelier);
                      }}
                    >
                      {l.atelier}
                    </a>
                  )),
                  cellule(l.actuel.L, nombre(l.actuel.L)),
                  cellule(l.actuel.KG, nombre(l.actuel.KG)),
                  cellule(l.precedent.cout, dinars(l.precedent.cout)),
                  cellule(l.actuel.cout, <div className="cout-atelier">
                    <strong>{dinars(l.actuel.cout)}</strong>
                    <span aria-hidden="true" style={{ width: (Math.abs(l.actuel.cout) / max) * 100 + '%' }} />
                  </div>),
                  cellule(delta, signe(delta) + dinars(delta)),
                ];
              })}
            />
          </section>
          <p className="text-sm text-slate-500">
            {tr("Sorties moins retours au coût historique.")}{' '}
            {atelier ? '' : tr('Sélectionnez un atelier pour voir les équipements. ')}{tr("Pour le mois en cours, le comparatif s’arrête au même jour du mois précédent, si disponible.")}
          </p>
        </>
      )}
    </section>
  );
}
