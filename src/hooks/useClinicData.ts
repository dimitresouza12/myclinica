import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/store/auth'
import { supabase } from '@/lib/supabase'
import { probeAgendaExtras } from '@/lib/agenda/extrasSchema'
import { pickLatest, type ConfirmationInfo } from '@/lib/whatsapp/labels'
import { isPaused, PAUSE_WINDOW_MS, type FailureRow } from '@/lib/whatsapp/safety'
import {
  addDays, appointmentsByDay, attendance, lastDays, monthToDate, patientsSeries, revenueByDay,
  weekConfirmation, weekDays, WEEKDAY_SHORT, type Attendance,
} from '@/lib/dashboard/metrics'
import { recordPaymentParts } from '@/lib/pagamento'
import type { Professional, Procedure, Appointment, Patient, StockItem, StockMovement, FinancialRecord, PatientCredit } from '@/types'

// Busca TODOS (ativos + inativos) para que dados históricos sejam resolvidos.
// Filtrar ativos deve ser feito no ponto de uso (dropdown, listas de equipe).
export function useProfessionals(clinicId: string | undefined) {
  return useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: async () => {
      if (!clinicId) return []
      const { data } = await supabase
        .from('professionals')
        .select('*')
        .eq('clinic_id', clinicId)
        .order('name')
      return (data ?? []) as Professional[]
    },
    enabled: !!clinicId,
    staleTime: 10 * 60 * 1000,
  })
}

/** Pessoa da clínica que pode receber pagamento (retorno de list_clinic_receivers). */
export interface ClinicReceiver {
  id: string
  display_name: string
  role: string
  is_active: boolean
}

/**
 * Pessoas da clínica para o campo "Recebido por" e para o relatório "Recebido por pessoa".
 * Usa o RPC `list_clinic_receivers_all()` (security definer, inclui desativados e devolve is_active)
 * porque a recepção não lê clinic_users pela RLS. Quem foi desativado depois de receber continua com
 * nome nos relatórios; os formulários filtram por is_active.
 * Se o RPC falhar o erro é lançado (React Query tenta de novo, sem cachear a falha por 10 min):
 * o campo do lançamento cai para "Não informado" e o relatório mostra um aviso.
 * `names` mapeia clinic_users.id -> nome; o próprio login entra como reserva.
 */
export function useClinicReceivers(clinicId: string | undefined) {
  const user = useAuthStore(s => s.user)
  const query = useQuery({
    queryKey: ['clinic-receivers', clinicId],
    queryFn: async () => {
      if (!clinicId) return [] as ClinicReceiver[]
      const { data, error } = await supabase.rpc('list_clinic_receivers_all')
      if (error) throw error
      return ((data ?? []) as { id: string; display_name: string; role: string; is_active?: boolean | null }[])
        .map(r => ({ ...r, is_active: r.is_active ?? true }))
    },
    enabled: !!clinicId,
    staleTime: 5 * 60 * 1000,
    retry: 2,
  })
  const receivers = query.data
  const names = useMemo(() => {
    const map: Record<string, string> = {}
    for (const r of receivers ?? []) map[r.id] = r.display_name
    if (user?.clinicUserId && !map[user.clinicUserId]) map[user.clinicUserId] = user.displayName
    return map
  }, [receivers, user])
  return { ...query, names }
}

