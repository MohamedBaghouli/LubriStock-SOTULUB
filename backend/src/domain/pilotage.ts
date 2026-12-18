import { JOUR } from './calendrier';
import { depuisMilli, versMilli } from './stock';

// Les six jours avant la période alimentent uniquement la première moyenne mobile.
export function coutsJournaliers(lignes: { jour: number; cout: number }[], debut: number, fin: number) {
  const jours = Array<number>(fin - debut + 7).fill(0);
  for (const ligne of lignes) jours[ligne.jour - debut + 6] += ligne.cout;
  return jours.slice(6).map((cout, i) => ({
    date: new Date((debut + i) * JOUR),
    cout,
    moyenne: jours.slice(i, i + 7).reduce((s, c) => s + c, 0) / 7,
  }));
}

type Parametres = {
  libre: number;
  seuil_alerte: number;
  stock_securite: number;
  stock_cible: number;
  delai_livraison_jours: number | null;
  prix_unitaire: number;
};

// La couverture ne suppose aucune livraison avant épuisement. Un reliquat de
// commande réduit la quantité à acheter, sans masquer une urgence de livraison.
export function prevoir(p: Parametres, netMilli: number, attenduMilli: number, jours: number, date: Date) {
  const libre = versMilli(p.libre);
  const consommation = Math.max(0, netMilli);
  const delai = p.delai_livraison_jours;
  const pendantDelai = Math.ceil((consommation * (delai ?? 0)) / jours);
  const seuil = Math.max(versMilli(p.seuil_alerte), versMilli(p.stock_securite) + pendantDelai);
  const alerte = libre <= seuil;
  const objectif = Math.max(versMilli(p.stock_cible), seuil);
  const quantite = depuisMilli(alerte ? Math.max(0, objectif - libre - attenduMilli) : 0);
  const autonomie = libre === 0 ? 0 : consommation ? Math.floor((libre * jours) / consommation) : null;
  const rupture =
    autonomie !== null && autonomie <= 3650
      ? new Date(date.getTime() + autonomie * 86400000).toISOString().slice(0, 10)
      : null;
  const risque = libre === 0 || (delai !== null && consommation > 0 && libre * jours <= consommation * delai);
  return {
    alerte,
    risque,
    autonomie,
    rupture,
    net: depuisMilli(netMilli),
    moyenne: consommation / 1000 / jours,
    seuil: depuisMilli(seuil),
    attendu: depuisMilli(attenduMilli),
    quantite,
    montant: quantite * p.prix_unitaire,
  };
}

const iso = (n: number) => new Date(n * JOUR).toISOString().slice(0, 10);

// Mois clos complets. Pour le mois courant, prendre le même nombre de jours
// du mois précédent dans la limite des jours disponibles.
export function comparaison(mois: string, aujourdhui: number) {
  const debut = Date.parse(mois + '-01T00:00:00Z') / JOUR;
  const date = new Date(debut * JOUR);
  const voisin = (n: number) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1) / JOUR;
  const finMois = voisin(1) - 1;
  const fin = Math.min(finMois, aujourdhui);
  const precedent = voisin(-1);
  const finPrecedent = fin === finMois ? debut - 1 : Math.min(debut - 1, precedent + fin - debut);
  return {
    debut,
    fin,
    precedent,
    finPrecedent,
    periode: { du: iso(debut), au: iso(fin) },
    avant: { du: iso(precedent), au: iso(finPrecedent) },
  };
}

type Ligne = {
  jour: number;
  atelier: string;
  machine: string;
  machineId: number | null;
  code: string;
  unite: 'L' | 'KG';
  quantite: number;
  cout: number;
};
const cumul = () => ({ L: 0, KG: 0, cout: 0 });
function ajouter(total: ReturnType<typeof cumul>, l: Ligne) {
  total[l.unite] = depuisMilli(versMilli(total[l.unite]) + versMilli(l.quantite));
  total.cout += l.cout;
}
export function bilan(lignes: Ligne[], plage: ReturnType<typeof comparaison>) {
  const groupe = (l: Ligne) => ({
    atelier: l.atelier,
    code: l.code,
    machine: l.machine,
    actuel: cumul(),
    precedent: cumul(),
  });
  const groupes = new Map<number | null, ReturnType<typeof groupe>>();
  for (const l of lignes) {
    const dansMois = l.jour >= plage.debut && l.jour <= plage.fin;
    if (!dansMois && (l.jour < plage.precedent || l.jour > plage.finPrecedent)) continue;
    const g = groupes.get(l.machineId) ?? groupe(l);
    ajouter(dansMois ? g.actuel : g.precedent, l);
    groupes.set(l.machineId, g);
  }
  return {
    periode: plage.periode,
    avant: plage.avant,
    lignes: [...groupes.values()].sort((a, b) => b.actuel.cout - a.actuel.cout),
  };
}
