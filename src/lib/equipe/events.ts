// Eventos da equipe (tabela team_events, gravada por gatilho em appointments): texto do aviso e quem deve recebê-lo.
// Funções puras; o canal em tempo real mora em src/hooks/useTeamEvents.ts.

export type TeamEventType = 'chegou' | 'chamado' | 'finalizado' | 'agendado' | 'remarcado' | 'cancelado'

export interface TeamEventPayload {
  patient_name?: string
  procedure_name?: string
  professional_name?: string
  scheduled_at?: string
  old_scheduled_at?: string
  actor_name?: string
}

export interface TeamEventRow {
  id: string
  clinic_id: string
  appointment_id: string | null
  professional_id: string | null
  type: TeamEventType
  /** login (auth.users.id) de quem fez a mudança; null = automação (WhatsApp, agendamento online) */
  actor_user_id: string | null
  payload: TeamEventPayload | null
  created_at: string
}

const TZ = 'America/Sao_Paulo'

function dayKey(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

function timeText(iso: string, now: Date): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const time = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d)
  if (dayKey(d) === dayKey(now)) return time
  const day = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }).format(d)
  return `${day} ${time}`
}

const firstName = (s: string) => s.trim().split(/\s+/)[0] ?? ''

/** Texto curto do aviso, sem emoji: "Ana: Maria chegou (Dra. Bia)". */
export function eventText(e: Pick<TeamEventRow, 'type' | 'actor_user_id' | 'payload'>, now: Date = new Date()): string {
  const p = e.payload ?? {}
  const patient = p.patient_name?.trim() || 'Paciente'
  const prof = p.professional_name?.trim()
  const withProf = prof ? ` (${prof})` : ''
  const who = e.actor_user_id ? (p.actor_name ? firstName(p.actor_name) : 'Um colega') : 'Automação'
  let text: string
  switch (e.type) {
    case 'chegou': text = `${patient} chegou${withProf}`; break
    case 'chamado': text = `Chamado: ${patient}${withProf}`; break
    case 'finalizado': text = `Atendimento de ${patient} finalizado${withProf}`; break
    case 'agendado': text = `Nova consulta: ${patient}${p.scheduled_at ? ` às ${timeText(p.scheduled_at, now)}` : ''}${withProf}`; break
    case 'remarcado': text = `Consulta de ${patient} remarcada${p.scheduled_at ? ` para ${timeText(p.scheduled_at, now)}` : ''}${withProf}`; break
    case 'cancelado': text = `Consulta de ${patient} cancelada${withProf}`; break
  }
  return `${who}: ${text}`
}

export interface TeamEventViewer {
  /** auth.users.id do login atual */
  userId: string
  /** admin ou recepção: acompanham a clínica toda */
  wide: boolean
  /** profissional vinculado ao login (null = sem vínculo) */
  professionalId: string | null
}

/**
 * O login deve receber aviso (tela e som) deste evento?
 * Nunca para a própria ação. Admin e recepção recebem tudo; profissional só o que é da própria agenda
 * e não o "finalizado" (esse é aviso para a recepção).
 */
export function shouldNotify(e: Pick<TeamEventRow, 'type' | 'actor_user_id' | 'professional_id'>, me: TeamEventViewer): boolean {
  if (e.actor_user_id && e.actor_user_id === me.userId) return false
  if (me.wide) return true
  if (e.type === 'finalizado') return false
  return !!me.professionalId && e.professional_id === me.professionalId
}
