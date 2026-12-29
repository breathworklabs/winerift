import { useEffect, useRef, useState } from 'react';
import { CatalogHero, catalogStatus } from './CatalogHero';
import { PlayButton } from '../PlayButton';
import { PlayStats } from '../PlayStats';
import { playDuration } from '../playStatsData';
import type { useSharing } from '../StreamSharing';
import { measuredSeconds, statisticsGame } from './steamTime';
import { SteamLaunchDialog } from './SteamLaunchDialog';
import { SteamReShade } from './SteamReShade';
import { SteamShare } from './SteamShare';
import {
  ChevronRight,
  Download,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Layers3,
  Settings,
  Star,
  Trash2,
} from 'lucide-react';
import { GameUpdates } from '../GameUpdates';
import { HowLongToBeat, CompletionCard } from '../HowLongToBeat';
import { formatDiskSize, GameDiskUsage } from '../StoragePanel';
import { tr, localizeError } from '../i18n';
import { duration } from '../librarySort';
import type { API } from '../desktop';
import type { Preferences } from '../Integrations';
import type { Catalog } from './useCatalog';
import type { Entry, SteamAction, SteamGame } from './types';
import { installed } from './model';
import { SteamIcon, SteamArt, steamPrimary } from './Steam';
import { SteamTransferBar } from './SteamTransfer';
import { compactSteamSize, SteamSizeTable } from './SteamSize';
import { useSteamCompletion } from './useSteamCompletion';
import { ManualTimes } from './ManualTimes';

const tabs = ['overview', 'stats', 'updates', 'completion', 'reshade'] as const;
export type SteamTab = (typeof tabs)[number];
export function steamTabName(tab: SteamTab) {
  return {
    overview: tr('Przegląd'),
    stats: tr('Statystyki'),
    updates: tr('Aktualizacje'),
    completion: tr('Czas ukończenia'),
    reshade: 'ReShade',
  }[tab];
}

function WineRiftTime({ game }: { game: SteamGame }) {
  const [now, setNow] = useState(Date.now);
  const active = !!game.sessionStartedAt && !game.sessionLastSeen;
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, game.sessionStartedAt]);
  return (
    <div className="stat steam-local-time">
      <small>{game.streaming ? 'Streaming' : 'WineRift'}</small>
      <strong className={active ? 'timer-live' : ''}>{playDuration(measuredSeconds(game, now))}</strong>
    </div>
  );
}

type Props = {
  api: API;
  prefs: Preferences;
  catalog: Catalog;
  sharing: ReturnType<typeof useSharing>;
  entry: Entry;
  tab: SteamTab;
  change: (value: SteamTab) => void;
  collect: () => void;
  onError: (message: string) => void;
};

