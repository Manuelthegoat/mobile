// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*'] },
  // Screens copy fresh server data and link parameters into state on purpose, so taps can update them straight away.
  { rules: { 'react-hooks/set-state-in-effect': 'off' } },
  { files: ['supabase/tests/*.mjs'], languageOptions: { globals: { Buffer: 'readonly', process: 'readonly' } } },
]);
