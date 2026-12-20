const fs = require('node:fs/promises');
const path = require('node:path');
const execFile = require('node:util').promisify(require('node:child_process').execFile);

// Use the optional system PE reader in isolated mode. The game is never run.
// Only ProductVersion strings carry the full BG3 number, not the fixed fields.
const reader = `
import json, resource, sys
resource.setrlimit(resource.RLIMIT_AS, (768*1024*1024,768*1024*1024))
resource.setrlimit(resource.RLIMIT_CPU, (3,3))
import pefile
with pefile.PE(sys.argv[1],fast_load=True) as pe:
    pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_RESOURCE']])
    if any(v.FileFlags & 0x0b for v in pe.VS_FIXEDFILEINFO):
        sys.exit(1)
    def number(ms,ls):
        return '.'.join(str(n) for n in (ms>>16,ms&65535,ls>>16,ls&65535))
    v, = pe.VS_FIXEDFILEINFO
    fixed = [number(v.ProductVersionMS,v.ProductVersionLS),number(v.FileVersionMS,v.FileVersionLS)]
    print(json.dumps([[table.entries.get(key,b'').decode('utf8').strip()
        for key in (b'ProductName',b'ProductVersion')]+fixed
        for group in pe.FileInfo for item in group for table in getattr(item,'StringTable',[])]))
`;
function productVersion(name, entries) {
  const rayman = ['raymanlegendsretold.exe', 'raymanlegendsretold_plus.exe'].includes(name);
  const elliot = name === 'elliot-win64-shipping.exe';
  if (rayman || elliot || name === 'ffrs-win64-shipping.exe') {
    const expected = rayman
      ? 'RaymanLegendsRetold'
      : elliot
        ? 'The Adventures of Elliot_The Millennium Tales'
        : 'FINAL FANTASY RESONANCE';
    const version = entries[0]?.[2];
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(version) || version === '0.0.0.0') return null;
    if (
      !entries.every(
        ([title, text, product, file]) =>
          title === expected &&
          product === version &&
          file === version &&
          (text === version || (rayman && text === ''))
      )
    )
      return null;
    return { version, source: entries[0][1] ? 'EXE · ProductVersion' : 'EXE · VS_FIXEDFILEINFO' };
  }
  if (name === 'frostpunk2.exe' || name === 'frostpunk2-win64-shipping.exe') {
    const title = name === 'frostpunk2.exe' ? 'BootstrapPackagedGame' : 'Frostpunk 2';
    if (!entries.length || !entries.every(([t, v]) => t === title && v === entries[0][1])) return null;
    // The changelist precedes the release version, e.g. CL-636049-1.6.0_day0_RC4.
    const match = /^Frostpunk2-(?:[a-z0-9_]+-)*CL-\d+-(\d+\.\d+\.\d+(?:\.\d+)?)(?:_[a-z0-9_]+)?$/i.exec(
      entries[0][1]
    );
    return match ? { version: match[1], source: 'EXE · ProductVersion' } : null;
  }
  const aoe = name === 'aoe2de_s.exe';
  if (!aoe && name !== 'bg3.exe' && name !== 'bg3_dx11.exe') return null;
  const expected = aoe ? 'AoE2 DE' : "Baldur's Gate 3";
  const versions = new Set(entries.map(([, v]) => v));
  if (versions.size !== 1 || !entries.some(([title]) => title === expected)) return null;
  const version = entries[0][1];
  const format = aoe ? /^101\.\d{1,6}\.\d{4,6}\.\d{1,4}$/ : /^4\.\d{1,3}\.\d{1,3}\.\d{6,8}$/;
  return format.test(version) ? { version, source: 'EXE · ProductVersion' } : null;
}
async function readProduct(exe) {
  try {
    if (!path.isAbsolute(exe) || (await fs.realpath(exe)) !== exe) return null;
    const stat = await fs.lstat(exe);
    if (!stat.isFile() || stat.size > 512 * 1024 * 1024) return null;
    const { stdout } = await execFile('/usr/bin/python3', ['-I', '-c', reader, exe], {
      timeout: 4000,
      maxBuffer: 16384,
    });
    return productVersion(path.basename(exe).toLowerCase(), JSON.parse(stdout));
  } catch {
    return null;
  }
}
module.exports = { readProduct, productVersion };
