import { Package, Paperclip, Plus, Pencil, Ellipsis, Download, ChevronDown } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useState } from 'react';
import { api } from '../api';
import { Badge, Bouton, Recherche, Champ, Erreur, Formulaire, Table } from '../components/ui';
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
      {v === 'L' ? 'Litre (L)' : v === 'KG' ? 'Kilogramme (kg)' : libelle(v)}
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
  const produits = useApi<Produit[]>('/produits');
  const fournisseurs = useApi<Fournisseur[]>('/fournisseurs');
  const [recherche, setRecherche] = useState('');
  const [selection, selectionner] = useState(produitId);
  const [niveau, filtrer] = useState(
    ['OK', 'ALERTE', 'SECURITE', 'SEUIL'].includes(etatInitial) ? etatInitial : '',
  );
  const [fiche, voir] = useState<Produit>();
  const documents = location.hash.split('?')[0] === '#/catalogue/documents';
  const [document, modifierDocument] = useState<Produit>();
  const [manquants, limiter] = useState(false);
  const [categorie, setCategorie] = useState('');
  const [edition, setEdition] = useState<Produit | 'nouveau'>();
  const peutModifier = user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK';
  const p = edition === 'nouveau' ? undefined : edition;

  const filtres = (produits.data ?? []).filter(
    (x) =>
      (!etatInitial || !niveau || x.actif) &&
      (!selection || x.id === selection) &&
      (!documents || !manquants || !x.ft_url || !x.fds_url) &&
      (!niveau || (niveau === 'SEUIL' ? x.niveau !== 'OK' : niveau === x.niveau)) &&
      (!categorie || x.categorie === categorie) &&
      `${x.code} ${x.designation} ${x.marque} ${x.grade ?? ''}`
        .toLowerCase()
        .includes(recherche.toLowerCase()),
  );

  const exemples: Partial<Record<keyof Produit, string>> = {
    code: 'HYD-046',
    designation: 'Huile hydraulique',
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
        placeholder={exemples[name] ? 'Ex. ' + exemples[name] : type === 'number' ? '0' : undefined}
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

  return (
    <section className="catalogue">
      <header className="page-head no-print">
        <section>
          <h1>Catalogue</h1>
          <p>Huiles, graisses et fluides de coupe</p>
        </section>
        {peutModifier && (
          <Bouton onClick={() => setEdition('nouveau')}>
            <Plus size={19} />
            Nouveau produit
          </Bouton>
        )}
      </header>
      <nav className="onglets no-print mb-3">
        <button aria-pressed={!documents} onClick={() => (location.hash = '/catalogue')}>
          Produits
        </button>
        <button aria-pressed={documents} onClick={() => (location.hash = '/catalogue/documents')}>
          Documents techniques
        </button>
      </nav>
      {document && (
        <Modal
          titre={'Documents · ' + document.code}
          icone={Paperclip}
          fermer={() => modifierDocument(undefined)}
        >
          <Formulaire
            bouton="Enregistrer"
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
            <Champ label="Lien de la fiche technique">
              <input
                type="url"
                placeholder="https://"
                name="ft_url"
                className="champ"
                defaultValue={document.ft_url ?? ''}
              />
            </Champ>
            <Champ label="Lien de la fiche de sécurité">
              <input
                type="url"
                placeholder="https://"
                name="fds_url"
                className="champ"
                defaultValue={document.fds_url ?? ''}
              />
            </Champ>
            <Champ label="Révision de la FDS">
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
              'Prix unitaire': dinars(fiche.prix_unitaire),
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
                <dt>{k}</dt>
                <dd>{v}</dd>
              </section>
            ))}
          </dl>
          <footer className="pied-modal">
            {fiche.fds_url && (
              <a className="btn btn-2" href={fiche.fds_url} target="_blank" rel="noreferrer">
                Fiche de sécurité
              </a>
            )}
            {fiche.ft_url && (
              <a className="btn btn-2" href={fiche.ft_url} target="_blank" rel="noreferrer">
                Fiche technique
              </a>
            )}
            {peutModifier && (
              <Bouton
                onClick={() => {
                  setEdition(fiche);
                  voir(undefined);
                }}
              >
                Modifier
              </Bouton>
            )}
          </footer>
        </Modal>
      )}
      {edition && (
        <Modal
          icone={Package}
          titre={p ? `Modifier ${p.code}` : 'Nouveau produit'}
          fermer={() => setEdition(undefined)}
        >
          <Formulaire
            bloque={!fournisseurs.data}
            key={p?.id ?? 0}
            bouton="Enregistrer"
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
            <section data-etape="Identification">
              <h3 className="section-form">Identification</h3>
              {texte('code', 'Code')}
              {texte('designation', 'Désignation')}
              {texte('marque', 'Marque')}
            </section>
            <section data-etape="Classification">
              {choix('categorie', 'Catégorie', CATEGORIES)}
              {choix('type_base', 'Huile de base', ['MINERALE', 'SEMI_SYNTHETIQUE', 'SYNTHETIQUE'])}
              {choix('type_grade', 'Norme de grade', ['ISO_VG', 'SAE', 'NLGI', 'AUCUN'])}
            </section>
            <section data-etape="Grade et fournisseur">
              {texte('grade', 'Viscosité / grade', false)}
              {choix('unite_base', 'Unité de base', ['L', 'KG'])}
              <Champ label="Fournisseur habituel">
                <select
                  className="champ"
                  name="fournisseur_id"
                  defaultValue={p?.fournisseur_id ?? ''}
                  key={fournisseurs.data?.length}
                >
                  <option value="">Aucun fournisseur</option>
                  {fournisseurs.data?.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nom}
                    </option>
                  ))}
                </select>
              </Champ>
            </section>
            <section data-etape="Stock et tarification">
              <h3 className="section-form">Stock et tarification</h3>
              <section className="tarification col-span-full">
                {texte('prix_unitaire', 'Prix unitaire (TND)', true, 'number')}
                {texte('stock_securite', 'Stock de sécurité', true, 'number')}
                {texte('seuil_alerte', "Seuil d'alerte", true, 'number')}
                {texte('stock_cible', 'Stock cible', true, 'number')}
              </section>
            </section>
            <section data-etape="Documents facultatifs">
              <details
                onInvalidCapture={(e) => {
                  e.currentTarget.open = true;
                }}
                className="documents col-span-full"
              >
                <summary>
                  <Paperclip size={19} />
                  Documents techniques
                  <ChevronDown size={17} />
                </summary>
                <section className="champs grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {texte('fds_url', 'Lien FDS', false, 'url')}
                  {texte('fds_revision', 'Date de révision FDS', false, 'date')}
                  {texte('ft_url', 'Lien FT', false, 'url')}
                </section>
              </details>
            </section>
          </Formulaire>
        </Modal>
      )}
      {documents ? (
        <section className="carte registre">
          <section className="barre no-print">
            <Recherche
              nom="Rechercher un produit"
              valeur={recherche}
              modifier={(v) => {
                selectionner(0);
                setRecherche(v);
              }}
            />
            <label className="inline-flex gap-2 items-center text-sm">
              <input type="checkbox" checked={manquants} onChange={(e) => limiter(e.target.checked)} />
              Documents manquants
            </label>
            <Bouton
              secondaire
              disabled={!filtres.length}
              onClick={() =>
                exporterCsv(
                  'documents-techniques',
                  filtres.map((x) => ({
                    Code: x.code,
                    Produit: x.designation,
                    'Fiche technique': x.ft_url,
                    'Fiche de sécurité': x.fds_url,
                    'Révision FDS': jour(x.fds_revision),
                  })),
                )
              }
            >
              <Download size={16} />
              Exporter
            </Bouton>
          </section>
          {!!selection && (
            <a className="lien mb-3 ml-4" href="#/catalogue/documents">
              Tous les produits
            </a>
          )}
          <Erreur message={produits.erreur} />
          <Table
            key={recherche + manquants + selection}
            attente={!produits.data && !produits.erreur}
            colonnes={['Produit', 'Fiche technique', 'Fiche de sécurité', 'Révision FDS', '']}
            lignes={filtres.map((x) => [
              <div className="grid gap-1">
                <strong>{x.code}</strong>
                <small>{x.designation}</small>
              </div>,
              x.ft_url ? (
                <a href={x.ft_url} className="lien" target="_blank" rel="noreferrer">
                  Ouvrir la FT
                </a>
              ) : (
                'Manquante'
              ),
              x.fds_url ? (
                <a href={x.fds_url} className="lien" target="_blank" rel="noreferrer">
                  Ouvrir la FDS
                </a>
              ) : (
                'Manquante'
              ),
              jour(x.fds_revision),
              peutModifier && (
                <Bouton secondaire onClick={() => modifierDocument(x)}>
                  <Paperclip size={15} />
                  Modifier
                </Bouton>
              ),
            ])}
          />
        </section>
      ) : (
        <section className="carte registre">
          <section className="barre no-print">
            <Recherche
              nom="Rechercher dans le catalogue"
              valeur={recherche}
              modifier={(v) => {
                selectionner(0);
                setRecherche(v);
              }}
            />
            <select
              className="champ"
              aria-label="Catégorie"
              value={categorie}
              onChange={(e) => setCategorie(e.target.value)}
            >
              <option value="">Toutes les catégories</option>
              {options(CATEGORIES)}
            </select>
            <select
              className="champ"
              aria-label="État du stock"
              value={niveau}
              onChange={(e) => filtrer(e.target.value)}
            >
              <option value="">Tous les états</option>
              <option value="OK">Disponible</option>
              <option value="SEUIL">Sous le seuil</option>
              <option value="ALERTE">Stock bas</option>
              <option value="SECURITE">Stock critique</option>
            </select>
            <Bouton
              secondaire
              disabled={!filtres.length}
              onClick={() =>
                exporterCsv(
                  'catalogue',
                  filtres.map((p) => ({
                    Code: p.code,
                    Désignation: p.designation,
                    Marque: p.marque,
                    Catégorie: libelle(p.categorie),
                    Grade: p.grade,
                    Stock: p.quantite,
                    Réservé: p.reserve,
                    Libre: p.libre,
                    Unité: p.unite_base,
                    État:
                      p.niveau === 'OK'
                        ? 'Disponible'
                        : p.niveau === 'ALERTE'
                          ? 'Stock bas'
                          : 'Stock critique',
                    Seuil: p.seuil_alerte,
                    'Stock cible': p.stock_cible,
                  })),
                )
              }
            >
              <Download size={17} />
              Exporter
            </Bouton>
          </section>
          {!!selection && (
            <a href="#/catalogue" className="lien mb-4 ml-4">
              Tous les produits
            </a>
          )}
          <Erreur message={produits.erreur} />
          <Table
            nom="produit"
            key={categorie + recherche + niveau + selection}
            attente={!produits.data && !produits.erreur}
            colonnes={['Code', 'Désignation', 'Catégorie', 'Grade', 'Stock', 'État', 'Actions']}
            lignes={filtres.map((x) => [
              <strong>{x.code}</strong>,
              <>
                <strong>{x.designation}</strong>
                <div className="text-xs text-slate-400">{x.marque}</div>
              </>,
              libelle(x.categorie),
              x.grade ? `${x.type_grade.replace('_', ' ')} ${x.grade}` : '—',
              <>
                <strong>{qte(x.quantite, x.unite_base)}</strong>
                {x.reserve > 0 && (
                  <div className="text-xs text-slate-400">Libre · {qte(x.libre, x.unite_base)}</div>
                )}
              </>,
              <Badge statut={x.niveau} />,
              <section className="actions-ligne">
                {peutModifier && (
                  <button
                    className="outil"
                    title="Modifier"
                    aria-label={'Modifier ' + x.code}
                    onClick={() => setEdition(x)}
                  >
                    <Pencil />
                  </button>
                )}
                <button
                  className="outil"
                  title="Fiche et documents"
                  aria-label={'Fiche et documents ' + x.code}
                  onClick={() => voir(x)}
                >
                  <Ellipsis />
                </button>
              </section>,
            ])}
          />
        </section>
      )}
    </section>
  );
}
