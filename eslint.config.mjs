// ESLint for the web UI (sonosyt/adapters/http/web/js): ES modules in the browser.
//   npx eslint            (needs: npm install --no-save eslint@9 globals@15)
import globals from 'globals';

export default [
  {
    files: ['sonosyt/adapters/http/web/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser, YT: 'readonly' },   // YT: YouTube's player script, loaded on demand
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-redeclare': 'error',
      'no-shadow': ['error', { builtinGlobals: false }],
      'prefer-const': 'error',
      'no-var': 'error',
      eqeqeq: ['error', 'smart'],
      'no-implicit-globals': 'error',
      'no-use-before-define': ['error', { functions: false, classes: false, variables: false }],
      curly: ['error', 'multi-line'],
    },
  },
];
