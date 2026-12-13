# Contributing to WineRift

Use Linux x86-64, Node.js 24 and npm. For the full test suite install Wine, Python 3, Firejail, Winetricks, Cabextract and Bubblewrap with overlay support. CI uses Ubuntu 26.04. From the repository root run the following commands.

```sh
npm ci
npm test
npm run build
npm start
```

If the Electron binary is missing, run `npx --no-install install-electron` after installing dependencies. On Ubuntu, review [sandbox setup (Polish)](docs/SANDBOX.md) if startup fails.

## Before opening a pull request

- Keep changes focused. Include reproduction steps and a regression test for fixes.
- Test storage changes on a disposable profile. Development launches can share data with an installed copy.
- Check both languages and themes for interface changes. Use fictional games in public screenshots.
- Explain new filesystem access and network requests. Preserve opt-in settings.
- After changing dependencies, run `node scripts/notices.cjs` and review the generated notices.

Use the issue forms for bugs and suggestions. Report vulnerabilities [privately](SECURITY.md).
