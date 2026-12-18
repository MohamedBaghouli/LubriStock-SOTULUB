import { tr, locale } from './i18';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export const nombre = (n: number) => n.toLocaleString(locale(), { maximumFractionDigits: 3 });
export const unite = (u: string) => (u === 'KG' ? 'kg' : 'L');
export const qte = (n: number, u: string) => `${nombre(n)} ${unite(u)}`;
export const dinars = (n: number) =>
  `${n.toLocaleString(locale(), { minimumFractionDigits: 3, maximumFractionDigits: 3 })} TND`;
export const jour = (d: string | null) => (d ? new Date(d).toLocaleDateString(locale()) : '—');
const intitules: Record<string, string> = {
  ISO_VG: 'ISO VG',
  NLGI: 'NLGI',
  SAE: 'SAE',
  KG: 'kg',
  MINERALE: 'Minérale',
  SEMI_SYNTHETIQUE: 'Semi-synthétique',
  SYNTHETIQUE: 'Synthétique',
  HUILE_ENGRENAGE: 'Huile pour engrenages',
  FLUIDE_DE_COUPE: 'Fluide de coupe',
  ADMIN: 'Administrateur',
  GESTIONNAIRE_STOCK: 'Gestionnaire de stock',
  ENTREE: 'Entrée',
  RECEPTION: 'Réception',
};
export const libelle = (v: string) => tr(intitules[v] ?? v.charAt(0) + v.slice(1).toLowerCase().replaceAll('_', ' '));

/** Loads a GET endpoint; `recharger` refreshes after a change. */
export function useApi<T>(chemin: string | null, exigerVersionCourante = false) {
  const [resultat, setResultat] = useState<{ chemin: string; valeur: T; version: number }>();
  const [erreur, setErreur] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!chemin) {
      setResultat(undefined);
      setErreur('');
      return;
    }
    let actif = true;
    setErreur('');
    api<T>(chemin)
      .then((valeur) => actif && setResultat({ chemin, valeur, version }))
      .catch((e: Error) => actif && setErreur(e.message));
    return () => {
      actif = false;
    };
  }, [chemin, version]);
  // Ne pas rouvrir une ancienne révision pendant le rafraîchissement des fiches modifiables.
  const data = resultat?.chemin === chemin && (!exigerVersionCourante || resultat.version === version)
    ? resultat.valeur : undefined;
  return { data, erreur, recharger: useCallback(() => setVersion((v) => v + 1), []) };
}

/** CSV with ";" and BOM so French Excel opens it correctly; formulas are neutralised. */
export function exporterCsv(nom: string, lignes: Record<string, unknown>[]) {
  if (!lignes.length) return;
  const cellule = (v: unknown) => {
    let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '');
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const cles = Object.keys(lignes[0]);
  const csv = [cles.map(cellule).join(';'), ...lignes.map((l) => cles.map((c) => cellule(l[c])).join(';'))].join(
    '\r\n',
  );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${nom}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
