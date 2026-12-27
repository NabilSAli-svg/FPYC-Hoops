import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

// Deliberately narrow: this isn't a general style linter, it's a small set
// of correctness rules chosen because they map to real bug classes, kept
// as hard errors so CI actually blocks on them. Broad stylistic rule sets
// (react/recommended, eslint:recommended wholesale, etc.) were tried and
// produced 150+ pre-existing warnings across the untouched legacy pages
// of this app -- that noise would bury real findings and make the first
// CI run fail for unrelated reasons, so this stays intentionally small.
// Add a rule here when a new regression traces back to something lint
// could have caught; resist adding rules "just because they're good
// practice" if they'd flag a pile of pre-existing code with no bug.
export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  {
    files: ['public/sw.js'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.serviceworker },
    },
  },
  {
    files: ['**/*.{js,jsx,mjs}'],
    ignores: ['public/sw.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // Only the two classic, narrow hooks rules -- not the plugin's full
      // "recommended" bundle, which also pulls in newer React-Compiler-style
      // checks (e.g. "refs during render") that fired on long-standing,
      // working code with no actual bug, unrelated to anything that's ever
      // broken in this app.
      'react-hooks/rules-of-hooks': 'error',
      // A hook with a missing dependency is exactly how
      // src/shared/useLocalStorage.js silently used a stale `initialValue`
      // -- real, flagged by this rule.
      'react-hooks/exhaustive-deps': 'warn',

      // Two keys with the same name in one object literal: whichever is
      // last silently wins. This is the mechanical shape of "I meant to
      // change `time` but there's already a `time` above it" -- the kind
      // of copy/paste mistake that's easy to make across the many
      // generated schedule rows in store.js.
      'no-dupe-keys': 'error',
      'no-dupe-else-if': 'error',
      'no-duplicate-case': 'error',
      'no-const-assign': 'error',
      'no-self-assign': 'error',
      'no-undef': 'error',
      'no-dupe-args': 'error',
      'no-unsafe-negation': 'error',
    },
  },
];
