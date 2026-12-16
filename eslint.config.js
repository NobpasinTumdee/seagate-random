import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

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
      'no-restricted-globals': [
        'error',
        { name: 'alert', message: 'Use the in-app Modal instead.' },
        { name: 'confirm', message: 'Use the in-app Modal instead.' },
        { name: 'prompt', message: 'Use the in-app Modal instead.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'alert', message: 'Use the in-app Modal instead.' },
        { object: 'window', property: 'confirm', message: 'Use the in-app Modal instead.' },
        { object: 'window', property: 'prompt', message: 'Use the in-app Modal instead.' },
      ],
    },
  },
  {
    // Winner selection must never use Math.random — only crypto.getRandomValues.
    files: ['src/core/draw/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Math.random is forbidden in winner-selection code. Use secureRandomInt().' },
        { object: 'window', property: 'alert' },
        { object: 'window', property: 'confirm' },
        { object: 'window', property: 'prompt' },
      ],
    },
  },
);
