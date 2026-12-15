import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Bouton, Erreur, Table } from '../components/ui';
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
      <div className="barre no-print filtres-pilotage">
        <input
          className="champ"
          type="month"
          aria-label="Mois du bilan"
          value={mois}
          max={courant}
          min="1000-01"
          onChange={(e) => {
            choisir(e.target.value);
            filtrer('');
          }}
        />
        <select
          className="champ"
          aria-label="Atelier"
          value={atelier}
          onChange={(e) => filtrer(e.target.value)}
        >
          <option value="">Tous les ateliers</option>
          {[...groupes.keys()].sort().map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <Bouton secondaire disabled={!lignes.length} onClick={exporter}>
          <Download size={16} />
          Exporter en CSV
        </Bouton>
        <Bouton secondaire disabled={!lignes.length} onClick={() => window.print()}>
          <Printer size={16} />
          Imprimer
        </Bouton>
      </div>
      <Erreur message={erreur} />
      {!erreur && !data && <p role="status">Chargement du bilan…</p>}
      {data && (
        <>
          <header className="flex items-baseline flex-wrap justify-between gap-1">
            <h2 className="font-semibold">Coût net · {atelier || 'Tous les ateliers'}</h2>
            <p className="text-sm text-slate-500">
              {periode(data.periode)} · Comparé au {periode(data.avant)}
            </p>
          </header>
          <div className="mesures synthese">
            <div>
              <span>Coût de la période</span>
              <strong>{dinars(actuel.cout)}</strong>
              <small>Précédent · {dinars(avant.cout)}</small>
            </div>
            <div>
              <span>Écart de coût</span>
              <strong>
                {signe(diff)}
                {dinars(diff)}
              </strong>
              <small>
                {avant.cout > 0
                  ? signe(diff) + nombre(Math.round((diff / avant.cout) * 1000) / 10) + ' %'
                  : avant.cout === 0
                    ? 'Coût précédent nul'
                    : 'Coût précédent négatif'}
              </small>
            </div>
            <div>
              <span>Consommation nette</span>
              <strong>
                {qte(actuel.L, 'L')} · {qte(actuel.KG, 'KG')}
              </strong>
              <small>
                Précédent · {qte(avant.L, 'L')} · {qte(avant.KG, 'KG')}
              </small>
            </div>
          </div>
          <section className="carte registre">
            <Table
              key={atelier + mois}
              colonnes={[
                atelier ? 'Équipement' : 'Atelier',
                'Litres',
                'Kilogrammes',
                'Coût précédent',
                'Coût net',
                'Écart',
              ]}
              vide="Aucune sortie ni aucun retour sur les deux périodes"
              lignes={lignes.map((l) => {
                const delta = ecart(l.actuel.cout, l.precedent.cout);
                return [
                  atelier ? (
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
                  ),
                  nombre(l.actuel.L),
                  nombre(l.actuel.KG),
                  dinars(l.precedent.cout),
                  <div className="cout-atelier">
                    <strong>{dinars(l.actuel.cout)}</strong>
                    <span aria-hidden="true" style={{ width: (Math.abs(l.actuel.cout) / max) * 100 + '%' }} />
                  </div>,
                  signe(delta) + dinars(delta),
                ];
              })}
            />
          </section>
          <p className="text-sm text-slate-500">
            Sorties moins retours au coût historique.{' '}
            {atelier ? '' : 'Sélectionnez un atelier pour voir les équipements. '}Pour le mois en cours, le
            comparatif s’arrête au même jour du mois précédent, si disponible.
          </p>
        </>
      )}
    </section>
  );
}
