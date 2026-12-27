import { useState } from 'react';
import { Clock3, History, Timer, Trophy, ChevronRight } from 'lucide-react';
import { tr, type Language } from './i18n';
import { playStats, playDuration, type PlayedGame, type Period } from './playStatsData';
import './play-stats.css';

type Props = {
  steamSeconds?: number;
  steamRanking?: { id: string; name: string; seconds: number }[];
  games: PlayedGame[];
  language: Language;
  onGame?: (id: string) => void;
};
export function PlayStats({ games, language, onGame, steamSeconds, steamRanking = [] }: Props) {
  const [period, setPeriod] = useState<Period>('all');
  const [limit, setLimit] = useState(10);
  const { rows, ranking, total, measured, longest, average, days } = playStats(games, period);
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  const dailyTotal = days.reduce((sum, d) => sum + d.seconds, 0);
  const peak = Math.max(1, ...days.map((d) => d.seconds));
  const rankings = [{ label: steamSeconds === undefined ? '' : 'WineRift', rows: ranking }];
  if (period === 'all' && steamRanking.length) rankings.push({ label: 'Steam', rows: steamRanking });
  const metrics = [
    [Clock3, steamSeconds === undefined ? tr('Łączny czas gry') : 'WineRift', playDuration(total)],
    [History, tr('Zapisane sesje'), rows.length],
    [Timer, tr('Średnia sesja'), rows.length ? playDuration(average) : '—'],
    [Trophy, tr('Najdłuższa sesja'), rows.length ? playDuration(longest) : '—'],
  ] as const;
  return (
    <section className="play-stats">
      <header>
        <div>
          <div className="eyebrow">{onGame ? tr('TWOJA KOLEKCJA') : tr('CZAS GRY')}</div>
          <h2>{tr('Statystyki')}</h2>
        </div>
        <div className="stats-period" role="group" aria-label={tr('Zakres czasu')}>
          {(
            [
              [7, tr('7 dni')],
              [30, tr('30 dni')],
              ['all', tr('Cały okres')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              aria-pressed={period === id}
              onClick={() => {
                setPeriod(id);
                setLimit(10);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      <div className="stats-metrics">
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <small>
              <Icon size={15} aria-hidden />
              {label}
            </small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      {period === 'all' && steamSeconds !== undefined && (
        <p className="stats-note steam-time-note">
          <strong>Steam · {playDuration(steamSeconds)}</strong>{' '}
          {tr('Czas ze Steam pokazujemy osobno. Statystyki WineRift obejmują własny licznik.')}
        </p>
      )}
      {period === 'all' && measured !== total && (
        <p className="stats-note">
          {tr(
            'Łączny czas uwzględnia wcześniejszy licznik i ręczne korekty. Pozostałe statystyki sesji dotyczą tylko zapisanych rozgrywek.'
          )}
        </p>
      )}
      <div className="stats-panels">
        {onGame && rankings.some((group) => group.rows.length > 0) && (
          <section>
            {rankings
              .filter((group) => group.rows.length > 0)
              .map((group) => (
                <div className="stats-source" key={group.label}>
                  <h3>
                    {tr('Najdłużej grane')}
                    {group.label && ' · ' + group.label}
                  </h3>
                  {group.rows.slice(0, 5).map((game) => (
                    <button className="stats-rank" key={game.id} onClick={() => onGame(game.id)}>
                      <b>{game.name}</b>
                      <span>{playDuration(game.seconds)}</span>
                      <ChevronRight size={14} aria-hidden />
                      <i>
                        <i style={{ width: (100 * game.seconds) / group.rows[0].seconds + '%' }} />
                      </i>
                    </button>
                  ))}
                </div>
              ))}
          </section>
        )}
        <section>
          <h3 className="stats-chart-title">
            {period === 30 ? tr('Ostatnie 30 dni') : tr('Ostatnie 7 dni')}
            <span>{playDuration(dailyTotal)}</span>
          </h3>
          <div className="stats-chart">
            {days.map(({ date: d, seconds }, index) => {
              const label = date.format(d) + ' · ' + playDuration(seconds);
              return (
                <div key={d.getTime()} title={label} aria-label={label} role="img">
                  <div>
                    <i style={{ height: seconds ? Math.max(3, (100 * seconds) / peak) + '%' : '0' }} />
                  </div>
                  <small>{days.length === 7 ? weekday.format(d) : index % 5 === 0 ? d.getDate() : ''}</small>
                </div>
              );
            })}
          </div>
          <p className="stats-note">{tr('Sesje według dnia rozpoczęcia')}</p>
        </section>
      </div>
      <section className="stats-history">
        <h3>{tr('Historia sesji')}</h3>
        {!rows.length ? (
          <p className="stats-note">
            {period === 'all'
              ? tr('Pierwsza sesja pojawi się po zakończeniu gry uruchomionej z biblioteki.')
              : tr('Brak zapisanych sesji w tym okresie.')}
          </p>
        ) : (
          <>
            <div className="stats-scroll">
              <table>
                <thead>
                  <tr>
                    {onGame && <th>{tr('Gra')}</th>}
                    <th>{tr('Data')}</th>
                    <th>{tr('Początek')}</th>
                    <th>{tr('Koniec')}</th>
                    <th>{tr('Czas gry')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((row) => {
                    const end = row.startedAt + row.seconds * 1000;
                    return (
                      <tr key={row.id + '-' + row.startedAt}>
                        {onGame && (
                          <td>
                            <button onClick={() => onGame(row.id)}>{row.name}</button>
                          </td>
                        )}
                        <td>{date.format(row.startedAt)}</td>
                        <td>{time.format(row.startedAt)}</td>
                        <td>
                          {date.format(end) !== date.format(row.startedAt) && date.format(end) + ' '}
                          {time.format(end)}
                        </td>
                        <td>{playDuration(row.seconds)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.length > limit && (
              <button className="secondary" onClick={() => setLimit((n) => n + 10)}>
                {tr('Pokaż więcej')}
              </button>
            )}
          </>
        )}
      </section>
    </section>
  );
}