export function useProcedures(clinicId: string | undefined) {
  return useQuery({
    queryKey: ['procedures', clinicId],
    queryFn: async () => {
      if (!clinicId) return []
      const { data } = await supabase
        .from('procedures')
        .select('id, name, price, is_free, category, is_active')
        .eq('clinic_id', clinicId)
        .order('name')
      return (data ?? []) as Procedure[]
    },
    enabled: !!clinicId,
    staleTime: 10 * 60 * 1000,
  })
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

interface MonthlyData { month: string; receita: number; despesa: number }
interface DashboardStats {
  totalPatients: number
  appointmentsToday: number
  monthRevenue: number
  monthExpense: number
  pendingAppointments: number
  newPatientsMonth: number
  treatmentsCompleted: number
  treatmentsOpen: number
  avgTicket: number
}
export interface RevenueByCategory { category: string; value: number }
export type DashboardAlertReason = 'faltou' | 'sem_retorno' | 'aniversario' | 'estoque_baixo' | 'pediu_remarcacao' | 'respondeu' | 'whatsapp_pausado' | 'escala_pendente' | 'agendamento_online'
  // avisos da automação para a recepção (tabela automacao_notificacoes)
  | 'confirmou' | 'pediu_remarcar' | 'nao_entendi' | 'sem_resposta'
export interface DashboardAlert {
  patientId: string
  name: string
  phone: string | null
  date: string
  reason: DashboardAlertReason
  /** só nos avisos da automação: texto de apoio, destino e id do aviso (para marcar como lido) */
  detail?: string
  href?: string
  notificacaoId?: string
}
export interface TodayCash {
  recebido: number
  aReceber: number
  aReceberRecords: { id: string; total_amount: number }[]
  previsto: number
  /** Recebido hoje separado por forma de pagamento (só as que tiveram valor), da maior para a menor. */
  porForma: { method: string; total: number }[]
}

export interface TrendSeries { labels: string[]; current: number[]; previous: (number | null)[]; todayIndex: number }
export interface DashboardInsights {
  attendance: Attendance
  confirmation: { confirmed: number; total: number; rate: number | null }
  monthToDate: { current: number; previous: number; pct: number | null }
  sparks: { patients: number[]; appointments: number[] }
  trend: { week: TrendSeries; month: TrendSeries }
}

const OPEN_STATUSES = ['agendado', 'confirmado', 'em_atendimento', 'arrived', 'in_progress']
const NO_SHOW_WINDOW_MS = 30 * 24 * 60 * 60 * 1000   // faltas dos últimos 30 dias
const NO_RETURN_WINDOW_MS = 45 * 24 * 60 * 60 * 1000 // sem retorno após 45 dias do último atendimento concluído

export function useDashboardData(clinicId: string | undefined) {
  return useQuery({
    queryKey: ['dashboard', clinicId],
    queryFn: async () => {
      if (!clinicId) return null
      const today = new Date()
      const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0).toISOString()
      const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59).toISOString()
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1).toISOString()
      const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59).toISOString()
      const sixMonthsAgo = new Date(today.getFullYear(), today.getMonth() - 5, 1).toISOString()
      const twoHundredDaysAgo = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString()
      const last7 = lastDays(today, 7)
      const week = weekDays(today)
      // package_id só existe com a migration de pacotes: sem ela o select inteiro falharia
      const { packages: hasPackages } = await probeAgendaExtras()

      const [
        patientsRes, todayApptRowsRes, pendingRes, allFinRes, newPatientsRes, todayFinRes,
        monthApptsRes, proceduresRes, alertApptsRes, birthdayPatientsRes, confRepliesRes, confFailuresRes,
        recentApptsRes, recentPatientsRes,
      ] = await Promise.all([
        supabase.from('patients').select('id', { count: 'exact', head: true }).eq('clinic_id', clinicId).eq('is_active', true),
        supabase.from('appointments').select('id, patient_id, professional_id, procedure_name, procedure_id, procedure_price, status, scheduled_at, duration_minutes' + (hasPackages ? ', package_id' : '') + ', patients(id, name, phone)').eq('clinic_id', clinicId).neq('status', 'bloqueado').gte('scheduled_at', startOfDay).lte('scheduled_at', endOfDay).order('scheduled_at', { ascending: true }),
        supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('clinic_id', clinicId).eq('status', 'agendado'),
        supabase.from('financial_records').select('total_amount, type, created_at, patient_id, procedure_id').eq('clinic_id', clinicId).gte('created_at', sixMonthsAgo),
        supabase.from('patients').select('id', { count: 'exact', head: true }).eq('clinic_id', clinicId).eq('is_active', true).gte('created_at', startOfMonth),
        supabase.from('financial_records').select('id, total_amount, payment_method, payment_parts, appointment_id, patient_id').eq('clinic_id', clinicId).eq('type', 'receita').gte('created_at', startOfDay).lte('created_at', endOfDay),
        supabase.from('appointments').select('status').eq('clinic_id', clinicId).neq('status', 'bloqueado').gte('scheduled_at', startOfMonth).lte('scheduled_at', endOfMonth),
        supabase.from('procedures').select('id, category').eq('clinic_id', clinicId),
        supabase.from('appointments').select('id, patient_id, status, scheduled_at, patients(name, phone)').eq('clinic_id', clinicId).neq('status', 'bloqueado').gte('scheduled_at', twoHundredDaysAgo).order('scheduled_at', { ascending: false }),
        supabase.from('patients').select('id, name, phone, birth_date').eq('clinic_id', clinicId).eq('is_active', true).not('birth_date', 'is', null),
        // pacientes que responderam ao WhatsApp de confirmação e precisam de atenção da recepção
        supabase.from('appointment_confirmations').select('status, appointment_at, appointments(patient_id, status, patients(name, phone))').eq('clinic_id', clinicId).in('status', ['pediu_remarcacao', 'respondeu']).gt('appointment_at', new Date().toISOString()),
        // falhas recentes de envio: a rotina pausa as confirmações da clínica (ver whatsapp/safety.ts)
        supabase.from('appointment_confirmations').select('error, updated_at').eq('clinic_id', clinicId).eq('status', 'falhou').gte('updated_at', new Date(Date.now() - PAUSE_WINDOW_MS).toISOString()),
        // últimos 7 dias até o fim desta semana: comparecimento, confirmação da semana e mini gráficos
        supabase.from('appointments').select('status, scheduled_at').eq('clinic_id', clinicId).neq('status', 'bloqueado').gte('scheduled_at', last7[0].toISOString()).lt('scheduled_at', addDays(week[6], 1).toISOString()),
        supabase.from('patients').select('created_at').eq('clinic_id', clinicId).eq('is_active', true).gte('created_at', last7[0].toISOString()),
      ])

      const todayApptRows = (todayApptRowsRes.data ?? []) as unknown as Appointment[]
      const previsto = todayApptRows
        .filter(a => a.status === 'agendado' || a.status === 'confirmado')
        .reduce((s, a) => s + (a.procedure_price ?? 0), 0)

      const todayFin = (todayFinRes.data ?? []) as Pick<FinancialRecord, 'id' | 'total_amount' | 'payment_method' | 'payment_parts' | 'appointment_id' | 'patient_id'>[]
      const recebido = todayFin.filter(r => r.payment_method != null).reduce((s, r) => s + (r.total_amount ?? 0), 0)
      const porFormaMap = new Map<string, number>()
      for (const r of todayFin) {
        // pagamento dividido entra em cada forma com a sua parte
        for (const part of recordPaymentParts(r)) porFormaMap.set(part.method, (porFormaMap.get(part.method) ?? 0) + part.amount)
      }
      const porForma = [...porFormaMap.entries()].map(([method, total]) => ({ method, total })).filter(x => x.total > 0).sort((a, b) => b.total - a.total)
      const aReceberRecords = todayFin.filter(r => r.payment_method == null)
      const aReceber = aReceberRecords.reduce((s, r) => s + (r.total_amount ?? 0), 0)

      const allFin = (allFinRes.data ?? []) as Pick<FinancialRecord, 'total_amount' | 'type' | 'created_at' | 'patient_id' | 'procedure_id'>[]

      const monthMap: Record<string, MonthlyData> = {}
      for (let i = 5; i >= 0; i--) {
        const d = new Date(today.getFullYear(), today.getMonth() - i, 1)
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        const label = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
        monthMap[key] = { month: label, receita: 0, despesa: 0 }
      }
      allFin.forEach((r) => {
        const key = r.created_at!.slice(0, 7)
        if (!monthMap[key]) return
        if (r.type === 'receita') monthMap[key].receita += r.total_amount ?? 0
        else monthMap[key].despesa += r.total_amount ?? 0
      })

      const currentMonthFin = allFin.filter(r => r.created_at!.slice(0, 7) === startOfMonth.slice(0, 7))
      const monthRevenueRecords = currentMonthFin.filter(r => r.type === 'receita')
      const monthRevenue = monthRevenueRecords.reduce((s, r) => s + (r.total_amount ?? 0), 0)
      const monthExpense = currentMonthFin.filter(r => r.type === 'despesa').reduce((s, r) => s + (r.total_amount ?? 0), 0)

      // Tratamentos concluídos vs. em aberto (agendamentos do mês corrente)
      const monthAppts = (monthApptsRes.data ?? []) as { status: string }[]
      const treatmentsCompleted = monthAppts.filter(a => a.status === 'concluido').length
      const treatmentsOpen = monthAppts.filter(a => OPEN_STATUSES.includes(a.status)).length

      // Ticket médio do mês = receita do mês / atendimentos concluídos no mês.
      // Mesma fórmula usada em Relatórios (receita ÷ consultas concluídas) —
      // antes o Dashboard dividia por pacientes distintos que pagaram, o que
      // dava um número diferente do de Relatórios para o mesmo período e
      // confundia quem comparava as duas telas.
      const avgTicket = treatmentsCompleted > 0 ? monthRevenue / treatmentsCompleted : 0

      // Receita por categoria de procedimento (mês corrente)
      const categoryById: Record<string, string> = {}
      for (const p of (proceduresRes.data ?? []) as { id: string; category: string | null }[]) {
        categoryById[p.id] = p.category?.trim() || 'Outros'
      }
      const revenueByCategoryMap: Record<string, number> = {}
      for (const r of monthRevenueRecords) {
        const cat = r.procedure_id ? (categoryById[r.procedure_id] ?? 'Outros') : 'Outros'
        revenueByCategoryMap[cat] = (revenueByCategoryMap[cat] ?? 0) + (r.total_amount ?? 0)
      }
      const revenueByCategory: RevenueByCategory[] = Object.entries(revenueByCategoryMap)
        .map(([category, value]) => ({ category, value }))
        .sort((a, b) => b.value - a.value)

      // Widget de atenção: faltas sem reagendamento + sem retorno após atendimento concluído
      type AlertAppt = { id: string; patient_id: string; status: string; scheduled_at: string; patients: { name: string; phone: string | null } | null }
      const alertAppts = (alertApptsRes.data ?? []) as unknown as AlertAppt[]
      const nowMs = Date.now()
      const hasFutureAppt = new Set(
        alertAppts.filter(a => a.status !== 'cancelado' && new Date(a.scheduled_at).getTime() > nowMs).map(a => a.patient_id)
      )

      const noShowAlerts: DashboardAlert[] = alertAppts
        .filter(a => a.status === 'faltou'
          && (nowMs - new Date(a.scheduled_at).getTime()) <= NO_SHOW_WINDOW_MS
          && !hasFutureAppt.has(a.patient_id))
        .map(a => ({ patientId: a.patient_id, name: a.patients?.name ?? '—', phone: a.patients?.phone ?? null, date: a.scheduled_at, reason: 'faltou' as const }))

      const latestByPatient = new Map<string, AlertAppt>()
      for (const a of alertAppts) {
        const cur = latestByPatient.get(a.patient_id)
        if (!cur || new Date(a.scheduled_at) > new Date(cur.scheduled_at)) latestByPatient.set(a.patient_id, a)
      }
      const noReturnAlerts: DashboardAlert[] = []
      for (const last of latestByPatient.values()) {
        if (last.status === 'concluido'
          && (nowMs - new Date(last.scheduled_at).getTime()) >= NO_RETURN_WINDOW_MS
          && !hasFutureAppt.has(last.patient_id)) {
          noReturnAlerts.push({ patientId: last.patient_id, name: last.patients?.name ?? '—', phone: last.patients?.phone ?? null, date: last.scheduled_at, reason: 'sem_retorno' })
        }
      }

      // Aniversariantes de hoje (compara mês/dia direto da string 'YYYY-MM-DD' — evita desvio de fuso)
      const birthdayAlerts: DashboardAlert[] = ((birthdayPatientsRes.data ?? []) as { id: string; name: string; phone: string | null; birth_date: string }[])
        .filter(p => {
          const parts = p.birth_date.split('-')
          return Number(parts[1]) === today.getMonth() + 1 && Number(parts[2]) === today.getDate()
        })
        .map(p => ({ patientId: p.id, name: p.name, phone: p.phone, date: p.birth_date, reason: 'aniversario' as const }))

      // Respostas do WhatsApp são o mais urgente (a consulta é logo ali): entram primeiro.
      type ReplyRow = { status: 'pediu_remarcacao' | 'respondeu'; appointment_at: string; appointments: { patient_id: string | null; status: string; patients: { name: string; phone: string | null } | null } | null }
      const replyAlerts: DashboardAlert[] = ((confRepliesRes.data ?? []) as unknown as ReplyRow[])
        .filter(r => r.appointments?.patient_id && (r.appointments.status === 'agendado' || r.appointments.status === 'confirmado'))
        .sort((a, b) => a.appointment_at.localeCompare(b.appointment_at))
        .map(r => ({
          patientId: r.appointments!.patient_id as string,
          name: r.appointments!.patients?.name ?? '—',
          phone: r.appointments!.patients?.phone ?? null,
          date: r.appointment_at,
          reason: r.status,
        }))

      // Confirmações automáticas paradas porque os envios estão falhando: a recepção precisa saber.
      const failures = (confFailuresRes.data ?? []) as FailureRow[]
      const pauseAlerts: DashboardAlert[] = isPaused(failures, new Date())
        ? [{
          // o id muda a cada episódio: "Ignorar" esconde este, não as próximas pausas
          patientId: `whatsapp-${failures.reduce((m, f) => (f.updated_at > m ? f.updated_at : m), '')}`,
          name: 'Confirmações automáticas pausadas: os últimos envios falharam',
          phone: null,
          date: new Date().toISOString(),
          reason: 'whatsapp_pausado',
        }]
        : []

      const alerts: DashboardAlert[] = [...pauseAlerts, ...replyAlerts, ...noShowAlerts, ...birthdayAlerts, ...noReturnAlerts]

      // Números do cartão grande e dos mini gráficos (ver lib/dashboard/metrics.ts)
      const recentAppts = (recentApptsRes.data ?? []) as { status: string; scheduled_at: string }[]
      const recentCreated = ((recentPatientsRes.data ?? []) as { created_at: string }[]).map(p => p.created_at)
      const prevWeek = week.map(d => addDays(d, -7))
      const monthDays = Array.from({ length: today.getDate() }, (_, i) => new Date(today.getFullYear(), today.getMonth(), i + 1))
      const prevMonthLast = new Date(today.getFullYear(), today.getMonth(), 0).getDate()
      // dia 31 de outubro não tem par em setembro: fica sem ponto de comparação
      const prevMonthDays = monthDays.map(d => new Date(today.getFullYear(), today.getMonth() - 1, Math.min(d.getDate(), prevMonthLast)))
      const prevMonthRevenue = revenueByDay(allFin, prevMonthDays).map((v, i) => (monthDays[i].getDate() <= prevMonthLast ? v : null))
      const insightsData: DashboardInsights = {
        attendance: attendance(recentAppts, last7, new Date()),
        confirmation: weekConfirmation(recentAppts, week),
        monthToDate: monthToDate(allFin, today),
        sparks: {
          patients: patientsSeries(patientsRes.count ?? 0, recentCreated, last7),
          appointments: appointmentsByDay(recentAppts, last7),
        },
        trend: {
          week: { labels: week.map(d => WEEKDAY_SHORT[d.getDay()]), current: revenueByDay(allFin, week), previous: revenueByDay(allFin, prevWeek), todayIndex: today.getDay() },
          month: { labels: monthDays.map(d => String(d.getDate())), current: revenueByDay(allFin, monthDays), previous: prevMonthRevenue, todayIndex: monthDays.length - 1 },
        },
      }

      return {
        stats: {
          totalPatients: patientsRes.count ?? 0,
          appointmentsToday: todayApptRows.length,
          pendingAppointments: pendingRes.count ?? 0,
          newPatientsMonth: newPatientsRes.count ?? 0,
          monthRevenue,
          monthExpense,
          treatmentsCompleted,
          treatmentsOpen,
          avgTicket,
        } as DashboardStats,
        todayAppts: todayApptRows,
        todayCash: { recebido, aReceber, aReceberRecords: aReceberRecords.map(r => ({ id: r.id, total_amount: r.total_amount ?? 0 })), previsto, porForma } as TodayCash,
        monthlyData: Object.values(monthMap),
        revenueByCategory,
        alerts,
        insights: insightsData,
      }
    },
    enabled: !!clinicId,
    // a conexão pode mudar a qualquer momento (QR lido, celular desconectado): confere ao voltar para a aba e de tempos em tempos
    staleTime: 15 * 1000,
    refetchOnWindowFocus: true,
    refetchInterval: 60 * 1000,
  })
}

