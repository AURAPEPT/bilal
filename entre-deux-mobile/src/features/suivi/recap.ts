/**
 * « Mon récap » : ce que la personne a noté dans Mon suivi, sur une période, en texte lisible
 * (feuille de partage) ou en CSV (tableur). Fonctions pures, testées.
 *
 * Présentation neutre : « Pratique pour faire le point avec ton conseiller ». Ce n'est PAS une
 * preuve officielle : le texte dit seulement qu'il est fait à partir des notes de la personne.
 * Aucune règle de France Travail n'est citée ici.
 *
 * - Une candidature « À envoyer » n'y figure pas (rien n'est encore parti).
 * - Période (ce mois-ci, le mois dernier) : une candidature y figure si quelque chose s'y est
 *   passé (envoi, changement de statut noté, entretien). « Tout » : toutes les candidatures.
 * - Ordre : par date d'envoi, de la plus ancienne à la plus récente.
 * - Les notes personnelles et le lien de l'annonce ne sont jamais exportés.
 */
import { CONTRACT_LABELS } from '@/shared/labels'
import { formatDay, formatMonth, formatNumericDay, formatTime, monthBounds, toLocalDate, type LocalDate } from './dates'
import { STATUS_LABELS } from './statuses'
import { hasReached, relanceDays, type Application } from './store'

export type RecapPeriod = 'this_month' | 'last_month' | 'all'

export const RECAP_PERIODS: readonly { value: RecapPeriod; label: string }[] = [
  { value: 'this_month', label: 'Ce mois-ci' },
  { value: 'last_month', label: 'Le mois dernier' },
  { value: 'all', label: 'Tout' },
]

/** Bornes de la période (jours inclus), ou null pour « Tout ». */
export function periodBounds(period: RecapPeriod, now: Date): { start: LocalDate; end: LocalDate } | null {
  if (period === 'all') return null
  return monthBounds(now, period === 'this_month' ? 0 : -1)
}

/** « décembre 2026 », « novembre 2026 » ou « depuis le début ». */
export function periodLabel(period: RecapPeriod, now: Date): string {
  const bounds = periodBounds(period, now)
  return bounds ? formatMonth(bounds.start) : 'depuis le début'
}

/** Jours où il s'est passé quelque chose pour cette candidature. */
function activityDays(app: Application): LocalDate[] {
  return [app.sentOn, ...app.history.map((event) => event.on), app.interview?.on ?? null].filter((day): day is LocalDate => day !== null)
}

/** Candidatures du récap pour la période, triées par date d'envoi. */
export function recapApplications(applications: readonly Application[], period: RecapPeriod, now: Date): Application[] {
  const bounds = periodBounds(period, now)
  return applications
    .filter((app) => app.status !== 'a_envoyer')
    .filter((app) => !bounds || activityDays(app).some((day) => day >= bounds.start && day <= bounds.end))
    .sort((a, b) => (a.sentOn ?? a.createdAt.slice(0, 10)).localeCompare(b.sentOn ?? b.createdAt.slice(0, 10)))
}

export type RecapSummary = { applications: number; interviews: number; relances: number }

