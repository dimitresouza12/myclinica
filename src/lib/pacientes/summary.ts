// Resumo por paciente para a lista de Pacientes: última e próxima consulta, procedimento principal e "sem retorno".
// Funções puras sobre as consultas que a tela já busca, para testar sem banco.

import { brasilDayOf, hojeBrasil } from '@/lib/brasilDate'

/** Mesmo prazo do alerta "sem retorno" do Dashboard. */
export const NO_RETURN_DAYS = 45

interface Appt { patient_id: string | null; status: string; scheduled_at: string; procedure_name: string | null }

export interface PatientSummary {
  lastAt: string | null
  nextAt: string | null
  /** a "próxima consulta" é a de hoje que já está no fluxo do atendimento (paciente aguardando ou em atendimento) */
  todayStage: 'waiting' | 'in_progress' | null
  /** procedimento mais feito nas consultas concluídas; no empate, o mais recente */
  mainProcedure: string | null
  noReturn: boolean
}

export function summarizePatients(appts: Appt[], now: Date): Map<string, PatientSummary> {
  const out = new Map<string, PatientSummary>()
  const counts = new Map<string, Map<string, { n: number; at: string }>>()
  const nowMs = now.getTime()
  const today = hojeBrasil(now)

  for (const a of appts) {
    if (!a.patient_id || a.status === 'cancelado' || a.status === 'bloqueado') continue
    const cur = out.get(a.patient_id) ?? { lastAt: null, nextAt: null, todayStage: null, mainProcedure: null, noReturn: false }
    out.set(a.patient_id, cur)
    const when = new Date(a.scheduled_at).getTime()

    if (a.status === 'concluido' && when <= nowMs) {
      if (!cur.lastAt || a.scheduled_at > cur.lastAt) cur.lastAt = a.scheduled_at
      if (a.procedure_name) {
        const m = counts.get(a.patient_id) ?? new Map()
        counts.set(a.patient_id, m)
        const c = m.get(a.procedure_name) ?? { n: 0, at: a.scheduled_at }
        c.n++
        if (a.scheduled_at > c.at) c.at = a.scheduled_at
        m.set(a.procedure_name, c)
      }
    } else if ((a.status === 'agendado' || a.status === 'confirmado') && when >= nowMs) {
      if (!cur.nextAt || a.scheduled_at < cur.nextAt) { cur.nextAt = a.scheduled_at; cur.todayStage = null }
    } else if ((a.status === 'arrived' || a.status === 'in_progress') && brasilDayOf(a.scheduled_at) === today) {
      // paciente de hoje já na sala de espera ou em atendimento: continua com consulta marcada (a hora pode até já ter passado)
      if (!cur.nextAt || a.scheduled_at < cur.nextAt) { cur.nextAt = a.scheduled_at; cur.todayStage = a.status === 'arrived' ? 'waiting' : 'in_progress' }
    }
  }

  for (const [id, s] of out) {
    const m = counts.get(id)
    if (m) {
      s.mainProcedure = [...m.entries()].sort((x, y) => y[1].n - x[1].n || y[1].at.localeCompare(x[1].at))[0][0]
    }
    s.noReturn = !!s.lastAt && !s.nextAt && nowMs - new Date(s.lastAt).getTime() >= NO_RETURN_DAYS * 86400000
  }
  return out
}

export type PatientFilter = 'todos' | 'agendados' | 'sem_retorno' | 'com_saldo' | 'incompleto'

/** Dados que a recepção costuma deixar para depois; o filtro "Cadastro incompleto" lista quem ainda não tem todos. */
export interface CadastroFields { phone?: string | null; cpf?: string | null; birth_date?: string | null }

/** Falta telefone, CPF ou (fora da veterinária, onde a data é do pet) data de nascimento. */
export function isCadastroIncompleto(p: CadastroFields, opts: { vet?: boolean } = {}): boolean {
  const blank = (v: string | null | undefined) => !v || v.trim() === ''
  return blank(p.phone) || blank(p.cpf) || (!opts.vet && blank(p.birth_date))
}

export function matchesFilter(id: string, filter: PatientFilter, summary: Map<string, PatientSummary>, credits: Map<string, number>): boolean {
  if (filter === 'agendados') return !!summary.get(id)?.nextAt
  if (filter === 'sem_retorno') return !!summary.get(id)?.noReturn
  if (filter === 'com_saldo') return (credits.get(id) ?? 0) !== 0
  return true
}

export function filterPatients<T extends { id: string } & CadastroFields>(patients: T[], filter: PatientFilter, summary: Map<string, PatientSummary>, credits: Map<string, number>, opts: { vet?: boolean } = {}): T[] {
  if (filter === 'todos') return patients
  if (filter === 'incompleto') return patients.filter(p => isCadastroIncompleto(p, opts))
  return patients.filter(p => matchesFilter(p.id, filter, summary, credits))
}

// ── exportação ──────────────────────────────────────────────────────────────

/** CSV com ";" (o Excel em português abre direto), campos entre aspas quando precisam. */
export function toCsv(rows: string[][]): string {
  const cell = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return rows.map(r => r.map(cell).join(';')).join('\r\n')
}

const dayBr = (iso: string | null) => (iso ? new Intl.DateTimeFormat('pt-BR').format(new Date(iso)) : '')

export function exportRows(
  patients: { id: string; name: string; phone: string | null; email: string | null; created_at: string }[],
  summary: Map<string, PatientSummary>,
  credits: Map<string, number>,
): string[][] {
  return [
    ['Nome', 'Telefone', 'E-mail', 'Cadastro', 'Última consulta', 'Próxima consulta', 'Saldo de pacote'],
    ...patients.map(p => [
      p.name,
      p.phone ?? '',
      p.email ?? '',
      dayBr(p.created_at),
      dayBr(summary.get(p.id)?.lastAt ?? null),
      dayBr(summary.get(p.id)?.nextAt ?? null),
      (credits.get(p.id) ?? 0).toFixed(2).replace('.', ','),
    ]),
  ]
}
