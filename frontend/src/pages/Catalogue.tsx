import Archiver, { TableSelection } from '../components/Archiver';
import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { Package, Paperclip, Plus, Pencil, Ellipsis, Download, ChevronDown } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useState } from 'react';
import { api } from '../api';
import { Badge, Bouton, Champ, Erreur, Formulaire, Table, cellule } from '../components/ui';
import { libelle, qte, useApi, exporterCsv, dinars, jour } from '../lib';
import type { Fournisseur, Produit, User } from '../types';

const CATEGORIES = [
  'HUILE_MOTEUR',
  'HUILE_HYDRAULIQUE',
  'HUILE_ENGRENAGE',
  'GRAISSE',
  'FLUIDE_DE_COUPE',
  'HUILE_DE_BASE',
  'AUTRE',
];
const options = (l: string[]) =>
  l.map((v) => (
    <option key={v} value={v}>
      {v === 'L' ? tr('Litre (L)') : v === 'KG' ? tr('Kilogramme (kg)') : libelle(v)}
    </option>
  ));

export default function Catalogue({
  user,
  produitId,
  etatInitial,
}: {
  user: User;
  produitId: number;
  etatInitial: string;
}) {
  const produits = useApi<(Produit & { archivable?: boolean })[]>('/produits?archivage=1');
  const peutModifier = user.role === 'GESTIONNAIRE_STOCK';
  const fournisseurs = useApi<Fournisseur[]>(peutModifier ? '/fournisseurs' : null);
  const [recherche, setRecherche] = useState('');
  const [selection, selectionner] = useState(produitId);
  const [niveau, filtrer] = useState(
    ['OK', 'ALERTE', 'SECURITE', 'SEUIL', 'RUPTURE'].includes(etatInitial) ? etatInitial : '',
  );
  const [fiche, voir] = useState<Produit>();
  const documents = location.hash.split('?')[0] === '#/catalogue/documents';
  const [document, modifierDocument] = useState<Produit>();
  const [manquants, limiter] = useState(false);
  const [categorie, setCategorie] = useState('');
  const [edition, setEdition] = useState<Produit | 'nouveau'>();
  const p = edition === 'nouveau' ? undefined : edition;

  const filtres = (produits.data ?? []).filter(
    (x) =>
      x.actif &&
      (!selection || x.id === selection) &&
      (!documents || !manquants || !x.ft_url || !x.fds_url) &&
      (!niveau || (niveau === 'RUPTURE' ? x.quantite === 0 : niveau === 'SEUIL' ? x.niveau !== 'OK' : niveau === x.niveau)) &&
      (!categorie || x.categorie === categorie) &&
      `${x.code} ${x.designation} ${x.marque} ${x.grade ?? ''}`
        .toLowerCase()
        .includes(recherche.toLowerCase()),
  );

  const exemples: Partial<Record<keyof Produit, string>> = {
    code: 'HYD-046',
    designation: tr('Huile hydraulique'),
    marque: 'SOTULUB',
    grade: '46',
  };
  const texte = (name: keyof Produit, label: string, requis = true, type = 'text') => (
    <Champ label={label}>
      <input
        className="champ"
        name={name}
        type={type}
        step={type === 'number' ? '0.001' : undefined}
        min={type === 'number' ? 0 : undefined}
        placeholder={exemples[name] ? tr('Ex. ') + exemples[name] : type === 'number' ? '0' : undefined}
        required={requis}
        defaultValue={
          name === 'fds_revision' ? (p?.fds_revision?.slice(0, 10) ?? '') : String(p?.[name] ?? '')
        }
      />
    </Champ>
  );
  const choix = (name: keyof Produit, label: string, valeurs: string[]) => (
    <Champ label={label}>
      <select className="champ" name={name} required defaultValue={String(p?.[name] ?? valeurs[0])}>
        {options(valeurs)}
      </select>
    </Champ>
  );

  const exporter = () => {
    if (documents) {
      exporterCsv('documents-techniques', filtres.map(x => ({
        Code: x.code,
        Produit: x.designation,
        'Fiche technique': x.ft_url,
        'Fiche de sécurité': x.fds_url,
        'Révision FDS': jour(x.fds_revision),
      })));
    } else {
      exporterCsv('catalogue', filtres.map(p => ({
        Code: p.code,
        Désignation: p.designation,
        Marque: p.marque,
        Catégorie: libelle(p.categorie),
        Grade: p.grade,
        Stock: p.quantite,
        Réservé: p.reserve,
        Libre: p.libre,
        Unité: p.unite_base,
        État: p.niveau === 'OK' ? tr('Disponible') : p.niveau === 'ALERTE' ? tr('Stock bas') : tr('Stock critique'),
        Seuil: p.seuil_alerte,
        'Stock cible': p.stock_cible,
      })));
    }
  };
  const filtresActifs = recherche || selection || categorie || niveau || (documents && manquants);
  const barreCatalogue = (
    <BarreFiltres
      label={tr("Filtres et actions du catalogue")}
      recherche={{ nom: tr('Rechercher dans le catalogue'), placeholder: tr('Code, produit, marque…'), valeur: recherche, modifier: v => { selectionner(0); setRecherche(v); } }}
      filtres={documents ? [] : [
        { label: tr('Catégorie'), value: categorie, onChange: setCategorie, hasSearch: true, options: [
          { value: '', label: tr('Toutes les catégories') }, ...CATEGORIES.map(value => ({ value, label: libelle(value) })),
        ] },
        { label: tr('État du stock'), value: niveau, onChange: filtrer, options: [
          { value: '', label: tr('Tous les états') }, { value: 'OK', label: tr('Disponible') }, { value: 'SEUIL', label: tr('Sous le seuil') },
          { value: 'RUPTURE', label: tr('Produits en rupture') }, { value: 'ALERTE', label: tr('Stock bas') }, { value: 'SECURITE', label: tr('Stock critique') },
        ] },
      ]}
      cases={documents ? [{ label: tr('Documents manquants'), value: manquants, onChange: limiter }] : []}
      reinitialiser={filtresActifs ? () => { setRecherche(''); selectionner(0); setCategorie(''); filtrer(''); limiter(false); } : undefined}
      actions={[
        { label: tr('Exporter'), icon: <Download className="size-4" />, isDisabled: !filtres.length, tooltip: tr('Exporter les résultats filtrés en CSV'), onClick: exporter },
        peutModifier && { label: tr('Nouveau produit'), variant: 'primary', icon: <Plus className="size-4" />, onClick: () => setEdition('nouveau') },
      ]}
    />
  );

  return (
    <section className="catalogue">
      <nav className="onglets no-print mb-3">
        <button aria-pressed={!documents} onClick={() => (location.hash = '/catalogue')}>
          {tr("Produits")}
        </button>
        <button aria-pressed={documents} onClick={() => (location.hash = '/catalogue/documents')}>
          {tr("Documents techniques")}
        </button>
      </nav>
      {document && (
        <Modal
          titre={tr('Documents · ') + document.code}
          icone={Paperclip}
          fermer={() => modifierDocument(undefined)}
        >
          <Formulaire
            bouton={tr("Enregistrer")}
            apres={() => {
              modifierDocument(undefined);
              produits.recharger();
            }}
            action={async (v) => {
              await api('/produits/' + document.id + '/documents', 'PUT', {
                ft_url: v.ft_url ?? null,
                fds_url: v.fds_url ?? null,
                fds_revision: v.fds_revision ?? null,
              });
            }}
          >
            <Champ label={tr("Lien de la fiche technique")}>
              <input
                type="url"
                placeholder="https://"
                name="ft_url"
                className="champ"
                defaultValue={document.ft_url ?? ''}
              />
            </Champ>
            <Champ label={tr("Lien de la fiche de sécurité")}>
              <input
                type="url"
                placeholder="https://"
                name="fds_url"
                className="champ"
                defaultValue={document.fds_url ?? ''}
              />
            </Champ>
            <Champ label={tr("Révision de la FDS")}>
              <input
                type="date"
                name="fds_revision"
                className="champ"
                defaultValue={document.fds_revision?.slice(0, 10) ?? ''}
              />
            </Champ>
          </Formulaire>
        </Modal>
      )}
      {fiche && (
        <Modal titre={fiche.designation} icone={Package} lecture fermer={() => voir(undefined)}>
          <dl className="fiche">
            {Object.entries({
              Code: fiche.code,
              Marque: fiche.marque,
              Catégorie: libelle(fiche.categorie),
              Base: libelle(fiche.type_base),
              ...(fiche.prix_unitaire !== undefined && { 'Prix unitaire': dinars(fiche.prix_unitaire) }),
              'Stock utilisable': qte(fiche.quantite, fiche.unite_base),
              Réservé: qte(fiche.reserve, fiche.unite_base),
              'Disponible à la sortie': qte(fiche.libre, fiche.unite_base),
              'Stock de sécurité': qte(fiche.stock_securite, fiche.unite_base),
              'Seuil d’alerte': qte(fiche.seuil_alerte, fiche.unite_base),
              'Stock cible': qte(fiche.stock_cible, fiche.unite_base),
              Fournisseur: fiche.fournisseur ?? '—',
              'Révision FDS': jour(fiche.fds_revision),
            }).map(([k, v]) => (
              <section key={k}>
                <dt>{tr(k)}</dt>
                <dd>{v}</dd>
              </section>
            ))}
          </dl>
          <footer className="pied-modal">
            {fiche.fds_url && (
              <a className="btn btn-2" href={fiche.fds_url} target="_blank" rel="noreferrer">
                {tr("Fiche de sécurité")}
              </a>
            )}
            {fiche.ft_url && (
              <a className="btn btn-2" href={fiche.ft_url} target="_blank" rel="noreferrer">
                {tr("Fiche technique")}
              </a>
            )}
            {peutModifier && (
              <Bouton
                onClick={() => {
                  setEdition(fiche);
                  voir(undefined);
                }}
              >
                {tr("Modifier")}
              </Bouton>
            )}
          </footer>
        </Modal>
      )}
      {edition && (
        <Modal
          icone={Package}
          titre={p ? `Modifier ${p.code}` : tr('Nouveau produit')}
          fermer={() => setEdition(undefined)}
        >
          <Formulaire
            bloque={!fournisseurs.data}
            key={p?.id ?? 0}
            bouton={tr("Enregistrer")}
            apres={() => {
              produits.recharger();
              setEdition(undefined);
            }}
            action={async (v) => {
              await api(p ? `/produits/${p.id}` : '/produits', p ? 'PUT' : 'POST', {
                ...v,
                actif: p?.actif ?? true,
              });
            }}
          >
            <Erreur message={fournisseurs.erreur} />
            <section data-etape={tr("Identification")}>
              <h3 className="section-form">{tr("Identification")}</h3>
              {texte('code', tr('Code'))}
              {texte('designation', tr('Désignation'))}
              {texte('marque', tr('Marque'))}
            </section>
            <section data-etape={tr("Classification")}>
              {choix('categorie', tr('Catégorie'), CATEGORIES)}
              {choix('type_base', tr('Huile de base'), ['MINERALE', 'SEMI_SYNTHETIQUE', 'SYNTHETIQUE'])}
              {choix('type_grade', tr('Norme de grade'), ['ISO_VG', 'SAE', 'NLGI', 'AUCUN'])}
            </section>
            <section data-etape={tr("Grade et fournisseur")}>
              {texte('grade', tr('Viscosité / grade'), false)}
              {choix('unite_base', tr('Unité de base'), ['L', 'KG'])}
              <Champ label={tr("Fournisseur habituel")}>
                <select
                  className="champ"
                  name="fournisseur_id"
                  defaultValue={p?.fournisseur_id ?? ''}
                  key={fournisseurs.data?.length}
                >
                  <option value="">{tr("Aucun fournisseur")}</option>
                  {fournisseurs.data?.filter(f => f.actif).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nom}
                    </option>
                  ))}
                </select>
              </Champ>
            </section>
            <section data-etape={tr("Stock et tarification")}>
              <h3 className="section-form">{tr("Stock et tarification")}</h3>
              <section className="tarification col-span-full">
                {texte('prix_unitaire', tr('Prix unitaire (TND)'), true, 'number')}
                {texte('stock_securite', tr('Stock de sécurité'), true, 'number')}
                {texte('seuil_alerte', tr("Seuil d'alerte"), true, 'number')}
                {texte('stock_cible', tr('Stock cible'), true, 'number')}
              </section>
            </section>
            <section data-etape={tr("Documents facultatifs")}>
              <details
                onInvalidCapture={(e) => {
                  e.currentTarget.open = true;
                }}
                className="documents col-span-full"
              >
                <summary>
                  <Paperclip size={19} />
                  {tr("Documents techniques")}
                  <ChevronDown size={17} />
                </summary>
                <section className="champs grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {texte('fds_url', tr('Lien FDS'), false, 'url')}
                  {texte('fds_revision', tr('Date de révision FDS'), false, 'date')}
                  {texte('ft_url', tr('Lien FT'), false, 'url')}
                </section>
              </details>
            </section>
          </Formulaire>
        </Modal>
      )}
      {documents ? (
        <section className="carte registre">
          {barreCatalogue}
          {!!selection && (
            <a className="lien mb-3 ml-4" href="#/catalogue/documents">
              {tr("Tous les produits")}
            </a>
          )}
          <Erreur message={produits.erreur} />
          <Table
            key={recherche + manquants + selection}
            attente={!produits.data && !produits.erreur}
            colonnes={[tr('Produit'), tr('Fiche technique'), tr('Fiche de sécurité'), tr('Révision FDS'), '']}
            lignes={filtres.map((x) => [
              cellule(x.code, <div className="grid gap-1">
                <strong>{x.code}</strong>
                <small>{x.designation}</small>
              </div>),
              cellule(Number(!!x.ft_url), x.ft_url ? (
                <a href={x.ft_url} className="lien" target="_blank" rel="noreferrer">
                  {tr("Ouvrir la FT")}
                </a>
              ) : (
                tr('Manquante')
              )),
              cellule(Number(!!x.fds_url), x.fds_url ? (
                <a href={x.fds_url} className="lien" target="_blank" rel="noreferrer">
                  {tr("Ouvrir la FDS")}
                </a>
              ) : (
                tr('Manquante')
              )),
              cellule(x.fds_revision, jour(x.fds_revision)),
              peutModifier && (
                <Bouton secondaire onClick={() => modifierDocument(x)}>
                  <Paperclip size={15} />
                  {tr("Modifier")}
                </Bouton>
              ),
            ])}
          />
        </section>
      ) : (
        <section className="carte registre">
          {barreCatalogue}
          {!!selection && (
            <a href="#/catalogue" className="lien mb-4 ml-4">
              {tr("Tous les produits")}
            </a>
          )}
          <Erreur message={produits.erreur} />
          <TableSelection
            module="Produit" libelle={x => x.code} actualiser={produits.recharger} autorise={peutModifier}
            admissible={x => !!x.archivable}
            nom="produit"
            key={categorie + recherche + niveau + selection}
            attente={!produits.data && !produits.erreur}
            colonnes={[tr('Code'), tr('Désignation'), tr('Catégorie'), tr('Grade'), tr('Stock'), tr('État'), tr('Actions')]}
            donnees={filtres}
            cellules={(x) => [
              cellule(x.code, <strong>{x.code}</strong>),
              cellule(x.designation, <>
                <strong>{x.designation}</strong>
                <div className="text-xs text-slate-400">{x.marque}</div>
              </>),
              libelle(x.categorie),
              x.grade ? `${x.type_grade.replace('_', ' ')} ${x.grade}` : '—',
              cellule(x.quantite, <>
                <strong>{qte(x.quantite, x.unite_base)}</strong>
                {x.reserve > 0 && (
                  <div className="text-xs text-slate-400">{tr("Libre ·")} {qte(x.libre, x.unite_base)}</div>
                )}
              </>),
              cellule(x.niveau, <Badge statut={x.niveau} />),
              <section className="actions-ligne">
                {peutModifier && <Archiver module="Produit" indisponible={!x.archivable} id={x.id} libelle={x.code} actualiser={produits.recharger} />}
                {peutModifier && (
                  <button
                    className="outil"
                    title={tr("Modifier")}
                    aria-label={tr('Modifier ') + x.code}
                    onClick={() => setEdition(x)}
                  >
                    <Pencil />
                  </button>
                )}
                <button
                  className="outil"
                  title={tr("Fiche et documents")}
                  aria-label={tr('Fiche et documents ') + x.code}
                  onClick={() => voir(x)}
                >
                  <Ellipsis />
                </button>
              </section>,
            ]}
          />
        </section>
      )}
    </section>
  );
}
