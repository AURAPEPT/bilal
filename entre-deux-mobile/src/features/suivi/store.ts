/**
 * Mon suivi : candidatures gardées UNIQUEMENT sur le téléphone (docs/FONCTIONNALITES.md §4.1, §5).
 * Rien n'est envoyé au serveur ; l'équipe d'Entre-Deux n'y a pas accès.
 *
 * - Stockage : AsyncStorage, une clé par compte (`entre-deux:suivi:v1:<id du compte>`), pour
 *   qu'une autre personne connectée sur le même téléphone ne voie pas ce suivi. Le « v1 » de la
 *   clé est le nom de l'espace de stockage ; la version du SCHÉMA est dans la donnée (`version`).
 * - Schéma versionné, validé par zod à la lecture :
 *   - version 2 (v1.1) : entretien (date, heure, lieu, rappel la veille), historique des statuts
 *     (relances, réponses), semaine où l'objectif a été salué ;
 *   - version 1 (v1.0) : lue puis convertie sans perte (`migrateSuivi`) : chaque champ v1 est
 *     gardé tel quel, les nouveaux champs prennent une valeur vide (pas d'entretien noté,
 *     historique vide). La donnée est réécrite en version 2 à la prochaine modification.
 *   Fichier illisible ou d'une version inconnue : suivi vide (rien ne plante). Candidature
 *   invalide : ignorée, les autres restent. Entretien ou historique invalide : vidé, la
 *   candidature reste.
 * - Fonctions pures (`addApplication`, `updateApplication`…) testées à part ; les écrans passent
 *   par `useSuivi()` (useSuivi.ts), qui programme aussi les rappels.
 *
 * Contrat pour MOBILE-SOCIAL (Paramètres) : `clearSuivi()` efface tout le suivi de l'appareil
 * (toutes les candidatures, l'objectif, les rappels programmés et les fichiers de récap exportés).
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { z } from 'zod'
import { Constants } from '@/shared/database.types'
import type { ContractType } from '@/shared/labels'
import { normalizeOfferUrl } from '@/shared/offers/rules'
import { DEFAULT_FOLLOW_UP_DAYS, addDays, isLocalDate, isLocalTime, type LocalDate, type LocalTime } from './dates'
import { deleteRecapExports } from './exportFiles'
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
  /** Lieu de l'entretien (« En visio », une adresse courte…). */
  place: 100,
  applications: 500,
  /** Changements de statut gardés par candidature (les plus anciens partent d'abord). */
  history: 30,
} as const

export const WEEKLY_GOAL = { min: 1, max: 20, default: 3 } as const

/* ---------- Données ---------- */

/** Entretien noté sur une candidature (statut « Entretien »). */
export type Interview = {
  /** Jour de l'entretien (AAAA-MM-JJ, heure locale). */
  on: LocalDate
  /** Heure locale « HH:MM », ou null si elle n'est pas encore connue. */
  time: LocalTime | null
  /** Lieu, ou « En visio » : texte court sur une ligne, vide si pas encore connu. */
  place: string
  /** Rappel local voulu la veille à 18 h. */
  remind: boolean
  /** Identifiant de la notification programmée (expo-notifications), ou null. */
  reminderId: string | null
}

/** Changement de statut, daté du jour où il a été noté. */
export type StatusEvent = { status: ApplicationStatus; on: LocalDate }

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
  /** Entretien noté (v2), ou null. Gardé après un refus ou une embauche, pour le récap. */
  interview: Interview | null
  /** Changements de statut notés (v2), du plus ancien au plus récent. Vide pour une donnée v1. */
  history: StatusEvent[]
}

export const SUIVI_SCHEMA_VERSION = 2

export type SuiviData = {
  version: typeof SUIVI_SCHEMA_VERSION
  weeklyGoal: number
  applications: Application[]
  /** Lundi de la dernière semaine où l'objectif a été atteint et salué (une fois par semaine). */
  goalMetWeek: LocalDate | null
}

export const EMPTY_SUIVI: SuiviData = { version: SUIVI_SCHEMA_VERSION, weeklyGoal: WEEKLY_GOAL.default, applications: [], goalMetWeek: null }

const localDate = z.string().refine(isLocalDate)
const isoDateTime = z.string().max(40).refine((value) => !Number.isNaN(Date.parse(value)))
const singleLine = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => value.trim().length > 0 && !/[\u0000-\u001f\u007f]/.test(value))

const shortText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/[\u0000-\u001f\u007f]/.test(value))

const interviewSchema = z.object({
  on: localDate,
  time: z.string().refine(isLocalTime).nullable(),
  place: shortText(SUIVI_LIMITS.place),
  remind: z.boolean(),
  reminderId: z.string().min(1).max(200).nullable(),
})

const statusEventSchema = z.object({ status: z.enum(APPLICATION_STATUSES), on: localDate })

