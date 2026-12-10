/**
 * Mon suivi : candidatures gardées UNIQUEMENT sur le téléphone (docs/FONCTIONNALITES.md §4.1, §5).
 * Rien n'est envoyé au serveur ; l'équipe d'Entre-Deux n'y a pas accès.
 *
 * - Stockage : AsyncStorage, une clé par compte (`entre-deux:suivi:v1:<id du compte>`), pour
 *   qu'une autre personne connectée sur le même téléphone ne voie pas ce suivi.
 * - Schéma versionné (`version: 1`), validé par zod à la lecture. Fichier illisible ou d'une
 *   autre version : suivi vide (rien ne plante). Candidature invalide : ignorée, les autres
 *   restent.
 * - Fonctions pures (`addApplication`, `updateApplication`…) testées à part ; les écrans passent
 *   par `useSuivi()` (useSuivi.ts), qui programme aussi les rappels.
 *
 * Contrat pour MOBILE-SOCIAL (Paramètres) : `clearSuivi()` efface tout le suivi de l'appareil
 * (toutes les candidatures, l'objectif et les rappels programmés).
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { z } from 'zod'
import { Constants } from '@/shared/database.types'
import type { ContractType } from '@/shared/labels'
import { normalizeOfferUrl } from '@/shared/offers/rules'
import { DEFAULT_FOLLOW_UP_DAYS, addDays, isLocalDate, type LocalDate } from './dates'
import { persisted, type Persisted } from './persisted'
import { cancelReminder, cancelSuiviReminders } from './reminders'
import { APPLICATION_STATUSES, FOLLOW_UP_STATUSES, type ApplicationStatus } from './statuses'

export { ACTIVE_STATUSES, APPLICATION_STATUSES, FOLLOW_UP_STATUSES, STATUS_LABELS, STATUS_TONES, type ApplicationStatus } from './statuses'

/* ---------- Limites ---------- */

export const SUIVI_LIMITS = {
  company: 80,
  title: 120,
  url: 500,
  notes: 1000,
  applications: 500,
} as const

export const WEEKLY_GOAL = { min: 1, max: 20, default: 3 } as const

/* ---------- Données ---------- */

export type Application = {
  id: string
  company: string
  /** Poste visé. */
  title: string
  contract: ContractType | null
  /** Lien https de l'offre, ou null. */
  url: string | null
  status: ApplicationStatus
  /** Jour d'envoi (AAAA-MM-JJ), ou null si pas encore envoyée. */
  sentOn: LocalDate | null
  /** Jour de relance prévu, ou null. */
  followUpOn: LocalDate | null
  /** Rappel local voulu pour la relance. */
  remind: boolean
  /** Identifiant de la notification programmée (expo-notifications), ou null. */
  reminderId: string | null
  notes: string
  /** Offre d'origine (onglet Offres), ou null. */
  offerId: string | null
  createdAt: string
  updatedAt: string
}

export type SuiviData = {
  version: 1
  weeklyGoal: number
  applications: Application[]
}

export const SUIVI_SCHEMA_VERSION = 1

export const EMPTY_SUIVI: SuiviData = { version: SUIVI_SCHEMA_VERSION, weeklyGoal: WEEKLY_GOAL.default, applications: [] }

const localDate = z.string().refine(isLocalDate)
const isoDateTime = z.string().max(40).refine((value) => !Number.isNaN(Date.parse(value)))
const singleLine = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => value.trim().length > 0 && !/[\u0000-\u001f\u007f]/.test(value))

const applicationSchema = z.object({
  id: z.string().min(1).max(64),
  company: singleLine(SUIVI_LIMITS.company),
  title: singleLine(SUIVI_LIMITS.title),
  contract: z.enum(Constants.public.Enums.contract_type).nullable(),
  url: z
    .string()
    .max(SUIVI_LIMITS.url)
    .refine((value) => normalizeOfferUrl(value) !== null)
    .nullable(),
  status: z.enum(APPLICATION_STATUSES),
  sentOn: localDate.nullable(),
  followUpOn: localDate.nullable(),
  remind: z.boolean(),
  reminderId: z.string().min(1).max(200).nullable(),
  notes: z.string().max(SUIVI_LIMITS.notes),
  offerId: z.string().min(1).max(64).nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})

