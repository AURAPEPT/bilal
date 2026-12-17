/**
 * Tests unitaires (jest-expo + @testing-library/react-native). Voir docs/TESTING.md.
 * Les fonctions natives (trousseau, Apple, Google, photothèque) sont simulées : ce qui doit être
 * vérifié sur un vrai iPhone est listé dans docs/TESTING.md.
 */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    // Icônes Lucide importées une par une : version CommonJS du paquet pour Jest (la version
    // « react-native » est en .mjs).
    '^lucide-react-native/icons/(.*)$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/icons/$1.js',
  },
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|standard-navigation|lucide-react-native|@react-native-google-signin))',
  ],
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/.expo/', '/ios/', '/android/'],
  clearMocks: true,
}
