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
import { ensureRevenueForAppointment } from '@/lib/appointmentRevenue'
import { fetchPaymentSummary, receivePayment, type PaymentSummary } from '@/lib/pagamento'
import type { Appointment } from '@/types'
import { ReceberPagamentoModal } from './ReceberPagamentoModal'
import styles from './receitasALancar.module.css'

interface Props {
  clinicId: string
  /** só quem edita a agenda lança (as funções do banco exigem agenda.can_edit) */
  enabled: boolean
}

interface PendingRow { appt: Appointment; hasRevenue: boolean; summary: PaymentSummary | null }

const PAYMENT_OPTIONS = [
  { value: '', label: 'Só lançar a receita' },
  { value: 'pix', label: 'PIX' },
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'cartao_credito', label: 'Cartão de crédito' },
  { value: 'cartao_debito', label: 'Cartão de débito' },
]

function whenLabel(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/**
 * Pagamentos a receber: atendimentos concluídos sem forma de pagamento definida (inclui os que ainda nem têm receita
 * no Financeiro). A recepção recebe um a um (valor + uma ou mais formas) ou em lote com uma forma só, sem abrir o Financeiro.
 * Banco: list_appointments_pending_payment / receive_appointment_payment (migration 20261165).
 */
export function ReceitasALancar({ clinicId, enabled }: Props) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [values, setValues] = useState<Record<string, string>>({})
  const [method, setMethod] = useState('')
  const [busy, setBusy] = useState(false)
  const [receiving, setReceiving] = useState<PendingRow | null>(null)

  const { data: items = [] } = useQuery({
    queryKey: ['pending-revenue', clinicId],
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async (): Promise<PendingRow[]> => {
      // erro (migration ainda não aplicada, sem permissão): a tela simplesmente não aparece
      const { data: ids, error } = await supabase.rpc('list_appointments_pending_payment', { p_days: 90 })
      if (error || !Array.isArray(ids) || ids.length === 0) return []
      const flags = new Map((ids as { appointment_id: string; has_revenue: boolean }[]).map(r => [r.appointment_id, r.has_revenue]))
      const list = [...flags.keys()]
      const [{ data }, summaries] = await Promise.all([
        supabase.from('appointments').select('*, patients(id, name, phone), professionals(id, name)').eq('clinic_id', clinicId).in('id', list),
        fetchPaymentSummary(list),
      ])
      return ((data ?? []) as unknown as Appointment[])
        .sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))
        .map(appt => ({ appt, hasRevenue: !!flags.get(appt.id), summary: summaries[appt.id] ?? null }))
    },
  })
  const rows = useMemo(() => items.map(i => i.appt), [items])
  const infoOf = (id: string) => items.find(i => i.appt.id === id)

  const priceOf = (a: Appointment): number => {
    const info = infoOf(a.id)
    if (info?.hasRevenue && info.summary && info.summary.total > 0) return info.summary.total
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
    let done = 0, covered = 0, failed = 0
    for (const a of launchable) {
      const info = infoOf(a.id)
      let ok = true
      if (!info?.hasRevenue) {
        let appt = a
        if (!(a.procedure_price && a.procedure_price > 0)) {
          // sem valor no agendamento: grava o valor digitado antes de lançar
          const price = priceOf(a)
          const { error } = await supabase.from('appointments').update({ procedure_price: price }).eq('id', a.id).eq('clinic_id', clinicId)
          if (error) { failed++; continue }
          appt = { ...a, procedure_price: price }
        }
        const res = await ensureRevenueForAppointment(clinicId, appt)
        if (res.status === 'covered_by_package' || res.status === 'covered_by_credit') { covered++; continue }
        ok = res.status === 'created' || res.status === 'existing'
      }
      if (!ok) { failed++; continue }
      if (method) {
        const err = await receivePayment(a.id, priceOf(a), [{ method, amount: priceOf(a) }])
        if (err) { failed++; continue }
      }
      done++
    }
    setBusy(false)
    setPicked(new Set())
    refresh()
    const parts = [`${done} ${done === 1 ? 'atendimento atualizado' : 'atendimentos atualizados'}`]
    if (covered > 0) parts.push(`${covered} ${covered === 1 ? 'coberto' : 'cobertos'} por pacote ou saldo`)
    if (failed > 0) showToast('error', `${parts.join(', ')}; ${failed} não ${failed === 1 ? 'pôde' : 'puderam'} ser ${failed === 1 ? 'atualizado' : 'atualizados'}.`)
    else showToast('ok', `${parts.join(', ')}.`)
  }

  async function skip(a: Appointment) {
    const ok = await confirmDialog({
      title: 'Não cobrar este atendimento?',
      message: `${a.patients?.name ?? 'Paciente'} · ${a.procedure_name ?? 'Atendimento'}. Ele sai da lista e nenhum pagamento é cobrado aqui. Use para cortesia, retorno ou pagamento já tratado à mão.`,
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
      <button type="button" className={`${btn.secondary} ${styles.trigger}`} onClick={() => setOpen(true)} title="Atendimentos concluídos que ainda não têm forma de pagamento">
        Pagamentos a receber
        <span className={styles.badge}>{rows.length}</span>
      </button>
      <Modal
        open={open}
        onClose={() => { if (!busy) setOpen(false) }}
        title="Pagamentos a receber"
        subtitle="Atendimentos concluídos nos últimos 90 dias sem forma de pagamento definida"
        size="lg"
        footer={<>
          <button type="button" className={btn.ghost} onClick={() => setOpen(false)} disabled={busy}>Fechar</button>
          <button type="button" className={btn.primary} onClick={() => { void launch() }} disabled={busy || launchable.length === 0}>
            {busy ? 'Registrando...' : launchable.length === 0 ? 'Registrar selecionados' : `Registrar ${launchable.length} · ${formatCurrency(total)}`}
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
            {items.map(info => {
              const a = info.appt
              const hasPrice = info.hasRevenue || !!(a.procedure_price && a.procedure_price > 0)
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
                      <span className={styles.price}>{formatCurrency(priceOf(a))}</span>
                    ) : (
                      <MoneyInput value={values[a.id] ?? ''} onChange={v => setValues(prev => ({ ...prev, [a.id]: v }))} aria-label="Valor a cobrar" className={styles.money} />
                    )}
                    {!hasPrice && <span className={styles.noPrice}>sem valor no agendamento</span>}
                  </div>
                  <div className={styles.actions}>
                    <button type="button" className={styles.receive} onClick={() => setReceiving(info)} disabled={busy}>Receber pagamento</button>
                    <button type="button" className={styles.skip} onClick={() => { void skip(a) }} disabled={busy}>Não cobrar</button>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </Modal>
      <ReceberPagamentoModal
        open={!!receiving}
        onClose={() => setReceiving(null)}
        clinicId={clinicId}
        appt={receiving?.appt ?? null}
        hasRevenue={!!receiving?.hasRevenue}
        defaultTotal={receiving ? priceOf(receiving.appt) : 0}
        onDone={() => { setReceiving(null); refresh() }}
      />
    </>
  )
}
