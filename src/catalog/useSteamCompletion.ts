import { useEffect, useState } from 'react';
import type { API } from '../desktop';
import { tr } from '../i18n';
import type { HltbMatch, Lookup } from '../HowLongToBeat';
import { hltbError } from '../HowLongToBeat';
import { exactMatch, savedMatch, steamTitle } from './completion';
import type { SteamGame } from './types';

function readMatch(key: string) {
  try {
    return savedMatch(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return undefined;
  }
}

// SteamDetail is keyed by AppID. Tabs and manifest polling keep this state mounted.
export function useSteamCompletion(game: SteamGame, enabled: boolean, api: API) {
  const key = 'winerift-steam-hltb-v1:' + game.appId;
  const title = steamTitle(game.name);
  const [match, setMatch] = useState(() => readMatch(key));
  const [lookup, setLookup] = useState<Lookup>({});

  function store(item: HltbMatch) {
    const result = savedMatch(item);
    if (!result) throw Error(tr('Nieprawidłowe dane czasu ukończenia.'));
    try {
      localStorage.setItem(key, JSON.stringify(result));
    } catch {
      throw Error(tr('Nie udało się zapisać czasu ukończenia.'));
    }
    setMatch(result);
    setLookup({});
  }

  useEffect(() => {
    if (match || !enabled || title.length < 2) return;
    let active = true;
    setLookup({ loading: true });
    void api
      .searchHltb(title)
      .then((results) => {
        if (!active) return;
        const exact = exactMatch(title, results);
        if (!exact) return setLookup({ items: results });
        // A manual choice always wins, including one saved while the request was in progress.
        const chosen = readMatch(key);
        if (chosen) {
          setMatch(chosen);
          setLookup({});
          return;
        }
        try {
          store({ ...exact, checkedAt: new Date().toISOString() });
        } catch (error) {
          setLookup({ issue: String((error as Error).message) });
        }
      })
      .catch((error) => {
        if (active) setLookup({ issue: hltbError(error) });
      });
    return () => {
      active = false;
    };
  }, [key, title, enabled, match, api]);

  return { match, lookup: enabled ? lookup : {}, choose: async (item: HltbMatch) => store(item) };
}
