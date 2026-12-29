import { useRef, useState, type ReactNode } from 'react';
import { Clock3, LoaderCircle, LogIn, RefreshCw, Unplug, UserRound, UserRoundCog, X } from 'lucide-react';
import { linkAccountLabel, tr, type Language } from '../i18n';
import { titles, type Store } from './stores';
import './account.css';

function SyncTime({ value, language }: { value: number; language: Language }) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const day = date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
  const hour = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const full = tr('Ostatnia synchronizacja') + ' · ' + date.toLocaleString(locale);
  return (
    <time className="account-sync" dateTime={date.toISOString()} title={full} aria-label={full}>
      <Clock3 size={13} aria-hidden="true" />
      <span>{tr('Synchronizacja')}</span>
      {day}, {hour}
    </time>
  );
}

type Props = {
  service: Store | 'steam';
  language: Language;
  label: string;
  logo: ReactNode;
  settings?: boolean;
  name?: string;
  synced?: number;
  sessionOnly?: boolean;
  warning?: boolean;
  description?: ReactNode;
  busy: boolean;
  refreshing: boolean;
  onRefresh?: () => void;
  onDisconnect?: () => void;
  onLink?: () => void;
  onCancelLink?: () => void;
  linkDisabledReason?: string;
  children?: ReactNode;
};

export function AccountPanel({
  service,
  language,
  label,
  logo,
  settings,
  name,
  synced,
  sessionOnly,
  warning,
  description,
  busy,
  refreshing,
  onRefresh,
  onDisconnect,
  onLink,
  onCancelLink,
  linkDisabledReason,
  children,
}: Props) {
  const [confirm, setConfirm] = useState(false);
  const disconnect = useRef<HTMLButtonElement>(null);
  const connected = !!onDisconnect;
  const linking = busy && !connected && !refreshing;
  const provider = service === 'steam' ? 'Steam' : titles[service];
  const cancel = () => {
    setConfirm(false);
    disconnect.current?.focus();
  };
  const initial = name && Array.from(name.trim())[0];
  const accountName = name || (description ? label : tr('Konto połączone'));
  const refresh = onRefresh && (
    <button
      className="cat-button account-refresh"
      disabled={busy}
      onClick={onRefresh}
      aria-label={tr('Odśwież bibliotekę')}
      title={tr('Odśwież bibliotekę')}
    >
      <RefreshCw className={refreshing ? 'spin' : undefined} size={15} aria-hidden="true" />
      <span>{tr('Odśwież')}</span>
    </button>
  );
  return (
    <section
      className={
        'account-panel ' +
        (service === 'steam' ? 'steam-account' : 'store-account') +
        (settings ? ' settings-panel' : '')
      }
      data-account={service}
      data-status={warning ? 'warning' : connected ? 'linked' : 'local'}
      aria-label={label}
    >
      <div className="account-row">
        <div className="account-profile">
          <span className="account-avatar" aria-hidden="true">
            {settings || !connected ? logo : initial || <UserRound size={20} />}
          </span>
          <div className="account-info" role="status">
            <div className="account-heading">
              <h2>{settings || !connected ? label : <bdi title={accountName}>{accountName}</bdi>}</h2>
              {settings && name && (
                <bdi className="account-id" title={name}>
                  {name}
                </bdi>
              )}
              {sessionOnly && (
                <span
                  className="account-session"
                  title={
                    service === 'steam'
                      ? tr('Połączenie tylko na tę sesję. Brak systemowego magazynu kluczy.')
                      : undefined
                  }
                >
                  {tr('Tylko ta sesja')}
                </span>
              )}
            </div>
            {description && <div className="account-description">{description}</div>}
            {connected && !!synced && <SyncTime value={synced} language={language} />}
          </div>
        </div>
        <div className="account-actions" aria-busy={busy}>
          {!connected && refresh}
          {onCancelLink ? (
            <button className="cat-button" onClick={onCancelLink}>
              <X size={15} aria-hidden="true" />
              {tr('Anuluj')}
            </button>
          ) : (
            onLink && (
              <button
                className={'cat-button account-connect' + (connected ? '' : ' account-link')}
                disabled={busy || !!linkDisabledReason}
                title={linkDisabledReason}
                onClick={onLink}
              >
                {linking ? (
                  <LoaderCircle className="spin" size={16} aria-hidden="true" />
                ) : connected ? (
                  <UserRoundCog size={16} aria-hidden="true" />
                ) : (
                  <LogIn size={16} aria-hidden="true" />
                )}
                {linking
                  ? tr('Łączenie…')
                  : connected
                    ? tr('Zmień konto')
                    : linkAccountLabel(language, provider)}
              </button>
            )
          )}
          {connected && refresh}
          {onDisconnect && (
            <button
              ref={disconnect}
              className="cat-button account-disconnect"
              disabled={busy}
              onClick={() => setConfirm(!confirm)}
              aria-expanded={confirm}
              title={tr('Rozłącz konto')}
              aria-label={tr('Rozłącz konto')}
            >
              <Unplug size={15} aria-hidden="true" />
              <span>{tr('Rozłącz')}</span>
            </button>
          )}
        </div>
      </div>
      {confirm && onDisconnect && (
        <div
          className="disconnect-confirm"
          role="group"
          aria-label={tr('Rozłącz konto')}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              cancel();
            }
          }}
        >
          <span>{tr('Rozłączyć konto i usunąć lokalną kopię listy gier?')}</span>
          <div className="account-actions">
            <button
              className="cat-button danger"
              disabled={busy}
              onClick={() => {
                setConfirm(false);
                onDisconnect();
              }}
            >
              {tr('Rozłącz konto')}
            </button>
            <button className="cat-button" autoFocus onClick={cancel}>
              {tr('Anuluj')}
            </button>
          </div>
        </div>
      )}
      {children}
    </section>
  );
}