// Contagens leves usadas só pelo checklist de primeiros passos do dashboard —
// pacientes/procedimentos já são buscados em outros hooks nessa mesma tela,
// aqui só o que falta (profissionais e total de agendamentos já feitos).
export function useOnboardingCounts(clinicId: string | undefined) {
  return useQuery({
    queryKey: ['onboarding-counts', clinicId],
    queryFn: async () => {
      if (!clinicId) return { professionalsCount: 0, appointmentsCount: 0, activeUsersCount: 0 }
      const [profRes, apptRes, usersRes] = await Promise.all([
        supabase.from('professionals').select('id', { count: 'exact', head: true }).eq('clinic_id', clinicId),
        supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('clinic_id', clinicId),
        supabase.from('clinic_users').select('id', { count: 'exact', head: true }).eq('clinic_id', clinicId).eq('is_active', true).eq('is_superadmin', false),
      ])
      return {
        professionalsCount: profRes.count ?? 0,
        appointmentsCount: apptRes.count ?? 0,
        activeUsersCount: usersRes.count ?? 0,
      }
    },
    enabled: !!clinicId,
    staleTime: 5 * 60 * 1000,
  })
}

// O banco devolve no máximo 1000 linhas por consulta: sem paginar, uma clínica grande perderia pacientes,
// consultas ou lançamentos da lista sem nenhum aviso. `make` monta a consulta (com ordem estável) a cada página.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchAllRows<T>(make: () => { range: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }> }): Promise<{ data: T[]; error: unknown }> {
  const PAGE = 1000
  const out: T[] = []
  for (let from = 0; from < PAGE * 50; from += PAGE) {
    const { data, error } = await make().range(from, from + PAGE - 1)
    if (error) return { data: out, error }
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGE) break
  }
  return { data: out, error: null }
}

