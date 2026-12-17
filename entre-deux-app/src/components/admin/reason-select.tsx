'use client'

import { REPORT_REASONS } from '@/components/report/report-dialog'
import { Select, type SelectProps } from '@/components/ui'
import { Constants } from '@/lib/database.types'

const OPTIONS = Constants.public.Enums.report_reason.map((value) => ({ value, label: REPORT_REASONS[value].label }))

/** Liste des catégories de signalement (libellés de REPORT_REASONS, module client). */
export function ReasonSelect({ allLabel, ...props }: Omit<SelectProps, 'options'> & { allLabel?: string }) {
  return <Select {...props} options={allLabel ? [{ value: '', label: allLabel }, ...OPTIONS] : OPTIONS} />
}
