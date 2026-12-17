/**
 * Valeur gardée sur le téléphone (AsyncStorage), partagée entre les écrans.
 *
 *   const store = persisted({ key, parse, empty })
 *   const { ready, value } = usePersisted(store)
 *   await store.update((current) => next)
 *
 * - Lecture au premier usage, puis validation par `parse` : une donnée illisible ou corrompue
 *   donne `empty` (jamais de plantage). Elle sera remplacée à la prochaine écriture.
 * - Écritures en file : deux mises à jour rapprochées ne s'écrasent pas.
 * - Une seule instance par clé (registre) : tous les écrans voient la même valeur.
 *
 * Utilisé par Mon suivi, les favoris des offres et la liste de contrôle des Outils
 * (propriétaire : MOBILE-TAFF). Rien n'est envoyé au serveur.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useSyncExternalStore } from 'react'

export type PersistedState<T> = { ready: boolean; value: T }

export type Persisted<T> = {
  readonly key: string
  getSnapshot: () => PersistedState<T>
  subscribe: (listener: () => void) => () => void
  /** Lit la valeur enregistrée (une seule fois), puis la renvoie depuis la mémoire. */
  load: () => Promise<T>
  /** Applique `updater` à la valeur courante, l'enregistre et la diffuse. */
  update: (updater: (current: T) => T) => Promise<T>
  /** Efface la valeur enregistrée et revient à `empty`. */
  reset: () => Promise<void>
}

export type PersistedOptions<T> = {
  key: string
  /** Valide une donnée lue (JSON déjà décodé) ; doit renvoyer une valeur sûre, jamais lever. */
  parse: (raw: unknown) => T
  empty: T
}

/** Erreur d'écriture sur le téléphone (stockage plein, par exemple). */
export class LocalSaveError extends Error {
  constructor() {
    super('Enregistrement impossible sur ce téléphone. Libère un peu d’espace et réessaie.')
    this.name = 'LocalSaveError'
  }
}

function createPersisted<T>({ key, parse, empty }: PersistedOptions<T>): Persisted<T> {
  let state: PersistedState<T> = { ready: false, value: empty }
  let loading: Promise<T> | null = null
  let queue: Promise<unknown> = Promise.resolve()
  const listeners = new Set<() => void>()

  const set = (value: T) => {
    state = { ready: true, value }
    for (const listener of listeners) listener()
  }

  async function read(): Promise<T> {
    try {
      const raw = await AsyncStorage.getItem(key)
      if (raw === null) return empty
      return parse(JSON.parse(raw))
    } catch {
      // JSON illisible ou stockage indisponible : on repart d'une valeur vide.
      return empty
    }
  }

  function load(): Promise<T> {
    if (state.ready) return Promise.resolve(state.value)
    if (!loading) {
      loading = read().then((value) => {
        if (!state.ready) set(value)
        return state.value
      })
    }
    return loading
  }

  function update(updater: (current: T) => T): Promise<T> {
    const run = async () => {
      const next = updater(await load())
      set(next)
      try {
        await AsyncStorage.setItem(key, JSON.stringify(next))
      } catch {
        throw new LocalSaveError()
      }
      return next
    }
    const result = queue.then(run, run)
    queue = result.catch(() => undefined)
    return result
  }

  async function reset(): Promise<void> {
    const run = async () => {
      set(empty)
      loading = Promise.resolve(empty)
      await AsyncStorage.removeItem(key).catch(() => undefined)
    }
    const result = queue.then(run, run)
    queue = result.catch(() => undefined)
    return result
  }

  return {
    key,
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    load,
    update,
    reset,
  }
}

const registry = new Map<string, Persisted<unknown>>()

/** Instance unique pour cette clé (créée au premier appel). */
export function persisted<T>(options: PersistedOptions<T>): Persisted<T> {
  const existing = registry.get(options.key)
  if (existing) return existing as Persisted<T>
  const created = createPersisted(options)
  registry.set(options.key, created as Persisted<unknown>)
  return created
}

/** Oublie les instances en mémoire (tests). */
export function forgetPersistedInstances(): void {
  registry.clear()
}

/** Valeur courante d'un `Persisted`, lue au premier rendu et mise à jour en direct. */
export function usePersisted<T>(store: Persisted<T>): PersistedState<T> {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  useEffect(() => {
    store.load().catch(() => undefined)
  }, [store])
  return snapshot
}
