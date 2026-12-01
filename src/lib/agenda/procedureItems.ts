// Um agendamento com vários procedimentos (migration 20261159_agenda_varios_procedimentos.sql).
// O agendamento continua guardando o resumo (nome "A + B", preço somado, duração somada, procedimento principal),
// então agenda, confirmações, relatórios e agendamento online seguem iguais. Os itens ficam em appointment_procedures.

export interface ProcedureItem {
  /** chave só da tela (não vai para o banco) */
  key: string
  /** cadastro em procedures; null para "Outro (digitar)" */
  procedure_id: string | null
  name: string
  price: number
  /** minutos deste item; null quando não se sabe */
  duration_minutes: number | null
}

export interface ProcedureSummary {
  /** "A + B"; null quando nenhum item tem nome */
  name: string | null
  /** soma dos preços, com 2 casas */
  price: number
  /** soma das durações dos itens que têm duração; null se nenhum tem */
  duration: number | null
  /** procedimento principal (o primeiro item com cadastro) */
  principalId: string | null
  count: number
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

/** Itens com nome (itens em branco são ignorados). */
export function validItems(items: readonly ProcedureItem[]): ProcedureItem[] {
  return items.filter(i => i.name.trim() !== '')
}

export function summarizeItems(items: readonly ProcedureItem[]): ProcedureSummary {
  const valid = validItems(items)
  const withDuration = valid.filter(i => i.duration_minutes != null && i.duration_minutes > 0)
  return {
    name: valid.length === 0 ? null : valid.map(i => i.name.trim()).join(' + '),
    price: round2(valid.reduce((sum, i) => sum + (Number.isFinite(i.price) && i.price > 0 ? i.price : 0), 0)),
    duration: withDuration.length === 0 ? null : withDuration.reduce((sum, i) => sum + (i.duration_minutes as number), 0),
    principalId: valid.find(i => i.procedure_id)?.procedure_id ?? null,
    count: valid.length,
  }
}

export interface ProcedureRow {
  clinic_id: string
  appointment_id: string
  procedure_id: string | null
  name: string
  price: number
  duration_minutes: number | null
  position: number
}

/** Linhas de appointment_procedures para um agendamento. Com menos de 2 itens não grava nada (agendamento comum). */
export function itemsToRows(clinicId: string, appointmentId: string, items: readonly ProcedureItem[]): ProcedureRow[] {
  const valid = validItems(items)
  if (valid.length < 2) return []
  return valid.map((i, position) => ({
    clinic_id: clinicId,
    appointment_id: appointmentId,
    procedure_id: i.procedure_id,
    name: i.name.trim(),
    price: round2(i.price > 0 ? i.price : 0),
    duration_minutes: i.duration_minutes != null && i.duration_minutes > 0 ? Math.round(i.duration_minutes) : null,
    position,
  }))
}

/** Linha do banco -> item da tela. */
export function rowToItem(row: { id?: string; procedure_id: string | null; name: string; price: number | string | null; duration_minutes: number | null }, index: number): ProcedureItem {
  return {
    key: row.id ?? `row-${index}`,
    procedure_id: row.procedure_id,
    name: row.name,
    price: Number(row.price ?? 0),
    duration_minutes: row.duration_minutes,
  }
}

/** Texto curto para a agenda: "2 procedimentos". */
export function itemsCountLabel(count: number): string | null {
  return count >= 2 ? `${count} procedimentos` : null
}

export interface RevenuePart {
  procedure_id: string | null
  name: string
  price: number
  /** posição do procedimento no agendamento; null quando o agendamento é comum (um lançamento só) */
  position: number | null
}

/**
 * Como a receita é repartida ao concluir: um lançamento por procedimento (cada exame tem a sua comissão).
 * Sem itens (agendamento comum) devolve uma parte só, com o resumo do agendamento, como sempre foi.
 * Itens sem preço são pulados; o total lançado nunca passa do preço do agendamento (editado à mão).
 */
export function revenueParts(
  appt: { procedure_id: string | null; procedure_name: string | null; procedure_price: number | null },
  items: readonly ProcedureItem[],
): RevenuePart[] {
  const valid = validItems(items)
  const total = appt.procedure_price ?? 0
  if (valid.length < 2) {
    return total > 0 ? [{ procedure_id: appt.procedure_id, name: appt.procedure_name ?? '', price: round2(total), position: null }] : []
  }
  const priced = valid.map((i, position) => ({ ...i, position })).filter(i => i.price > 0)
  const sum = round2(priced.reduce((s, i) => s + i.price, 0))
  // preço do agendamento diferente da soma (alguém ajustou o total): reparte proporcionalmente, o último fecha a conta
  const target = round2(total)
  if (priced.length === 0) return target > 0 ? [{ procedure_id: appt.procedure_id, name: appt.procedure_name ?? '', price: target, position: null }] : []
  if (target === sum) return priced.map(i => ({ procedure_id: i.procedure_id, name: i.name.trim(), price: round2(i.price), position: i.position }))
  let acc = 0
  return priced.map((i, idx) => {
    const price = idx === priced.length - 1 ? round2(target - acc) : round2((i.price / sum) * target)
    acc = round2(acc + price)
    return { procedure_id: i.procedure_id, name: i.name.trim(), price, position: i.position }
  }).filter(p => p.price > 0)
}
