// Only inspect the chosen path. Never start a program or query a catalog to name it.
const libraryFolder =
  /^(?:[a-z]:|home|users|media|mnt|tmp|temp|data|desktop|pulpit|downloads?|pobrane|documents|dokumenty|new|nowe|games?|gry(?: wine| pc)?|steamapps|common|(?:gog|epic)(?: games)?|program files(?: \(x86\))?|drive_c|prefix|wine|proton|installers?|instalatory)$/i;
const nestedFolder =
  /^(?:bin(?:32|64)?|binaries|win(?:32|64)|x(?:86|64)|amd64|windows(?:noeditor)?|release|shipping|retail|setup|install|(?:disc|disk|dvd|cd)[ _-]*\d*)$/i;
const generic =
  /^(?:(?:setup|install(?:er)?|launcher|launch|start|play|game|autorun|unins|uninstall|updater?|patch|demo)(?:[ _.-]*(?:x?(?:32|64|86)(?:bit)?|\d+|game|launcher))?|unitycrashhandler64|dxwebsetup|quicksfv)$/i;
const packageTag = /repack|\bgog\b|\bsteam\b|multi\d+|(?:32|64)[\s-]?bit|build\s*\d+|v\d+\.\d+/i;

function titlePart(value: string) {
  if (generic.test(value)) return '';
  const clean = value
    .replace(/\[[^\]]*\]|\([^)]*\)/g, (tag) => (packageTag.test(tag) ? ' ' : tag))
    .replace(
      /(?:^|[ ._-]+)(?:v(?:er(?:sion)?)?\.?\s*\d+|\d+\.\d+[a-z]?|build[ ._-]*\d+)(?=$|[ ._()+-]).*$/i,
      ''
    )
    .replace(/^(?:setup|install(?:er)?)[ ._-]+/i, '')
    .replace(/(?:[ ._-]+(?:win(?:32|64)|shipping|x64|x86|launcher|setup|installer|dx1[12]))+$/i, '')
    .replace(/(?:[A-Z]\.){2,}|[._]+/g, (part) => (/^[A-Z]/.test(part) ? part : ' '))
    .replace(/^[\s-]+|[\s-]+$/g, '')
    .replace(/\s+/g, ' ');
  if (!clean || generic.test(clean) || !/[\p{L}\p{N}]/u.test(clean)) return '';
  const title = clean.replace(/(\p{Ll})(?=\p{Lu}\p{Ll})/gu, '$1 ').replace(/(\p{Ll})(\d+)$/u, '$1 $2');
  return title === title.toLowerCase()
    ? title.replace(/(^|[\s-])\p{Ll}/gu, (letter) => letter.toUpperCase())
    : title;
}

export function suggestGameTitle(sourcePath: string) {
  if (sourcePath.length > 4096 || sourcePath.includes('\0')) return '';
  const parts = sourcePath
    .trim()
    .split(/[\\/]+/)
    .filter(Boolean);
  const file = parts.pop();
  if (!file || !/\.exe$/i.test(file) || parts.some((part) => part === '..')) return '';
  const stem = file.slice(0, -4);
  const fromFile = titlePart(stem);
  // Walk past layout directories like Binaries/Win64, bin/x64 and DVD1.
  while (parts.length && nestedFolder.test(parts.at(-1)!)) parts.pop();
  const folder = parts.at(-1);
  if (!folder || libraryFolder.test(folder) || /^(?:home|users|media)$/i.test(parts.at(-2) ?? ''))
    return fromFile;
  const fromFolder = titlePart(folder);
  // A named package in an arbitrary download folder often carries its own title.
  if (
    fromFile &&
    (/^(?:setup|install(?:er)?)[ ._-]/i.test(stem) || (!fromFolder.includes(' ') && fromFile.includes(' ')))
  )
    return fromFile;
  return fromFolder || fromFile;
}
