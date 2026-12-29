import type { Details, Estimate } from './catalog/stores';

export function defaultLanguage(info: Estimate, preferred: string) {
  const langs = info.languages || [];
  return (
    langs.find((s) => s.startsWith(preferred)) ||
    langs.find((s) => s.startsWith('en')) ||
    langs[0] ||
    preferred
  );
}
export function installSize(info: Estimate, language: string, addons: Details['addons'] = []) {
  const sum = (key: 'disk' | 'download') => {
    const base = (info[key] || 0) + (info.languagesSize?.[language]?.[key] || 0);
    return base > 0
      ? addons.reduce((n, table) => n + (table['*']?.[key] || 0) + (table[language]?.[key] || 0), base)
      : undefined;
  };
  return { disk: sum('disk'), download: sum('download') };
}
