/**
 * Stockage chiffré de la session Supabase (modèle « LargeSecureStore » de la doc Supabase).
 *
 * Le trousseau iOS (expo-secure-store) est fait pour de petites valeurs (la doc Supabase cite
 * une limite de 2048 octets), alors qu'une session Supabase dépasse souvent cette taille. D'où :
 * - une clé AES-256 tirée au hasard à CHAQUE écriture, rangée dans le trousseau
 *   (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` : jamais sauvegardée vers un autre appareil) ;
 * - la session chiffrée avec cette clé, rangée dans AsyncStorage.
 *
 * Écart avec l'exemple de la doc Supabase (qui utilise aes-js en mode CTR) : on chiffre en
 * AES-256-GCM avec l'API native d'expo-crypto. GCM authentifie le contenu (une valeur modifiée
 * est refusée) et évite une dépendance JavaScript de plus.
 * Sources : https://supabase.com/docs/guides/getting-started/tutorials/with-expo-react-native
 * (classe LargeSecureStore) et https://docs.expo.dev/versions/latest/sdk/crypto/ (AES).
 *
 * Une valeur illisible (clé perdue, appli réinstallée, contenu altéré) est effacée : la personne
 * se reconnecte, rien ne plante.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { AESEncryptionKey, AESKeySize, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'

/** Interface attendue par supabase-js pour `auth.storage`. */
export type AsyncKeyValueStorage = {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
}

/** Le trousseau n'accepte que lettres, chiffres, « . », « - » et « _ » dans les noms. */
export function secureKeyName(key: string): string {
  return `ed.key.${key.replace(/[^A-Za-z0-9._-]/g, '_')}`
}

/* UTF-8 sans dépendre de TextEncoder/TextDecoder (pas garantis partout sous Hermes). */

export function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = []
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    else {
      bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    }
  }
  return Uint8Array.from(bytes)
}

export function utf8Decode(bytes: Uint8Array): string {
  let out = ''
  let i = 0
  while (i < bytes.length) {
    const byte = bytes[i]
    let code: number
    if (byte < 0x80) {
      code = byte
      i += 1
    } else if (byte >= 0xf0) {
      code = ((byte & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f)
      i += 4
    } else if (byte >= 0xe0) {
      code = ((byte & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f)
      i += 3
    } else {
      code = ((byte & 0x1f) << 6) | (bytes[i + 1] & 0x3f)
      i += 2
    }
    out += String.fromCodePoint(code)
  }
  return out
}

export class LargeSecureStore implements AsyncKeyValueStorage {
  /** File d'attente par clé : une lecture ne croise jamais une écriture de la même clé. */
  private queues = new Map<string, Promise<unknown>>()

  private serialize<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve()
    const next = previous.catch(() => {}).then(task)
    this.queues.set(key, next)
    next
      .finally(() => {
        if (this.queues.get(key) === next) this.queues.delete(key)
      })
      .catch(() => {})
    return next
  }

  private async clear(key: string): Promise<void> {
    await AsyncStorage.removeItem(key)
    await SecureStore.deleteItemAsync(secureKeyName(key), SECURE_STORE_OPTIONS)
  }

  getItem(key: string): Promise<string | null> {
    return this.serialize(key, async () => {
      const sealedBase64 = await AsyncStorage.getItem(key)
      if (!sealedBase64) return null
      const keyHex = await SecureStore.getItemAsync(secureKeyName(key), SECURE_STORE_OPTIONS)
      if (!keyHex) {
        await this.clear(key)
        return null
      }
      try {
        const aesKey = await AESEncryptionKey.import(keyHex, 'hex')
        const sealed = AESSealedData.fromCombined(sealedBase64)
        const bytes = await aesDecryptAsync(sealed, aesKey, { output: 'bytes' })
        return utf8Decode(bytes)
      } catch {
        await this.clear(key)
        return null
      }
    })
  }

  setItem(key: string, value: string): Promise<void> {
    return this.serialize(key, async () => {
      const aesKey = await AESEncryptionKey.generate(AESKeySize.AES256)
      const sealed = await aesEncryptAsync(utf8Encode(value), aesKey)
      await SecureStore.setItemAsync(secureKeyName(key), await aesKey.encoded('hex'), SECURE_STORE_OPTIONS)
      await AsyncStorage.setItem(key, await sealed.combined('base64'))
    })
  }

  removeItem(key: string): Promise<void> {
    return this.serialize(key, () => this.clear(key))
  }
}