const fileSchema = z.object({
  version: z.literal(SUIVI_SCHEMA_VERSION),
  weeklyGoal: z.unknown(),
  applications: z.array(z.unknown()).max(SUIVI_LIMITS.applications * 2),
})

const goalSchema = z.number().int().min(WEEKLY_GOAL.min).max(WEEKLY_GOAL.max)

/**
 * Valide un suivi lu sur le téléphone. Ne lève jamais :
 * - format ou version inconnus → suivi vide ;
 * - candidature invalide ou en double → ignorée ;
 * - objectif invalide → objectif par défaut.
 */
export function parseSuivi(raw: unknown): SuiviData {
  const file = fileSchema.safeParse(raw)
  if (!file.success) return EMPTY_SUIVI
  const seen = new Set<string>()
  const applications: Application[] = []
  for (const item of file.data.applications) {
    const parsed = applicationSchema.safeParse(item)
    if (!parsed.success || seen.has(parsed.data.id)) continue
    seen.add(parsed.data.id)
    applications.push(parsed.data)
    if (applications.length >= SUIVI_LIMITS.applications) break
  }
  const goal = goalSchema.safeParse(file.data.weeklyGoal)
  return {
    version: SUIVI_SCHEMA_VERSION,
    weeklyGoal: goal.success ? goal.data : WEEKLY_GOAL.default,
    applications,
  }
}

/* ---------- Saisie (formulaire) ---------- */

/** Champs saisis dans le formulaire « Candidature ». */
export type ApplicationInput = {
  company: string
  title: string
  contract: ContractType | null
  url: string
  status: ApplicationStatus
  sentOn: LocalDate | null
  followUpOn: LocalDate | null
  remind: boolean
  notes: string
  offerId?: string | null
}

export type ApplicationFieldErrors = Partial<Record<'company' | 'title' | 'url' | 'notes' | 'followUpOn', string>>

/** Valeurs prêtes à enregistrer, ou erreurs par champ (messages en français). */
export function validateApplicationInput(
  input: ApplicationInput,
): { ok: true; value: Omit<Application, 'id' | 'reminderId' | 'createdAt' | 'updatedAt'> } | { ok: false; errors: ApplicationFieldErrors } {
  const errors: ApplicationFieldErrors = {}
  const company = input.company.replace(/\s+/g, ' ').trim()
  const title = input.title.replace(/\s+/g, ' ').trim()
  const urlText = input.url.trim()
  const notes = input.notes.replace(/\r\n?/g, '\n').trim()

  if (!company) errors.company = 'Indique l’entreprise (ou l’agence).'
  else if (company.length > SUIVI_LIMITS.company) errors.company = `Entreprise : ${SUIVI_LIMITS.company} caractères maximum.`
  if (!title) errors.title = 'Indique le poste visé.'
  else if (title.length > SUIVI_LIMITS.title) errors.title = `Poste : ${SUIVI_LIMITS.title} caractères maximum.`
  const url = urlText ? normalizeOfferUrl(urlText) : null
  if (urlText && (!url || urlText.length > SUIVI_LIMITS.url)) {
    errors.url = 'Le lien doit commencer par https:// (adresse sécurisée).'
  }
  if (notes.length > SUIVI_LIMITS.notes) errors.notes = `Notes : ${SUIVI_LIMITS.notes} caractères maximum.`
  if (input.sentOn && input.followUpOn && input.followUpOn < input.sentOn) {
    errors.followUpOn = 'La relance ne peut pas être avant l’envoi.'
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors }

  return {
    ok: true,
    value: {
      company,
      title,
      contract: input.contract,
      url,
      status: input.status,
      sentOn: input.sentOn,
      followUpOn: input.followUpOn,
      remind: input.remind,
      notes,
      offerId: input.offerId ?? null,
    },
  }
}

/* ---------- Opérations pures ---------- */

/**
 * Dates complétées selon le statut :
 * - « Envoyée » sans date d'envoi → envoyée aujourd'hui, relance à J+7 si aucune ;
 * - « Relancée » → prochaine relance à J+7 si la date prévue est passée ou absente.
 */
