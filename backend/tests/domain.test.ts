import { jourDepot } from '../src/domain/calendrier';
import { bilan, comparaison, coutsJournaliers, prevoir } from '../src/domain/pilotage';
import test from 'node:test';
import assert from 'node:assert/strict';
import { consommer, transferer, total, versMilli } from '../src/domain/stock';
import { allouerFefo, derogeFefo, statutDluo, niveauStock, Candidat } from '../src/domain/fefo';

const now = new Date('2026-11-26T12:00:00Z');

const d = (s: string) => new Date(s);
const c = (stockId: number, dluo: string | null, disponible: number): Candidat => ({
  stockId,
  dluo: dluo ? d(dluo) : null,
  dateReception: d('2026-01-01'),
  disponible,
});

test('Coûts nets et moyenne sur sept jours, retours et jours sans mouvement compris', () => {
  const debut = jourDepot(now);
  const points = coutsJournaliers([
    { jour: debut - 6, cout: 21 },
    { jour: debut, cout: 7 },
    { jour: debut, cout: -14 },
    { jour: debut + 2, cout: 14 },
  ], debut, debut + 2);
  assert.deepEqual(points.map(p => p.cout), [-7, 0, 14]);
  assert.deepEqual(points.map(p => p.moyenne), [2, -1, 1]);
  assert.equal(points[0].date.toISOString(), '2026-11-26T00:00:00.000Z');
});

test('conversion without floating point drift', () => {
  assert.equal(versMilli(0.4) * 3, 1200);
  assert.equal(versMilli('208'), 208000);
});

test('consumption uses the opened drum first', () => {
  assert.deepEqual(consommer({ pleins: 2, entame: 50 }, 208, 30), { pleins: 2, entame: 20 });
  assert.deepEqual(consommer({ pleins: 2, entame: 50 }, 208, 60), { pleins: 1, entame: 198 });
  assert.deepEqual(consommer({ pleins: 2, entame: 0 }, 208, 416), { pleins: 0, entame: 0 });
  assert.throws(() => consommer({ pleins: 1, entame: 0 }, 208, 209), /insuffisant/);
  assert.throws(() => consommer({ pleins: 1, entame: 0 }, 208, 0));
});

test('transfer keeps sealed drums sealed and conserves quantity', () => {
  const t = transferer({ pleins: 3, entame: 50 }, 208, 416);
  assert.deepEqual(t, { pleins: 2, entame: 0, reste: { pleins: 1, entame: 50 } });
  for (let q = 1; q <= 45; q++) {
    const r = transferer({ pleins: 4, entame: 5 }, 10, q);
    assert.equal(r.pleins * 10 + r.entame + total(r.reste, 10), 45);
    assert.ok(r.reste.pleins >= 0 && r.reste.entame >= 0);
  }
});

test('FEFO: earliest DLUO first, expired excluded, no DLUO last', () => {
  const stocks = [c(1, null, 100), c(2, '2027-06-01', 100), c(3, '2026-12-15', 40), c(4, '2026-10-01', 500)];
  assert.deepEqual(allouerFefo(stocks, 90, now), [
    { stockId: 3, quantite: 40 },
    { stockId: 2, quantite: 50 },
  ]);
  assert.throws(() => allouerFefo(stocks, 241, now), /insuffisant/);
});

test('FEFO derogation detection', () => {
  const stocks = [c(1, '2026-12-15', 40), c(2, '2027-06-01', 100)];
  assert.equal(derogeFefo(stocks, [{ stockId: 2, quantite: 10 }], now), true);
  assert.equal(derogeFefo(stocks, [{ stockId: 1, quantite: 10 }], now), false);
  assert.equal(
    derogeFefo(
      stocks,
      [
        { stockId: 1, quantite: 40 },
        { stockId: 2, quantite: 5 },
      ],
      now,
    ),
    false,
  );
});

test('expiry status and thresholds', () => {
  assert.equal(statutDluo(d('2026-11-26'), now), 'EXPIRE_BIENTOT');
  assert.equal(statutDluo(d('2026-11-25'), now), 'EXPIRE');
  assert.equal(statutDluo(d('2027-06-01'), now), 'OK');
  assert.equal(niveauStock(100, 100, 50), 'ALERTE');
  assert.equal(niveauStock(50, 100, 50), 'SECURITE');
  assert.equal(niveauStock(101, 100, 50), 'OK');
});
test('Prévision sur stock libre, délai et livraisons en attente', () => {
  const p = {
    libre: 45,
    seuil_alerte: 30,
    stock_securite: 10,
    stock_cible: 100,
    delai_livraison_jours: 10,
    prix_unitaire: 2.5,
  };
  const r = prevoir(p, 150000, 20000, 30, d('2026-12-29'));
  assert.deepEqual(
    [r.autonomie, r.rupture, r.seuil, r.quantite, r.montant, r.risque],
    [9, '2027-01-07', 60, 35, 87.5, true],
  );
  assert.equal(prevoir(p, 150000, 55000, 30, now).quantite, 0);
  assert.equal(prevoir(p, -10000, 0, 30, now).autonomie, null);
  assert.equal(prevoir({ ...p, libre: 0 }, 0, 0, 30, now).autonomie, 0);
  assert.equal(prevoir({ ...p, delai_livraison_jours: null }, 150000, 0, 30, now).alerte, false);
});
test('Calendrier du dépôt, mois clos et comparaison à date', () => {
  assert.equal(statutDluo(d('2026-12-14'), d('2026-12-14T23:00:00Z')), 'EXPIRE');
  const j = jourDepot(d('2026-12-14T23:00:00Z'));
  const p = comparaison('2026-12', j);
  assert.equal(p.avant.au, '2026-11-15');
  assert.equal(p.periode.au, '2026-12-15');
  assert.equal(comparaison('2024-03', j).avant.au, '2024-02-29');
  assert.equal(comparaison('2026-01', j).avant.du, '2025-12-01');
  const l = {
    jour: j,
    atelier: 'Usine',
    machine: 'M',
    machineId: 1,
    code: 'M1',
    unite: 'L' as const,
    quantite: 4,
    cout: 20,
  };
  const r = bilan(
    [
      l,
      { ...l, quantite: -1, cout: -5 },
      { ...l, unite: 'KG' },
      { ...l, jour: p.finPrecedent },
      { ...l, jour: p.finPrecedent + 1 },
    ],
    p,
  );
  assert.deepEqual(r.lignes[0].actuel, { cout: 35, L: 3, KG: 4 });
  assert.deepEqual(r.lignes[0].precedent, { cout: 20, L: 4, KG: 0 });
});
