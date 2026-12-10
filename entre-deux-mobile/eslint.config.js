// Configuration ESLint « flat » d'Expo (docs.expo.dev/guides/using-eslint).
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    // src/shared/ est une copie GÉNÉRÉE du site (scripts/sync-shared.mjs) : vérifiée par le lint du site.
    ignores: ['dist/*', '.expo/*', 'ios/*', 'android/*', 'coverage/*', 'expo-env.d.ts', 'src/shared/**'],
  },
  {
    files: ['scripts/**/*.mjs', 'app.config.ts', 'eslint.config.js', 'jest.setup.ts', '**/__tests__/**', '**/*.test.ts', '**/*.test.tsx'],
    languageOptions: {
      globals: { process: 'readonly', Buffer: 'readonly', console: 'readonly', __dirname: 'readonly', require: 'readonly', module: 'writable', jest: 'readonly' },
    },
  },
  {
    // Les fabriques de `jest.mock` doivent utiliser require() (elles sont remontées avant les imports).
    files: ['jest.setup.ts', '**/__tests__/**'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
])
