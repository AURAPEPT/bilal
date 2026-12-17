/**
 * Préparation commune des tests : variables publiques factices (aucun secret), stockage local
 * en mémoire, module Google simulé.
 */
/// <reference types="node" />
import { jest } from '@jest/globals'
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://projet-test.supabase.co'
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-de-test'
process.env.EXPO_PUBLIC_SITE_URL = 'https://entre-deux.test'
process.env.EXPO_PUBLIC_CONTACT_EMAIL = 'contact@entre-deux.test'

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
)

// Simulation fournie par la bibliothèque (chemin direct : le paquet n'exporte pas ce fichier).
require('./node_modules/@react-native-google-signin/google-signin/jest/build/jest/setup')
