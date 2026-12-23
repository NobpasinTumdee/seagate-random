import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

const LOOP_MSG = 'Animate through useFrameLoop (src/fx/useFrameLoop.ts) so speed never depends on the refresh rate.';
const LOOP_APIS = ['requestAnimationFrame', 'setInterval'];
const DIALOGS = ['alert', 'confirm', 'prompt'];
const DIALOG_MSG = 'Use the in-app Modal instead.';
const windowProps = ['window', 'globalThis'].flatMap((object) => [
  ...DIALOGS.map((property) => ({ object, property, message: DIALOG_MSG })),
  ...LOOP_APIS.map((property) => ({ object, property, message: LOOP_MSG })),
]);

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022, globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-restricted-globals': ['error', ...DIALOGS.map((name) => ({ name, message: DIALOG_MSG })), ...LOOP_APIS.map((name) => ({ name, message: LOOP_MSG }))],
      'no-restricted-properties': ['error', ...windowProps],
    },
  },
  {
    // The shared loop itself, and the refresh-rate simulator that replaces the browser's rAF.
    files: ['src/fx/useFrameLoop.ts', 'src/debug/simulateHz.ts'],
    rules: { 'no-restricted-globals': 'off', 'no-restricted-properties': 'off' },
  },
  {
    // Winner selection must never use Math.random — only crypto.getRandomValues.
    files: ['src/core/draw/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Math.random is forbidden in winner-selection code. Use secureRandomInt().' },
        ...windowProps,
      ],
    },
  },
);
