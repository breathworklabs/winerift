import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryCount, localizeError, readLanguage, translate, tr } from './i18n.ts';
const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  },
  configurable: true,
});
test('switches language and handles plural library counts', () => {
  storage.set('wine-library-language', 'en');
  assert.equal(tr('Włącz Firejail'), 'Enable Firejail');
  assert.equal(translate('en', 'settings'), 'Settings');
  assert.equal(libraryCount('en', 1), '1 game in your library');
  assert.equal(libraryCount('en', 10), '10 games in your library');
  storage.set('wine-library-language', 'pl');
  assert.equal(tr('Włącz Firejail'), 'Włącz Firejail');
  assert.equal(libraryCount('pl', 2), '2 gry w Twojej bibliotece');
  assert.equal(libraryCount('pl', 12), '12 gier w Twojej bibliotece');
  assert.equal(readLanguage('missing'), 'pl');
});
test('translates app errors while preserving paths and system details', () => {
  storage.set('wine-library-language', 'en');
  const error = new Error(
    "Error invoking remote method 'wizard:prepare-installer': Error: Instalator nie jest zwykłym plikiem. Katalog gry zachowano: /tmp/moja gra"
  );
  assert.equal(
    localizeError(error),
    'The installer is not a regular file. Game directory preserved: /tmp/moja gra'
  );
  assert.equal(localizeError({ message: 'Nie znaleziono gry.' }), 'Game not found.');
  storage.set('wine-library-language', 'pl');
  assert.match(localizeError(error), /Instalator nie jest zwykłym plikiem/);
});

test('all static tr calls have English translations', async () => {
  const ts = await import('typescript');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { hasEnglishText } = await import('./i18n.ts');
  async function files(dir: string): Promise<string[]> {
    const result: string[] = [];
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) result.push(...(await files(file)));
      else if (file.endsWith('.tsx')) result.push(file);
    }
    return result;
  }
  const missing: string[] = [];
  for (const file of await files('src')) {
    const content = await fs.readFile(file, 'utf8');
    const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node: import('typescript').Node) {
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(source) === 'tr' &&
        node.arguments.length === 1 &&
        ts.isStringLiteral(node.arguments[0]) &&
        !hasEnglishText(node.arguments[0].text)
      )
        missing.push(`${file}: ${node.arguments[0].text}`);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(missing, []);
});

test('installer errors translate dynamic exit details and retain diagnostics', () => {
  storage.set('wine-library-language', 'en');
  const value = localizeError(
    new Error(
      "Error invoking remote method 'wizard:prepare-installer': Error: Instalator zakończył się kodem 1 (sygnał brak). Katalog gry zachowano: /games/example"
    )
  );
  assert.match(value, /Installer exited with code 1/);
  assert.match(value, /Game directory preserved: \/games\/example/);
});

test('application-generated static backend errors have English translations', async () => {
  const ts = await import('typescript');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { englishErrors } = await import('./error-translations.ts');
  async function files(dir: string): Promise<string[]> {
    const result: string[] = [];
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) result.push(...(await files(file)));
      else if (/\.(cjs|ts)$/.test(file) && !file.includes('.test.')) result.push(file);
    }
    return result;
  }
  const missing: string[] = [];
  const alreadyEnglish = new Set(['Malformed /proc stat', 'Missing process UID']);
  for (const file of [...(await files('electron')), ...(await files('src/main'))]) {
    const content = await fs.readFile(file, 'utf8');
    const source = ts.createSourceFile(
      file,
      content,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS
    );
    function visit(node: import('typescript').Node) {
      if (
        ts.isNewExpression(node) &&
        node.expression.getText(source) === 'Error' &&
        node.arguments?.length &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        const text = node.arguments[0].text;
        if (!alreadyEnglish.has(text) && !Object.hasOwn(englishErrors, text))
          missing.push(`${file}: ${text}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(missing, []);
});