export function SteamDetail({ api, prefs, catalog, entry, tab, change, collect, onError, sharing }: Props) {
  const { steam, star, language } = catalog;
  const game = entry.steam!;
  const estimate = compactSteamSize(game.installSizes, 'disk');
  const local = installed(entry);
  const [config, setConfig] = useState(false);
  const locked = !!steam.queued || !!game.tracking || !!game.playing || game.state === 'updating';
  const availableTabs =
    (local && game.runtime !== 'linux') || tab === 'reshade' ? tabs : tabs.filter((id) => id !== 'reshade');
  const { label, action, Icon, hint } = steamPrimary(game);
  const status = game.transfer?.paused ? tr('Pobieranie wstrzymane') : catalogStatus(game.state);
  const runtime =
    game.runtime === 'proton' ? 'Proton' : game.runtime === 'linux' ? tr('Natywne Linux') : 'Steam';
  const run = (value: SteamAction | 'scan') =>
    value === 'scan' ? void steam.scan() : void steam.run(game.appId, value);
  const link = (url: string) => void api.openExternalLink(url).catch((e) => onError(localizeError(e)));
  const completion = useSteamCompletion(game, prefs.hltb, api);
  const navigation = useRef<HTMLDivElement>(null);
  const selectTab = (next: SteamTab) => {
    if (tab !== next) change(next);
    navigation.current
      ?.querySelector<HTMLButtonElement>('#steam-tab-' + next)
      ?.focus({ preventScroll: true });
  };
  const date = (ms: number) =>
    new Date(ms).toLocaleDateString(language === 'pl' ? 'pl-PL' : 'en-GB', { dateStyle: 'medium' });
  return (
    <div className="steam-detail catalog-detail game-view">
      <CatalogHero
        name={game.name}
        state={game.state}
        status={status}
        source={
          <>
            <SteamIcon size={21} /> {game.native ? 'Steam · WineRift Native' : 'Steam'}
          </>
        }
        runtime={game.runtime && runtime}
        background={<SteamArt game={game} kind="hero" images={prefs.images} cache={prefs.cache} />}
        cover={<SteamArt game={game} kind="portrait" images={prefs.images} cache={prefs.cache} />}
      />
      <div className="game-toolbar steam-stripe">
        {action === 'play' ? (
          <PlayButton title={hint} disabled={!!steam.queued || !!game.tracking} onClick={() => run(action)} />
        ) : (
          <button
            key={action}
            className={'play primary action-' + action}
            title={hint}
            disabled={!!steam.queued || !!game.tracking}
            onClick={() => run(action)}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        )}
        <div className="stat">
          <small>Steam</small>
          <strong title={entry.playtimeSeconds === undefined ? tr('Steam nie podał czasu gry.') : undefined}>
            {entry.playtimeSeconds === undefined ? '—' : duration(entry.playtimeSeconds)}
          </strong>
        </div>
        <WineRiftTime game={game} />
        <div className="stat steam-last-played">
          <small>{tr('Ostatnia gra')}</small>
          <strong>{entry.lastPlayed ? date(entry.lastPlayed) : '—'}</strong>
        </div>
        <div className="game-actions">
          {api.sharing && (local || entry.shared) && (
            <SteamShare game={game} sharing={sharing} api={api} save={steam.saveLaunch} />
          )}
          <button
            className="collection-button secondary"
            onClick={collect}
            aria-label={tr('Kolekcje')}
            title={tr('Dodaj do kolekcji')}
          >
            <FolderPlus size={16} aria-hidden="true" />
            <span>{tr('Kolekcje')}</span>
          </button>
          <button
            className="favorite-button"
            onClick={() => star(entry)}
            aria-pressed={entry.favorite}
            title={entry.favorite ? tr('Usuń z ulubionych') : tr('Dodaj do ulubionych')}
            aria-label={tr('Ulubione')}
          >
            <Star size={17} fill={entry.favorite ? 'currentColor' : 'none'} />
            <span>{entry.favorite ? tr('Usuń z ulubionych') : tr('Dodaj do ulubionych')}</span>
          </button>
          {local && api.steamLibrary && (game.native || game.runtime !== 'linux') && (
            <button
              className="icon-button steam-settings"
              disabled={locked}
              aria-haspopup="dialog"
              onClick={() => setConfig(true)}
              title={tr('Sposób uruchamiania')}
              aria-label={tr('Ustawienia')}
            >
              <Settings size={16} aria-hidden="true" />
              <span>{tr('Ustawienia')}</span>
            </button>
          )}
          {local && (
            <button
              className="remove-game"
              aria-haspopup="dialog"
              title={game.native ? tr('Przenieś do kosza') : tr('Odinstaluj przez Steam')}
              aria-label={game.native ? tr('Przenieś do kosza') : tr('Odinstaluj przez Steam')}
              onClick={() => run('uninstall')}
              disabled={locked}
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>{tr('Usuń grę')}</span>
            </button>
          )}
        </div>
      </div>
      {(action === 'update' || (action === 'downloads' && game.state === 'updating')) && (
        <SteamTransferBar game={game} catalog={catalog} />
      )}
      {config && api.steamLibrary && (
        <SteamLaunchDialog
          game={game}
          api={api.steamLibrary}
          save={async (id, draft) => {
            await steam.saveLaunch(id, draft);
            sharing.refresh();
          }}
          close={() => setConfig(false)}
        />
      )}
      {game.timerIssue && (
        <p className="steam-timer-issue" role="status">
          {
            {
              unconfirmed: tr('Nie wykryto uruchomionej gry. WineRift nie doliczył czasu.'),
              tracking: tr('Nie można potwierdzić działania gry. Pomiar WineRift jest wstrzymany.'),
              write: tr('Nie udało się zapisać sesji. WineRift ponowi próbę.'),
            }[game.timerIssue]
          }
        </p>
      )}
      <div className="game-navigation" ref={navigation}>
        <div className="detail-tabs" role="tablist" aria-label={tr('Sekcje gry')}>
          {availableTabs.map((id, index) => (
            <button
              key={id}
              role="tab"
              id={'steam-tab-' + id}
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              aria-controls="steam-panel"
              className={tab === id ? 'active' : ''}
              onClick={() => selectTab(id)}
              onKeyDown={(e) => {
                const next =
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? availableTabs.length - 1
                      : e.key === 'ArrowRight'
                        ? (index + 1) % availableTabs.length
                        : e.key === 'ArrowLeft'
                          ? (index + availableTabs.length - 1) % availableTabs.length
                          : null;
                if (next !== null) {
                  e.preventDefault();
                  selectTab(availableTabs[next]);
                }
              }}
            >
              {steamTabName(id)}
            </button>
          ))}
        </div>
      </div>
      <div className="detail-layout">
        <div className="detail-main" role="tabpanel" id="steam-panel" aria-labelledby={'steam-tab-' + tab}>
          {tab === 'overview' && (
            <>
              <div className="content-heading">
                <div className="eyebrow">{tr('BIBLIOTEKA')}</div>
                <h2>{tr('Twoja gra')}</h2>
              </div>
              <div className="overview-cards">
                <button className="overview-card steam-version" onClick={() => selectTab('updates')}>
                  <Layers3 className="overview-icon" size={23} aria-hidden="true" />
                  <small>{local ? 'STEAM BUILD ID' : tr('Stan gry')}</small>
                  <strong>{local ? game.buildId || tr('Nie ustalono') : status}</strong>
                  <span>{tr('Aktualizacje i wersja')}　↗</span>
                </button>
                <CompletionCard
                  match={completion.match}
                  lookup={completion.lookup}
                  onClick={() => selectTab('completion')}
                />
                {local ? (
                  <button
                    className="overview-card steam-files"
                    disabled={!!steam.queued}
                    onClick={() => run('folder')}
                  >
                    <FolderOpen className="overview-icon" size={23} aria-hidden="true" />
                    <small>{game.native ? tr('Na dysku') : tr('Rozmiar według Steam')}</small>
                    <strong>
                      {entry.bytes !== undefined ? formatDiskSize(entry.bytes) : tr('Brak danych')}
                    </strong>
                    <span>{tr('Otwórz folder gry')}　↗</span>
                  </button>
                ) : game.canNative || game.native ? (
                  <button className="overview-card" disabled={!!steam.queued} onClick={() => run(action)}>
                    <Download className="overview-icon" size={23} aria-hidden="true" />
                    <small>{estimate ? tr('Po instalacji') : tr('Instalacja gry')}</small>
                    <strong>
                      {estimate || (game.native ? 'WineRift Native' : tr('Wybierz sposób instalacji'))}
                    </strong>
                    <span>{label}　↗</span>
                  </button>
                ) : (
                  <button className="overview-card" disabled={!!steam.queued} onClick={() => run('details')}>
                    <Download className="overview-icon" size={23} aria-hidden="true" />
                    <small>{tr('Uruchamianie')}</small>
                    <strong>{tr('Klient Steam')}</strong>
                    <span>{tr('Otwórz w Steam')}　↗</span>
                  </button>
                )}
              </div>
              {local && game.library && (
                <div className="overview-about">
                  <div>
                    <small>{game.native ? 'WineRift Native' : tr('Biblioteka Steam')}</small>
                    <p>{game.library}</p>
                  </div>
                  {game.lastUpdated && (
                    <div>
                      <small>{tr('Ostatnia aktualizacja')}</small>
                      <p>{date(game.lastUpdated)}</p>
                    </div>
                  )}
                </div>
              )}
              {local && api.steamLibrary ? (
                <GameDiskUsage
                  key={[
                    game.appId,
                    game.state,
                    game.library,
                    game.bytes,
                    game.buildId,
                    game.lastUpdated,
                    game.lastPlayed,
                    game.playing,
                  ].join(':')}
                  id={game.appId}
                  read={api.steamLibrary.usage}
                  language={language}
                  breakdown
                />
              ) : (
                <section className="game-usage usage-unavailable">
                  <header>
                    <HardDrive size={19} />
                    <h2>{tr('Miejsce na dysku')}</h2>
                  </header>
                  {game.previousInstall && !game.installSizes && (
                    <p>
                      {tr('Rozmiar poprzedniej instalacji')} · {date(game.previousInstall.checked)} ·{' '}
                      <strong>≈ {formatDiskSize(game.previousInstall.bytes)}</strong>
                    </p>
                  )}
                  {game.canNative && (game.state === 'available' || game.transfer?.paused) ? (
                    <SteamSizeTable game={game} metadata={prefs.metadata} check={steam.checkSize} />
                  ) : (
                    <p>
                      {game.state === 'unavailable'
                        ? tr('Brak dostępu do biblioteki')
                        : game.state === 'installing'
                          ? tr('Pomiar będzie dostępny po zakończeniu instalacji.')
                          : tr('Gra nie jest zainstalowana. Steam pokaże wymagane miejsce przed instalacją.')}
                    </p>
                  )}
                </section>
              )}
            </>
          )}
          {tab === 'stats' && (
            <PlayStats
              games={[statisticsGame(entry)]}
              language={language}
              steamSeconds={game.playtimeSeconds}
            />
          )}
          {tab === 'reshade' && api.steamLibrary && (
            <SteamReShade game={game} api={api} update={steam.scan} />
          )}
          {tab === 'updates' && (
            <GameUpdates
              gameId={entry.id}
              appId={game.appId}
              enabled={prefs.news}
              cache={prefs.cache}
              steamBuild={{
                id: local ? game.buildId : undefined,
                updated: local ? game.lastUpdated : undefined,
                status,
              }}
              checkLocal={steam.scan}
              getNews={api.getSteamNews}
              openLink={api.openExternalLink}
            />
          )}
          {tab === 'completion' && (
            <HowLongToBeat
              key={String(prefs.hltb)}
              enabled={prefs.hltb}
              gameId={entry.id}
              gameName={entry.name}
              match={completion.match}
              lookup={completion.lookup}
              search={api.searchHltb}
              choose={completion.choose}
              open={api.openExternalLink}
            >
              {(!completion.match || completion.match.id === 'manual') && (
                <ManualTimes title={game.name} match={completion.match} choose={completion.choose} />
              )}
            </HowLongToBeat>
          )}
        </div>
        <aside className="detail-side">
          <div className="side-card">
            <h2>{tr('O GRZE')}</h2>
            <div className="side-fact">
              <span>{tr('Biblioteka')}</span>
              <strong>{game.native ? 'WineRift Native' : 'Steam'}</strong>
            </div>
            <div className="side-fact">
              <span>{tr('Uruchamianie')}</span>
              <strong>
                {game.native && game.withSteam
                  ? game.native === 'linux'
                    ? 'Linux + Steam'
                    : 'Proton + Steam'
                  : game.native === 'linux'
                    ? 'Linux'
                    : game.native
                      ? 'Proton'
                      : game.canNative
                        ? tr('Do wyboru')
                        : game.direct
                          ? tr('Bezpośrednio przez Proton')
                          : tr('Steam w tle')}
              </strong>
            </div>
            <div className="side-fact">
              <span>Steam AppID</span>
              <strong>{game.appId}</strong>
            </div>
          </div>
          <h2>{tr('ODNOŚNIKI I ZARZĄDZANIE')}</h2>
          {!game.native && steam.result.clientAvailable !== false && (
            <button className="side-link" onClick={() => run('details')} disabled={!!steam.queued}>
              <SteamIcon size={17} />
              {tr('Otwórz w Steam')}
              <ChevronRight size={15} />
            </button>
          )}
          <button
            className="side-link"
            onClick={() => link('https://store.steampowered.com/app/' + game.appId + '/')}
          >
            {tr('Strona sklepu')}
            <ExternalLink size={14} />
          </button>
          <button className="side-link" onClick={() => link('https://steamdb.info/app/' + game.appId + '/')}>
            SteamDB
            <ExternalLink size={14} />
          </button>
        </aside>
      </div>
    </div>
  );
}
