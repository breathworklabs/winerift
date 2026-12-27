import type { HltbMatch } from '../HowLongToBeat';

export function steamTitle(name: string) {
  // An offline drive may only supply a synthetic label. It is not a game title.
  if (/^Steam #\d+$/.test(name)) return '';
  return name.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

function titleKey(value: string) {
  return steamTitle(value)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s:–—-]+/g, ' ')
    .trim();
}

export function exactMatch(title: string, results: HltbMatch[]) {
  const key = titleKey(title);
  const exact = results.filter((item) => titleKey(item.name) === key);
  return key && exact.length === 1 ? exact[0] : undefined;
}

const hours = ['mainStoryHours', 'mainExtraHours', 'completionistHours', 'allStylesHours'] as const;
export function savedMatch(value: unknown): HltbMatch | undefined {
  if (!value || typeof value !== 'object') return;
  const { id, name, checkedAt } = value as HltbMatch;
  if (
    typeof id !== 'string' ||
    !/^(?:[1-9]\d{0,15}|manual)$/.test(id) ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 500 ||
    typeof checkedAt !== 'string' ||
    !Number.isFinite(Date.parse(checkedAt))
  )
    return;
  const result: HltbMatch = { id, name, checkedAt };
  for (const field of hours) {
    const n = (value as HltbMatch)[field];
    if (n === undefined) continue;
    if (!Number.isFinite(n) || n <= 0 || n > 1000000) return;
    result[field] = n;
  }
  if (id === 'manual' && !hours.some((field) => result[field])) return;
  return result;
}

export function manualHours(value: string) {
  const text = value.trim().replace(',', '.');
  if (!text) return undefined;
  const n = Number(text);
  if (!/^\d+(\.\d{1,2})?$/.test(text) || n <= 0 || n > 1000000) return NaN;
  return n;
}