/** Champs de la version 1 (inchangés en version 2). */
const applicationV1Schema = z.object({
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

/** Version 2 : champs v1 + entretien et historique (invalides → vidés, la candidature reste). */
const applicationV2Schema = applicationV1Schema.extend({
  interview: interviewSchema.nullable().catch(null),
  history: z
    .array(z.unknown())
    .catch([])
    .transform((items) =>
      items
        .map((item) => statusEventSchema.safeParse(item))
        .flatMap((result) => (result.success ? [result.data] : []))
        .slice(-SUIVI_LIMITS.history),
    ),
})

const fileSchema = z.object({
  version: z.union([z.literal(1), z.literal(SUIVI_SCHEMA_VERSION)]),
  weeklyGoal: z.unknown(),
  applications: z.array(z.unknown()).max(SUIVI_LIMITS.applications * 2),
  goalMetWeek: z.unknown().optional(),
})

const goalSchema = z.number().int().min(WEEKLY_GOAL.min).max(WEEKLY_GOAL.max)

/**
 * Conversion d'une candidature v1 (déjà validée) en v2, sans perte : tous les champs v1 sont
 * repris tels quels ; aucun entretien noté, historique vide (on n'invente pas de date passée).
 */
export function migrateApplicationV1(app: z.infer<typeof applicationV1Schema>): Application {
  return { ...app, interview: null, history: [] }
}

/**
 * Valide un suivi lu sur le téléphone (version 1 ou 2) et le rend en version 2. Ne lève jamais :
 * - format ou version inconnus → suivi vide ;
 * - version 1 → convertie (`migrateApplicationV1`) ;
 * - candidature invalide ou en double → ignorée ;
 * - objectif invalide → objectif par défaut.
 */
export function parseSuivi(raw: unknown): SuiviData {
  const file = fileSchema.safeParse(raw)
  if (!file.success) return EMPTY_SUIVI
  const fromV1 = file.data.version === 1
  const seen = new Set<string>()
  const applications: Application[] = []
  for (const item of file.data.applications) {
    let parsed: Application | null = null
    if (fromV1) {
      const v1 = applicationV1Schema.safeParse(item)
      parsed = v1.success ? migrateApplicationV1(v1.data) : null
    } else {
      const v2 = applicationV2Schema.safeParse(item)
      parsed = v2.success ? v2.data : null
    }
    if (!parsed || seen.has(parsed.id)) continue
    seen.add(parsed.id)
    applications.push(parsed)
    if (applications.length >= SUIVI_LIMITS.applications) break
  }
  const goal = goalSchema.safeParse(file.data.weeklyGoal)
  const goalMetWeek = localDate.safeParse(file.data.goalMetWeek)
  return {
    version: SUIVI_SCHEMA_VERSION,
    weeklyGoal: goal.success ? goal.data : WEEKLY_GOAL.default,
    applications,
    goalMetWeek: !fromV1 && goalMetWeek.success ? goalMetWeek.data : null,
  }
}

/* ---------- Saisie (formulaire) ---------- */

/** Entretien saisi dans le formulaire (le rappel est géré par `useSuivi`). */
export type InterviewInput = {
  on: LocalDate
  time: LocalTime | null
  place: string
  remind: boolean
}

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
  /** Entretien : `null` pour le retirer ; absent (`undefined`) pour garder celui qui est noté. */
  interview?: InterviewInput | null
}

export type ApplicationFieldErrors = Partial<Record<'company' | 'title' | 'url' | 'notes' | 'followUpOn' | 'place', string>>

/** Valeurs validées, prêtes à fusionner avec la candidature (identifiants et rappels à part). */
export type ValidatedApplication = Omit<Application, 'id' | 'reminderId' | 'createdAt' | 'updatedAt' | 'interview' | 'history'> & {
  interview?: InterviewInput | null
}

/** Valeurs prêtes à enregistrer, ou erreurs par champ (messages en français). */
export function validateApplicationInput(input: ApplicationInput): { ok: true; value: ValidatedApplication } | { ok: false; errors: ApplicationFieldErrors } {
  const errors: ApplicationFieldErrors = {}
  const company = input.company.replace(/\s+/g, ' ').trim()
  const title = input.title.replace(/\s+/g, ' ').trim()
  const urlText = input.url.trim()
  const notes = input.notes.replace(/\r\n?/g, '\n').trim()
  const interview = input.interview ? { ...input.interview, place: input.interview.place.replace(/\s+/g, ' ').trim() } : input.interview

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
  if (interview && interview.place.length > SUIVI_LIMITS.place) errors.place = `Lieu : ${SUIVI_LIMITS.place} caractères maximum.`
  if (interview && (!isLocalDate(interview.on) || (interview.time !== null && !isLocalTime(interview.time)))) {
    errors.place = errors.place ?? 'Date ou heure de l’entretien invalide.'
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
      ...(interview === undefined ? {} : { interview }),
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

/**
 * Historique après un changement de statut : ajoute l'événement s'il change quelque chose
 * (nouveau statut, ou nouveau jour pour une deuxième relance), garde les plus récents.
 */
export function withStatusEvent(history: readonly StatusEvent[], status: ApplicationStatus, today: LocalDate): StatusEvent[] {
  const last = history[history.length - 1]
  if (last && last.status === status && last.on === today) return [...history]
  return [...history, { status, on: today }].slice(-SUIVI_LIMITS.history)
}

/** Vrai si la candidature est passée (ou est encore) par l'un de ces statuts. */
export function hasReached(app: Pick<Application, 'status' | 'history'>, statuses: readonly ApplicationStatus[]): boolean {
  return statuses.includes(app.status) || app.history.some((event) => statuses.includes(event.status))
}

/** Jours où une relance a été notée (statut « Relancée »), du plus ancien au plus récent. */
export function relanceDays(app: Pick<Application, 'history'>): LocalDate[] {
  return app.history.filter((event) => event.status === 'relancee').map((event) => event.on)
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
 * Efface le suivi : candidatures, objectif, rappels programmés (relances et entretiens) et
 * fichiers CSV du récap.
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
    const ids = data.applications.flatMap((app) => [app.reminderId, app.interview?.reminderId ?? null]).filter((id): id is string => id !== null)
    await Promise.all(ids.map((id) => cancelReminder(id)))
    await store.reset()
  }
  // Filet de sécurité : rappels du suivi dont l'identifiant aurait été perdu.
  await cancelSuiviReminders(userId)
  // Fichiers CSV du récap encore dans le cache de l'appli.
  deleteRecapExports()
}