// ── Pacientes + Atendimentos ───────────────────────────────────────────────────

export function usePacientesData(clinicId: string | undefined) {
  return useQuery({
    queryKey: ['pacientes', clinicId],
    queryFn: async () => {
      if (!clinicId) return { appointments: [], patients: [] }
      const [apptRes, patRes] = await Promise.all([
        fetchAllRows<Appointment>(() => supabase.from('appointments').select('*, patients(id, name, phone)').eq('clinic_id', clinicId).order('scheduled_at', { ascending: false }).order('id')),
        fetchAllRows<Patient>(() => supabase.from('patients').select('*').eq('clinic_id', clinicId).eq('is_active', true).order('name').order('id')),
      ])
      return {
        appointments: apptRes.data,
        patients: patRes.data,
      }
    },
    enabled: !!clinicId,
    // a recepção agenda em outro computador: ao voltar para a aba, a lista confere de novo (sem isso demorava minutos para o paciente novo aparecer)
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
    // e a cada minuto com a tela aberta (o react-query pausa com a aba em segundo plano), para o paciente novo aparecer sem recarregar
    refetchInterval: 60 * 1000,
  })
}

// ── Agenda ────────────────────────────────────────────────────────────────────

// scopeProfessionalId: quando não-nulo, filtra a agenda pra só os agendamentos
// deste profissional (modelo de acesso por profissional — RLS já garante isso
// no banco, aqui é só pra query vir menor e mais rápida).
export function useAgendaData(clinicId: string | undefined, scopeProfessionalId: string | null = null) {
  return useQuery({
    queryKey: ['agenda', clinicId, scopeProfessionalId],
    queryFn: async () => {
      if (!clinicId) return { appointments: [], patients: [], confirmations: {} as Record<string, ConfirmationInfo> }
      const threeMonthsAgo = new Date()
      threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)
      // O banco devolve no máximo 1000 linhas por consulta: lê em páginas, senão as consultas mais futuras somem da agenda.
      // O profissional restrito vê as próprias consultas e os bloqueios da clínica toda (sem profissional).
      const fetchAppointments = async (): Promise<Appointment[]> => {
        const PAGE = 1000
        const out: Appointment[] = []
        for (let from = 0; from < PAGE * 20; from += PAGE) {
          let q = supabase.from('appointments').select('*, patients(id, name, phone, pet_name, birth_date), professionals(id, name)').eq('clinic_id', clinicId).gte('scheduled_at', threeMonthsAgo.toISOString()).order('scheduled_at', { ascending: true }).order('id', { ascending: true })
          if (scopeProfessionalId) q = q.or(`professional_id.eq.${scopeProfessionalId},and(professional_id.is.null,status.eq.bloqueado)`)
          const { data, error } = await q.range(from, from + PAGE - 1)
          if (error) break
          out.push(...((data ?? []) as Appointment[]))
          if (!data || data.length < PAGE) break
        }
        return out
      }
      // confirmações de WhatsApp só importam para consultas de ontem em diante
      const sinceConf = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      const [appointments, patRes, confRes] = await Promise.all([
        fetchAppointments(),
        fetchAllRows<Patient>(() => supabase.from('patients').select('id, name, phone, pet_name, birth_date').eq('clinic_id', clinicId).eq('is_active', true).order('name').order('id')),
        supabase.from('appointment_confirmations')
          .select('appointment_id, kind, status, sent_at, answered_at, error, created_at')
          .eq('clinic_id', clinicId).gte('appointment_at', sinceConf),
      ])
      // uma entrada por consulta: a mais recente. Se a consulta falhar ao ler (tabela/RLS), a agenda segue sem os selos.
      const grouped: Record<string, (ConfirmationInfo & { created_at: string })[]> = {}
      for (const r of (confRes.data ?? []) as (ConfirmationInfo & { created_at: string; appointment_id: string })[]) {
        (grouped[r.appointment_id] ??= []).push(r)
      }
      const confirmations: Record<string, ConfirmationInfo> = {}
      for (const [id, rows] of Object.entries(grouped)) {
        const latest = pickLatest(rows)
        if (latest) confirmations[id] = latest
      }
      return {
        appointments,
        patients: (patRes.data ?? []) as Patient[],
        confirmations,
      }
    },
    enabled: !!clinicId,
    staleTime: 3 * 60 * 1000,
  })
}

