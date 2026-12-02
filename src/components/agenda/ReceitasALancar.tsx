'use client'
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/NumericInput'
import { showToast } from '@/components/ui/Toast'
import { confirmDialog } from '@/components/ui/ConfirmDialog'
import btn from '@/components/ui/button.module.css'
import { formatCurrency } from '@/lib/utils'
import { ensureRevenueForAppointment, setRevenuePayment } from '@/lib/appointmentRevenue'
import type { Appointment } from '@/types'
import styles from './receitasALancar.module.css'

interface Props {
  clinicId: string
  /** só quem edita a agenda lança (as funções do banco exigem agenda.can_edit) */
  enabled: boolean
}

const PAYMENT_OPTIONS = [
  { value: '', label: 'Definir depois' },
  { value: 'pix', label: 'PIX' },
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'cartao_credito', label: 'Cartão de crédito' },
  { value: 'cartao_debito', label: 'Cartão de débito' },
]

function whenLabel(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/**
 * Atendimentos concluídos que ficaram sem receita no Financeiro (esqueceram na correria, ou quem concluiu
 * não tinha acesso ao Financeiro). Dá para lançar depois, um a um ou em lote, sem abrir o módulo.
 * Banco: list_appointments_pending_revenue / create_appointment_revenue (migrations 20261161 e 20261162).
 */
export function ReceitasALancar({ clinicId, enabled }: Props) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [values, setValues] = useState<Record<string, string>>({})
  const [method, setMethod] = useState('')
  const [busy, setBusy] = useState(false)

  const { data: rows = [] } = useQuery({
    queryKey: ['pending-revenue', clinicId],
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async (): Promise<Appointment[]> => {
      // erro (migration ainda não aplicada, sem permissão): a tela simplesmente não aparece
      const { data: ids, error } = await supabase.rpc('list_appointments_pending_revenue', { p_days: 90 })
      if (error || !Array.isArray(ids) || ids.length === 0) return []
      const list = (ids as { appointment_id: string }[]).map(r => r.appointment_id)
      const { data } = await supabase.from('appointments').select('*, patients(id, name, phone), professionals(id, name)').eq('clinic_id', clinicId).in('id', list)
      return ((data ?? []) as unknown as Appointment[]).sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))
    },
  })

  const priceOf = (a: Appointment): number => {
    if (a.procedure_price && a.procedure_price > 0) return a.procedure_price
    const typed = Number(values[a.id] ?? '')
    return Number.isFinite(typed) && typed > 0 ? typed : 0
  }
  const selected = useMemo(() => rows.filter(a => picked.has(a.id)), [rows, picked])
  const launchable = selected.filter(a => priceOf(a) > 0)
  const total = launchable.reduce((s, a) => s + priceOf(a), 0)

  if (!enabled || rows.length === 0) return null

  function toggle(id: string) {
    setPicked(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }
  function toggleAll() {
    setPicked(prev => (prev.size === rows.length ? new Set() : new Set(rows.map(a => a.id))))
  }
  function refresh() {
    void qc.invalidateQueries({ predicate: q => q.queryKey[1] === clinicId || q.queryKey[0] === 'pending-revenue' })
  }

  async function launch() {
    if (launchable.length === 0 || busy) return
    setBusy(true)
    let created = 0, existing = 0, failed = 0
    const recordIds: string[] = []
    for (const a of launchable) {
      let appt = a
      if (!(a.procedure_price && a.procedure_price > 0)) {
        // sem valor no agendamento: grava o valor digitado antes de lançar
        const price = priceOf(a)
        const { error } = await supabase.from('appointments').update({ procedure_price: price }).eq('id', a.id).eq('clinic_id', clinicId)
        if (error) { failed++; continue }
        appt = { ...a, procedure_price: price }
      }
      const res = await ensureRevenueForAppointment(clinicId, appt)
      if (res.status === 'created') { created++; recordIds.push(...(res.recordIds ?? [res.recordId])) }
      else if (res.status === 'existing' || res.status === 'covered_by_package' || res.status === 'covered_by_credit') existing++
      else failed++
    }
    let payFailed = false
    if (method && recordIds.length > 0) payFailed = !!(await setRevenuePayment(clinicId, recordIds, method))
    setBusy(false)
    setPicked(new Set())
    refresh()
    const parts = [`${created} ${created === 1 ? 'receita lançada' : 'receitas lançadas'}`]
    if (existing > 0) parts.push(`${existing} já ${existing === 1 ? 'estava lançada' : 'estavam lançadas'}`)
    if (payFailed) parts.push('a forma de pagamento não foi gravada')
    if (failed > 0) showToast('error', `${parts.join(', ')}; ${failed} não ${failed === 1 ? 'pôde' : 'puderam'} ser ${failed === 1 ? 'lançada' : 'lançadas'}.`)
    else showToast('ok', `${parts.join(', ')}.`)
  }

  async function skip(a: Appointment) {
    const ok = await confirmDialog({
      title: 'Não cobrar este atendimento?',
      message: `${a.patients?.name ?? 'Paciente'} · ${a.procedure_name ?? 'Atendimento'}. Ele sai da lista e nenhuma receita é lançada. Use para cortesia, retorno ou receita já lançada à mão.`,
      confirmText: 'Não cobrar',
      cancelText: 'Voltar',
    })
    if (!ok) return
    const { error } = await supabase.from('appointments').update({ revenue_skipped_at: new Date().toISOString() }).eq('id', a.id).eq('clinic_id', clinicId)
    if (error) { showToast('error', 'Não foi possível tirar este atendimento da lista.'); return }
    setPicked(prev => { const next = new Set(prev); next.delete(a.id); return next })
    refresh()
  }

  return (
    <>
      <button type="button" className={`${btn.secondary} ${styles.trigger}`} onClick={() => setOpen(true)} title="Atendimentos concluídos que ficaram sem receita no Financeiro">
        Receitas a lançar
        <span className={styles.badge}>{rows.length}</span>
      </button>
      <Modal
        open={open}
        onClose={() => { if (!busy) setOpen(false) }}
        title="Receitas a lançar"
        subtitle="Atendimentos concluídos nos últimos 90 dias que ainda não têm receita no Financeiro"
        size="lg"
        footer={<>
          <button type="button" className={btn.ghost} onClick={() => setOpen(false)} disabled={busy}>Fechar</button>
          <button type="button" className={btn.primary} onClick={() => { void launch() }} disabled={busy || launchable.length === 0}>
            {busy ? 'Lançando...' : launchable.length === 0 ? 'Lançar selecionados' : `Lançar ${launchable.length} · ${formatCurrency(total)}`}
          </button>
        </>}
      >
        <div className={styles.wrap}>
          <div className={styles.bar}>
            <label className={styles.checkAll}>
              <input type="checkbox" checked={picked.size === rows.length} onChange={toggleAll} />
              <span>Selecionar todos ({rows.length})</span>
            </label>
            <label className={styles.pay}>
              <span>Forma de pagamento</span>
              <select value={method} onChange={e => setMethod(e.target.value)}>
                {PAYMENT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>
          <ul className={styles.list}>
            {rows.map(a => {
              const hasPrice = !!(a.procedure_price && a.procedure_price > 0)
              return (
                <li key={a.id} className={styles.row}>
                  <input type="checkbox" checked={picked.has(a.id)} onChange={() => toggle(a.id)} aria-label={`Selecionar ${a.patients?.name ?? 'paciente'}`} />
                  <div className={styles.info}>
                    <strong>{a.patients?.name ?? 'Paciente sem cadastro'}</strong>
                    <span>{whenLabel(a.scheduled_at)}{a.professionals?.name ? ` · ${a.professionals.name.split(' ').slice(0, 2).join(' ')}` : ''}</span>
                    <span className={styles.proc}>{a.procedure_name ?? 'Atendimento'}</span>
                  </div>
                  <div className={styles.value}>
                    {hasPrice ? (
                      <span className={styles.price}>{formatCurrency(a.procedure_price)}</span>
                    ) : (
                      <MoneyInput value={values[a.id] ?? ''} onChange={v => setValues(prev => ({ ...prev, [a.id]: v }))} aria-label="Valor a cobrar" className={styles.money} />
                    )}
                    {!hasPrice && <span className={styles.noPrice}>sem valor no agendamento</span>}
                  </div>
                  <button type="button" className={styles.skip} onClick={() => { void skip(a) }} disabled={busy}>Não cobrar</button>
                </li>
              )
            })}
          </ul>
        </div>
      </Modal>
    </>
  )
}