export function recapSummary(applications: readonly Application[]): RecapSummary {
  return {
    applications: applications.length,
    interviews: applications.filter((app) => hasReached(app, ['entretien']) || app.interview !== null).length,
    relances: applications.reduce((total, app) => total + Math.max(relanceDays(app).length, app.status === 'relancee' ? 1 : 0), 0),
  }
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count > 1 ? many : one}`
}

/** « 4 candidatures · 1 entretien · 2 relances ». */
export function summaryLine(summary: RecapSummary): string {
  return [
    plural(summary.applications, 'candidature', 'candidatures'),
    plural(summary.interviews, 'entretien', 'entretiens'),
    plural(summary.relances, 'relance', 'relances'),
  ].join(' · ')
}

/** « lun. 7 déc. 2026 » : toujours avec l'année (un récap se relit plus tard). */
function dayWithYear(day: LocalDate): string {
  return formatDay(day, new Date(0))
}

/** Relances notées : « 1 (lun. 14 déc. 2026) », « oui (date non notée) » ou « aucune ». */
export function relanceText(app: Application): string {
  const days = relanceDays(app)
  if (days.length > 0) return `${days.length} (${days.map(dayWithYear).join(', ')})`
  return app.status === 'relancee' ? 'oui (date non notée)' : 'aucune'
}

/** Entretien : « mar. 15 déc. 2026 à 14 h 30, En visio », ou null. */
export function interviewText(app: Application): string | null {
  if (!app.interview) return null
  const time = app.interview.time ? ` à ${formatTime(app.interview.time)}` : ''
  const place = app.interview.place ? `, ${app.interview.place}` : ''
  return `${dayWithYear(app.interview.on)}${time}${place}`
}

/* ---------- Texte (feuille de partage) ---------- */

export const RECAP_FOOTER = 'Récap préparé avec l’appli Entre-Deux, à partir de mes notes.'

/** Récap lisible, prêt à partager (Share.share). */
export function recapText(applications: readonly Application[], period: RecapPeriod, now: Date): string {
  const items = recapApplications(applications, period, now)
  const lines = [`Mon récap de recherche d’emploi : ${periodLabel(period, now)}`, `Fait le ${formatNumericDay(toLocalDate(now))}`, '']
  if (items.length === 0) {
    lines.push('Aucune candidature notée sur cette période.')
  } else {
    lines.push(summaryLine(recapSummary(items)), '')
    items.forEach((app, index) => {
      lines.push(`${index + 1}. ${app.company} : ${app.title}`)
      lines.push(`   Contrat : ${app.contract ? CONTRACT_LABELS[app.contract] : 'non précisé'}`)
      lines.push(`   Envoyée le : ${app.sentOn ? dayWithYear(app.sentOn) : 'date non notée'}`)
      lines.push(`   Statut : ${STATUS_LABELS[app.status]}`)
      lines.push(`   Relances : ${relanceText(app)}`)
      const interview = interviewText(app)
      if (interview) lines.push(`   Entretien : ${interview}`)
      lines.push('')
    })
  }
  lines.push(RECAP_FOOTER)
  return lines.join('\n')
}

/* ---------- CSV (tableur) ---------- */

/**
 * Choix du format, pour qu'Excel en français l'ouvre bien d'un double-clic :
 * - séparateur « ; » : Excel prend le séparateur de liste des réglages régionaux ; quand le
 *   séparateur décimal est la virgule (cas du français), « Cela oblige Excel à utiliser un
 *   point-virgule comme séparateur de liste » (support.microsoft.com/fr-fr/office/importer-ou-
 *   exporter-des-fichiers-texte-txt-ou-csv-5250ac4c-663c-47ce-937b-339e391393ba, lu le
 *   11 décembre 2026). Une virgule mettrait toute la ligne dans une seule colonne ;
 * - BOM UTF-8 en tête : « You can open a CSV file encoded with UTF-8 normally if it was saved
 *   with BOM (Byte Order Mark) » (support.microsoft.com/en-us/office/opening-csv-utf-8-files-
 *   correctly-in-excel-8a935af5-3416-4edd-ba7e-3dfd2bc4a032, lu le 11 décembre 2026). Sans lui,
 *   les accents (« Embauché·e », « Intérim ») s'affichent mal ;
 * - fins de ligne CRLF et guillemets selon la RFC 4180 : un champ qui contient « ; », « " », un
 *   retour à la ligne ou une tabulation est entouré de guillemets, ses guillemets sont doublés ;
 * - texte saisi qui commence par =, +, -, @ (ou leurs formes pleine chasse), une tabulation ou un
 *   retour chariot : précédé d'une apostrophe, pour qu'un tableur ne l'exécute pas comme une
 *   formule (recommandation OWASP « CSV Injection », community.owasp.org/attacks/CSV_Injection,
 *   lue le 11 décembre 2026) ;
 * - dates au format JJ/MM/AAAA (reconnues comme dates par Excel en français).
 */
export const CSV_SEPARATOR = ';'
export const CSV_BOM = '﻿'
const CSV_EOL = '\r\n'
const FORMULA_START = /^[=+\-@＝＋－＠\t\r]/

/** Cellule CSV : neutralise les formules (texte saisi) et met entre guillemets si besoin. */
export function csvCell(value: string, { userText = false }: { userText?: boolean } = {}): string {
  const safe = userText && FORMULA_START.test(value) ? `'${value}` : value
  return /[";\r\n\t]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export const CSV_HEADERS = [
  'Entreprise',
  'Poste',
  'Contrat',
  'Date d’envoi',
  'Statut',
  'Nombre de relances',
  'Dates des relances',
  'Date de l’entretien',
  'Heure de l’entretien',
  'Lieu de l’entretien',
] as const

/** Fichier CSV complet (BOM, en-tête, une ligne par candidature). */
export function recapCsv(applications: readonly Application[], period: RecapPeriod, now: Date): string {
  const rows = recapApplications(applications, period, now).map((app) => {
    const relances = relanceDays(app)
    return [
      csvCell(app.company, { userText: true }),
      csvCell(app.title, { userText: true }),
      csvCell(app.contract ? CONTRACT_LABELS[app.contract] : ''),
      csvCell(app.sentOn ? formatNumericDay(app.sentOn) : ''),
      csvCell(STATUS_LABELS[app.status]),
      csvCell(String(Math.max(relances.length, app.status === 'relancee' ? 1 : 0))),
      csvCell(relances.map(formatNumericDay).join(', ')),
      csvCell(app.interview ? formatNumericDay(app.interview.on) : ''),
      csvCell(app.interview?.time ?? ''),
      csvCell(app.interview?.place ?? '', { userText: true }),
    ].join(CSV_SEPARATOR)
  })
  return CSV_BOM + [CSV_HEADERS.map((header) => csvCell(header)).join(CSV_SEPARATOR), ...rows].join(CSV_EOL) + CSV_EOL
}

/** « entre-deux-recap-2026-12.csv », « entre-deux-recap-2026-11.csv » ou « entre-deux-recap-tout-2026-12-11.csv ». */
export function recapFileName(period: RecapPeriod, now: Date): string {
  const bounds = periodBounds(period, now)
  return bounds ? `entre-deux-recap-${bounds.start.slice(0, 7)}.csv` : `entre-deux-recap-tout-${toLocalDate(now)}.csv`
}