// ── Financeiro ────────────────────────────────────────────────────────────────

// scopeProfessionalId: quando não-nulo, filtra o financeiro pra só os
// lançamentos deste profissional (modelo de acesso por profissional).
export function useFinanceiroData(clinicId: string | undefined, scopeProfessionalId: string | null = null) {
  return useQuery({
    queryKey: ['financeiro', clinicId, scopeProfessionalId],
    queryFn: async () => {
      if (!clinicId) return { records: [], patients: [] }
      const recQuery = () => {
        const q = supabase.from('financial_records').select('*, patients(id, name), appointments(id, scheduled_at, procedure_name)').eq('clinic_id', clinicId).order('created_at', { ascending: false }).order('id')
        return scopeProfessionalId ? q.eq('professional_id', scopeProfessionalId) : q
      }
      const [recRes, patRes] = await Promise.all([
        fetchAllRows<FinancialRecord>(recQuery),
        // convenio: usado pra pré-preencher o campo "Qual convênio?" ao
        // selecionar o paciente/trocar forma de pagamento pra convênio.
        fetchAllRows<Patient>(() => supabase.from('patients').select('id, name, convenio').eq('clinic_id', clinicId).eq('is_active', true).order('name').order('id')),
      ])
      return {
        records: recRes.data,
        patients: patRes.data,
      }
    },
    enabled: !!clinicId,
    staleTime: 3 * 60 * 1000,
  })
}

