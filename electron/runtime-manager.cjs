const fs = require('node:fs/promises');
const path = require('node:path');
const winehq = require('./winehq.cjs');

const tools = [
  { id: 1493710, name: 'Proton Experimental', pattern: /^Proton - Experimental$/i },
  { id: 3658110, name: 'Proton 10.0', pattern: /^Proton 10\.0(?: \(Beta\))?$/i },
  { id: 2805730, name: 'Proton 9.0', pattern: /^Proton 9\.0(?: \(Beta\))?$/i },
];
const unavailable = () => new Error('Środowisko jest niedostępne. Odśwież listę.');
const wineName = (pkg) => 'wine-' + pkg.channel + '-' + pkg.version;
async function publish(root, name, space, prepare) {
  if (path.basename(name) !== name || !name.match(/^(wine|proton)-[\w.+~-]+$/i)) throw unavailable();
  const dest = path.join(root, name);
  await fs.mkdir(root, { mode: 0o755 }).catch((e) => {
    if (e.code !== 'EEXIST') throw e;
  });
  if ((await fs.realpath(root)) !== root) throw unavailable();
  const disk = await fs.statfs(root);
  if (disk.bavail * disk.bsize < space + 128 * 1024 * 1024)
    throw new Error('Brak miejsca na nowe środowisko.');
  let dir;
  try {
    const exists = await fs.lstat(dest).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (exists) throw new Error('Ta wersja jest już zachowana.');
    dir = await fs.mkdtemp(path.join(root, '.install-'));
    const tree = await prepare(dir);
    await fs.rename(tree, dest);
    return dest;
  } finally {
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
}
async function steamInfo(items) {
  return Promise.all(
    tools.map(async ({ id, name, pattern }) => {
      const item = items.find(
        (i) =>
          i.kind === 'proton' &&
          pattern.test(path.basename(path.dirname(i.path))) &&
          i.path.endsWith('/proton') &&
          path.dirname(i.path).includes('/steamapps/common/')
      );
      if (!item) return { id, name };
      const folder = path.dirname(item.path);
      const manifest = path.join(folder, '../../appmanifest_' + id + '.acf');
      const info = await fs.readFile(manifest, 'utf8').catch(() => '');
      const build = info.match(/"buildid"\s+"(\d+)"/i)?.[1];
      const state = info.match(/"StateFlags"\s+"(\d+)"/i)?.[1];
      const ready = state === '4' && info.match(/"installdir"\s+"([^"]+)"/i)?.[1] === path.basename(folder);
      return { id, name, folder, build, ready, copy: build ? 'proton-' + id + '-' + build : undefined };
    })
  );
}
async function retainProton(root, tool) {
  if (!tool.ready || !tool.build || !tool.copy) throw unavailable();
  const version = await fs.readFile(path.join(tool.folder, 'version'), 'utf8');
  return publish(root, tool.copy, 2 * 1024 ** 3, async (dir) => {
    const tree = path.join(dir, 'copy');
    await fs.cp(tool.folder, tree, {
      recursive: true,
      verbatimSymlinks: true,
      mode: fs.constants.COPYFILE_FICLONE,
    });
    const after = (await steamInfo([{ kind: 'proton', path: path.join(tool.folder, 'proton') }])).find(
      (x) => x.id === tool.id
    );
    if (
      !after?.ready ||
      after.build !== tool.build ||
      version !== (await fs.readFile(path.join(tree, 'version'), 'utf8'))
    )
      throw unavailable();
    await fs.access(path.join(tree, 'proton'), fs.constants.X_OK);
    return tree;
  });
}
function registerRuntimes({ app, ipcMain, dialog, shell, gate, uiText, verifyGameStopped }) {
  const runtime = require('./wizard-runtime.cjs');
  const home = app.getPath('home');
  const managed = () => path.join(runtime.defaultRoot, '.runtimes');
  const discover = () => runtime.discoverRuntimes({ home: app.getPath('home') });
  let catalog = [];
  ipcMain.handle('runtime:list', async () => {
    const items = await discover();
    const steam = await steamInfo(items);
    return {
      root: managed(),
      items,
      steam,
      hidden: runtime.inHome(home, managed()),
      fixed: !!process.env.WGM_GAMES_ROOT,
    };
  });
  ipcMain.handle('runtime:catalog', async () => {
    catalog = await winehq.catalog();
    return catalog.map((pkg) => ({
      label: pkg.label,
      bytes: pkg.bytes,
      installed: pkg.installed,
      key: wineName(pkg),
    }));
  });
  ipcMain.handle(
    'runtime:change',
    gate.write(async (_event, action, key) => {
      if (action === 'root') {
        if (process.env.WGM_GAMES_ROOT) throw unavailable();
        const selected = await dialog.showOpenDialog({
          properties: ['openDirectory'],
          title: uiText('Wybierz katalog gier poza HOME', 'Choose a games directory outside HOME'),
        });
        if (selected.canceled) return false;
        await runtime.chooseRoot(app.getPath('userData'), home, selected.filePaths[0]);
        return true;
      }
      const root = managed();
      if (action === 'retain' || action === 'wine') {
        const actual = await fs.realpath(runtime.defaultRoot);
        if (actual !== runtime.defaultRoot || runtime.inHome(home, actual))
          throw new Error('Wybierz katalog docelowy poza katalogiem domowym.');
      }
      const confirm = async (message, detail) => {
        const answer = await dialog.showMessageBox({
          type: 'question',
          message,
          detail,
          buttons: [uiText('Kontynuuj', 'Continue'), uiText('Anuluj', 'Cancel')],
          defaultId: 1,
          cancelId: 1,
        });
        return answer.response === 0;
      };
      if (action === 'wine') {
        const pkg = catalog.find((item) => wineName(item) === key);
        if (!pkg) throw unavailable();
        if (
          !(await confirm(
            pkg.label,
            uiText(
              'Pobierz z WineHQ i zainstaluj w osobnym katalogu.',
              'Download from WineHQ and install separately.'
            ) +
              '\n' +
              path.join(root, key)
          ))
        )
          return false;
        await publish(root, key, pkg.bytes + pkg.installed, (dir) => winehq.extract(pkg, dir));
        return true;
      }
      const tool = (await steamInfo(await discover())).find((t) => t.id === key);
      if (!tool) throw unavailable();
      if (!(await verifyGameStopped()))
        throw new Error('Zamknij gry, Wine, Proton i Firejail przed zmianą środowiska.');
      if (action === 'retain' && tool.copy) {
        if (
          !(await confirm(
            tool.name,
            uiText(
              'Zachowaj osobną kopię tego wydania przed aktualizacją.',
              'Keep a separate copy of this build before updating.'
            ) +
              '\n' +
              path.join(root, tool.copy)
          ))
        )
          return false;
        await retainProton(root, tool);
        return true;
      }
      if (action !== 'steam') throw unavailable();
      if (
        !(await confirm(
          tool.name,
          tool.folder
            ? uiText(
                'Steam sprawdzi pliki i może zastąpić obecne wydanie. Najpierw zachowaj kopię, jeżeli chcesz do niego wrócić.',
                'Steam will verify files and may replace this build. Keep a copy first if you want to return to it.'
              )
            : uiText(
                'W Steam wybierz bibliotekę poza katalogiem domowym, aby Firejail widział Protona.',
                'Choose a Steam library outside your home directory so Firejail can access Proton.'
              )
        ))
      )
        return false;
      await shell.openExternal('steam://' + (tool.folder ? 'validate' : 'install') + '/' + tool.id);
      return true;
    })
  );
}
module.exports = { registerRuntimes, publish, steamInfo, retainProton };
