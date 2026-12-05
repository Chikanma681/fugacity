import { signal } from '@preact/signals-core'
import { toast } from 'react-hot-toast'

import type { ThermoSelection } from '@src/lib/thermo'

export type FlowsheetThermo = {
  selection: ThermoSelection
  update: (
    change: (selection: ThermoSelection) => ThermoSelection
  ) => Promise<void> | undefined
}

export const activeFlowsheetThermo = signal<FlowsheetThermo | undefined>(
  undefined
)

export async function updateFlowsheetThermo(
  change: (selection: ThermoSelection) => ThermoSelection
) {
  const saving = activeFlowsheetThermo.value?.update(change)
  if (!saving) {
    toast.error('Open a flowsheet before changing its thermodynamics.')
    return
  }
  try {
    await saving
  } catch (error) {
    toast.error(error instanceof Error ? error.message : String(error))
  }
}

export function changeCompounds(
  selection: ThermoSelection,
  { add = [], remove = [] }: { add?: string[]; remove?: string[] }
): ThermoSelection {
  const kept = selection.compoundIds.filter((id) => !remove.includes(id))
  const added = add.filter(
    (id, index) => !kept.includes(id) && add.indexOf(id) === index
  )
  return { ...selection, compoundIds: [...kept, ...added] }
}

export function diffCompounds(previous: string[], next: string[]) {
  return {
    add: next.filter((id) => !previous.includes(id)),
    remove: previous.filter((id) => !next.includes(id)),
  }
}