// Saldo de pacote (crédito pré-pago) por paciente — busca o ledger cru, soma
// por patient_id é feita no componente (mesmo padrão de `stats` no Financeiro).
export function usePatientCreditsData(clinicId: string | undefined) {
  return useQuery({
    queryKey: ['patient-credits', clinicId],
    queryFn: async () => {
      if (!clinicId) return { credits: [] }
      const { data } = await supabase.from('patient_credits').select('*').eq('clinic_id', clinicId)
      return { credits: (data ?? []) as PatientCredit[] }
    },
    enabled: !!clinicId,
    staleTime: 3 * 60 * 1000,
  })
}

// ── Estoque ───────────────────────────────────────────────────────────────────

export function useEstoqueData(clinicId: string | undefined) {
  return useQuery({
    queryKey: ['estoque', clinicId],
    queryFn: async () => {
      if (!clinicId) return { items: [], movements: [] }
      const [itemsRes, movRes] = await Promise.all([
        supabase.from('stock_items').select('*').eq('clinic_id', clinicId).eq('is_active', true).order('name'),
        supabase.from('stock_movements').select('*, stock_items(id, name, unit)').eq('clinic_id', clinicId).order('created_at', { ascending: false }).limit(200),
      ])
      return {
        items: (itemsRes.data ?? []) as StockItem[],
        movements: (movRes.data ?? []) as StockMovement[],
      }
    },
    enabled: !!clinicId,
    staleTime: 5 * 60 * 1000,
  })
}

