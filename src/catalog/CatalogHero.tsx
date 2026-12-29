import type { ReactNode } from 'react';
import { tr } from '../i18n';
import type { Entry } from './types';

export function catalogStatus(state: Entry['state']) {
  return {
    available: tr('Do instalacji'),
    installed: tr('Zainstalowana'),
    installing: tr('Instalowanie'),
    update: tr('Dostępna aktualizacja'),
    updating: tr('Aktualizowanie'),
    unavailable: tr('Niedostępna'),
  }[state];
}

type Props = {
  name: string;
  state: Entry['state'];
  status?: string;
  runtime?: string;
  source: ReactNode;
  background: ReactNode;
  cover: ReactNode;
};

export function CatalogHero({ name, state, status, runtime, source, background, cover }: Props) {
  return (
    <div className="catalog-hero">
      <div className="catalog-backdrop" aria-hidden="true">
        {background}
      </div>
      <div className={'catalog-cover state-' + state} aria-hidden="true">
        {cover}
      </div>
      <div className="catalog-title">
        <div className="catalog-source">{source}</div>
        <h1 title={name}>{name}</h1>
        <div className={'catalog-state state-' + state}>
          <i aria-hidden="true" />
          {status ?? catalogStatus(state)}
          {runtime && (
            <>
              <span aria-hidden="true">·</span>
              {runtime}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
