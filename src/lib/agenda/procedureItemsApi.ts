// Leitura e gravação dos procedimentos de um agendamento (tabela appointment_procedures).
import { supabase } from '@/lib/supabase'
import { isMissingSchemaError } from './extrasSchema'
import { itemsToRows, rowToItem, type ProcedureItem } from './procedureItems'

/** Itens de um agendamento, na ordem. Vazio quando é um agendamento comum ou a migration ainda não foi aplicada. */
export async function fetchAppointmentProcedures(clinicId: string, appointmentId: string): Promise<ProcedureItem[]> {
  const { data, error } = await supabase
    .from('appointment_procedures')
    .select('id, procedure_id, name, price, duration_minutes, position')
    .eq('clinic_id', clinicId)
    .eq('appointment_id', appointmentId)
    .order('position', { ascending: true })
  if (error || !data) return []
  return data.map((r, i) => rowToItem(r as { id: string; procedure_id: string | null; name: string; price: number; duration_minutes: number | null }, i))
}

/** Quantos itens cada agendamento tem, para o rótulo "N procedimentos" na agenda. */
export async function fetchProcedureCounts(clinicId: string, appointmentIds: string[]): Promise<Record<string, number>> {
  if (appointmentIds.length === 0) return {}
  const { data, error } = await supabase
    .from('appointment_procedures')
    .select('appointment_id')
    .eq('clinic_id', clinicId)
    .in('appointment_id', appointmentIds)
  if (error || !data) return {}
  const counts: Record<string, number> = {}
  for (const r of data as { appointment_id: string }[]) counts[r.appointment_id] = (counts[r.appointment_id] ?? 0) + 1
  return counts
}

/** Troca os itens do agendamento pelos informados. Menos de 2 itens apaga tudo (volta a ser agendamento comum). Devolve a mensagem de erro, se houver. */
export async function saveAppointmentProcedures(clinicId: string, appointmentId: string, items: readonly ProcedureItem[]): Promise<string | null> {
  const { error: delErr } = await supabase.from('appointment_procedures').delete().eq('clinic_id', clinicId).eq('appointment_id', appointmentId)
  if (delErr) return isMissingSchemaError(delErr) ? null : delErr.message
  const rows = itemsToRows(clinicId, appointmentId, items)
  if (rows.length === 0) return null
  const { error } = await supabase.from('appointment_procedures').insert(rows)
  return error ? error.message : null
}