// ── Relatórios ────────────────────────────────────────────────────────────────

/** Janela de busca dos relatórios: o atalho antigo ('3m', '6m', '12m' = meses cheios até hoje) ou um intervalo [from, to) em ISO. */
function reportWindow(period: string | { from: string; to: string }): { from: string; to: string | null } {
  if (typeof period !== 'string') return period
  const now = new Date()
  const months = period === '3m' ? 3 : period === '6m' ? 6 : 12
  return { from: new Date(now.getFullYear(), now.getMonth() - (months - 1), 1).toISOString(), to: null }
}

export function useRelatoriosRawData(clinicId: string | undefined, period: string | { from: string; to: string }) {
  return useQuery({
    queryKey: ['relatorios-raw', clinicId, period],
    queryFn: async () => {
      if (!clinicId) return { fins: [], appts: [], pats: [] }
      const { from, to } = reportWindow(period)
      const finQ = supabase.from('financial_records').select('total_amount,type,created_at,procedure_id,professional_id,received_by').eq('clinic_id', clinicId).gte('created_at', from)
      const apptQ = supabase.from('appointments').select('status,procedure_name,professional_id,patient_id,scheduled_at,patients(name)').eq('clinic_id', clinicId).gte('scheduled_at', from)
      const [finRes, apptRes, patRes] = await Promise.all([
        to ? finQ.lt('created_at', to) : finQ,
        to ? apptQ.lt('scheduled_at', to) : apptQ,
        supabase.from('patients').select('id,created_at,lgpd_consent').eq('clinic_id', clinicId).eq('is_active', true),
      ])
      return {
        fins: finRes.data ?? [],
        appts: apptRes.data ?? [],
        pats: patRes.data ?? [],
      }
    },
    enabled: !!clinicId,
    staleTime: 5 * 60 * 1000,
  })
}