export function applyStatusDefaults<T extends Pick<Application, 'status' | 'sentOn' | 'followUpOn'>>(app: T, today: LocalDate): T {
  if (app.status === 'envoyee') {
    const sentOn = app.sentOn ?? today
    return { ...app, sentOn, followUpOn: app.followUpOn ?? addDays(sentOn, DEFAULT_FOLLOW_UP_DAYS) }
  }
  if (app.status === 'relancee') {
    const sentOn = app.sentOn ?? today
    const followUpOn = app.followUpOn && app.followUpOn > today ? app.followUpOn : addDays(today, DEFAULT_FOLLOW_UP_DAYS)
    return { ...app, sentOn, followUpOn }
  }
  return app
}

export function addApplication(data: SuiviData, application: Application): SuiviData {
  const others = data.applications.filter((item) => item.id !== application.id)
  return { ...data, applications: [application, ...others].slice(0, SUIVI_LIMITS.applications) }
}

export function updateApplication(data: SuiviData, id: string, patch: Partial<Omit<Application, 'id' | 'createdAt'>>, now: Date): SuiviData {
  return {
    ...data,
    applications: data.applications.map((item) => (item.id === id ? { ...item, ...patch, id, updatedAt: now.toISOString() } : item)),
  }
}

export function removeApplication(data: SuiviData, id: string): SuiviData {
  return { ...data, applications: data.applications.filter((item) => item.id !== id) }
}

export function setWeeklyGoal(data: SuiviData, goal: number): SuiviData {
  const clamped = Math.min(WEEKLY_GOAL.max, Math.max(WEEKLY_GOAL.min, Math.round(goal)))
  return { ...data, weeklyGoal: clamped }
}

/** Candidature liée à une offre, s'il y en a une. */
export function findByOffer(data: SuiviData, offerId: string): Application | undefined {
  return data.applications.find((item) => item.offerId === offerId)
}

/** À relancer : envoyée ou relancée, relance prévue aujourd'hui ou avant. */
export function isFollowUpDue(app: Application, today: LocalDate): boolean {
  return FOLLOW_UP_STATUSES.includes(app.status) && app.followUpOn !== null && app.followUpOn <= today
}

/** Ordre d'affichage : à relancer d'abord, puis les plus récemment modifiées. */
export function sortApplications(applications: readonly Application[], today: LocalDate): Application[] {
  return [...applications].sort((a, b) => {
    const due = Number(isFollowUpDue(b, today)) - Number(isFollowUpDue(a, today))
    if (due !== 0) return due
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

/* ---------- Stockage ---------- */

export const SUIVI_KEY_PREFIX = 'entre-deux:suivi:v1:'

export function suiviStorageKey(userId: string): string {
  return `${SUIVI_KEY_PREFIX}${userId}`
}

/** Suivi d'un compte (instance partagée par tous les écrans). */
export function suiviStore(userId: string): Persisted<SuiviData> {
  return persisted({ key: suiviStorageKey(userId), parse: parseSuivi, empty: EMPTY_SUIVI })
}

/**
 * Efface le suivi : candidatures, objectif et rappels programmés.
 * Sans argument : TOUT le suivi de l'appareil (tous les comptes). Avec un id : ce compte.
 * Ne lève pas : un rappel impossible à annuler n'empêche pas l'effacement.
 */
export async function clearSuivi(userId?: string): Promise<void> {
  let keys: string[]
  if (userId) {
    keys = [suiviStorageKey(userId)]
  } else {
    const all = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[])
    keys = all.filter((key) => key.startsWith(SUIVI_KEY_PREFIX))
  }
  for (const key of keys) {
    const id = key.slice(SUIVI_KEY_PREFIX.length)
    const store = suiviStore(id)
    const data = await store.load().catch(() => EMPTY_SUIVI)
    await Promise.all(data.applications.map((app) => (app.reminderId ? cancelReminder(app.reminderId) : Promise.resolve())))
    await store.reset()
  }
  // Filet de sécurité : rappels du suivi dont l'identifiant aurait été perdu.
  await cancelSuiviReminders(userId)
}
