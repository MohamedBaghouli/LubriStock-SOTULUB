import { tr } from '../i18';
import { Fragment, useEffect, useState } from 'react';
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu';
import {
  LogOut,
  Moon,
  Sun,
  UserRound,
} from 'lucide-react';
import { Modal } from './Modal';
import { MonProfil } from './MonProfil';
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from './ui/breadcrumb';
import { LangueBouton } from './LangueBouton';
import { Cloche } from './Cloche';
import type { User } from '../types';

export function ThemeBouton({ sombre, changer }: { sombre: boolean; changer: () => void }) {
  const label = sombre ? tr('Activer le mode clair') : tr('Activer le mode sombre');
  return (
    <button className="outil theme" onClick={changer} type="button" aria-label={label} title={label}>
      {sombre ? <Sun /> : <Moon />}
    </button>
  );
}

export default function BarreSuperieure({
  user,
  navigation,
  actualiser,
  motDePasseModifie,
  sortir,
  sombre,
  changer,
}: {
  user: User;
  navigation: { titre: string; href: string }[];
  actualiser: (user: User) => void;
  motDePasseModifie: () => void;
  sortir: () => void;
  sombre: boolean;
  changer: () => void;
}) {
  const [vue, ouvrir] = useState<'profil'>();
  const fermer = () => ouvrir(undefined);
  useEffect(() => {
    const fermerProfil = () => ouvrir(undefined);
    window.addEventListener('hashchange', fermerProfil);
    return () => window.removeEventListener('hashchange', fermerProfil);
  }, []);
  return (
    <header className="outils-globaux no-print">
      <Breadcrumb aria-label={tr("Fil d’Ariane")} className="min-w-0 flex-1">
        <BreadcrumbList className="text-(--muted)">
          {navigation.map(({ titre, href }, index) => (
            <Fragment key={href}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem className="min-w-0">
                {index === navigation.length - 1
                  ? <BreadcrumbPage className="font-medium text-(--ink)">{titre}</BreadcrumbPage>
                  : <BreadcrumbLink href={href} className="hover:text-(--deep)">{titre}</BreadcrumbLink>}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <LangueBouton />
      <ThemeBouton sombre={sombre} changer={changer} />
      <Cloche key={user.id} />
      <DropdownMenu
        alignment="end"
        menuWidth="11.25rem"
        renderTrigger={(props) => (
          <button {...props} type="button" className="avatar" aria-label={tr("Menu du compte")}>
            {user.photo
              ? <img src={user.photo} alt="" className="size-full rounded-full object-cover" />
              : user.nom.slice(0, 2).toUpperCase()}
          </button>
        )}
        header={<strong className="nom-compte">{user.nom}</strong>}
        items={[
          { label: tr('Profil'), icon: <UserRound size={17} />, onClick: () => ouvrir('profil') },
          { label: tr('Déconnexion'), icon: <LogOut size={17} />, onClick: sortir },
        ]}
      />
      {vue === 'profil' && (
        <Modal icone={UserRound} titre={tr("Mon profil")} compacte fermer={fermer}>
          <MonProfil user={user} actualiser={actualiser} terminer={motDePasseModifie} />
        </Modal>
      )}
    </header>
  );
}
