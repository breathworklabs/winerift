import js from '@eslint/js';
import ts from 'typescript-eslint';
import globals from 'globals';
export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '.stage/**',
      'release*/**',
      'demo-output/**',
      'site/**',
      'launch-drafts/**',
    ],
  },
  {
    files: ['electron/**/*.cjs', 'steam-service/**/*.cjs', 'scripts/**/*.cjs', 'tests/**/*.mjs', '*.js'],
    languageOptions: { globals: globals.node },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-control-regex': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'vite.config.ts'],
    languageOptions: { parser: ts.parser },
    plugins: { '@typescript-eslint': ts.plugin },
    rules: {
      ...js.configs.recommended.rules,
      'no-irregular-whitespace': ['error', { skipJSXText: true, skipTemplates: true }],
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-control-regex': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
];