export interface CommissionEntryRow {
  id: string
  recipient_id: string
  recipient_name: string
  percent: number
  amount: number
  created_at: string
  financial_records: {
    procedure_id: string | null
    patient_id: string | null
    procedures: { name: string } | null
    patients: { name: string } | null
  } | null
}

export function useCommissionsData(clinicId: string | undefined, period: string | { from: string; to: string }) {
  return useQuery({
    queryKey: ['comissoes-relatorio', clinicId, period],
    queryFn: async () => {
      if (!clinicId) return { entries: [] as CommissionEntryRow[] }
      const { from, to } = reportWindow(period)
      const q = supabase
        .from('commission_entries')
        .select('id, recipient_id, recipient_name, percent, amount, created_at, financial_records(procedure_id, patient_id, procedures(name), patients(name))')
        .eq('clinic_id', clinicId)
        .gte('created_at', from)
      const { data } = await (to ? q.lt('created_at', to) : q).order('created_at', { ascending: false })
      return { entries: (data ?? []) as unknown as CommissionEntryRow[] }
    },
    enabled: !!clinicId,
    staleTime: 5 * 60 * 1000,
  })
}

// ── WhatsApp da clínica (estado da conexão, para a Agenda e o Dashboard) ──────

/** `confirmEnabled`: algum envio automático ligado (confirmação, lembrete ou aniversário). */
export interface WhatsAppState { status: 'desconectado' | 'aguardando_qr' | 'conectado'; confirmEnabled: boolean }

export function useWhatsAppState(clinicId: string | undefined) {
  return useQuery({
    queryKey: ['whatsapp-state', clinicId],
    queryFn: async (): Promise<WhatsAppState | null> => {
      if (!clinicId) return null
      const { data } = await supabase.from('clinic_whatsapp').select('status, confirm_enabled, lembrete_enabled, aniversario_enabled').eq('clinic_id', clinicId).maybeSingle()
      return data ? { status: data.status as WhatsAppState['status'], confirmEnabled: !!(data.confirm_enabled || data.lembrete_enabled || data.aniversario_enabled) } : null
    },
    enabled: !!clinicId,
    staleTime: 2 * 60 * 1000,
  })
}
