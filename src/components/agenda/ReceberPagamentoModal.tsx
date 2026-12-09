'use client'
import { useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/NumericInput'
import { showToast } from '@/components/ui/Toast'
import btn from '@/components/ui/button.module.css'
import { formatCurrency } from '@/lib/utils'
import { ensureRevenueForAppointment } from '@/lib/appointmentRevenue'
import { PAYMENT_METHODS, receivePayment, type PaymentPart } from '@/lib/pagamento'
import type { Appointment } from '@/types'
import styles from './receberPagamento.module.css'

interface Props {
  open: boolean
  onClose: () => void
  clinicId: string
  appt: Appointment | null
  /** a receita deste atendimento já existe no Financeiro (senão ela é lançada ao confirmar) */
  hasRevenue: boolean
  /** valor sugerido: o lançado, ou o preço do agendamento */
  defaultTotal: number
  /** formas já gravadas (ao corrigir um recebimento) */
  initialParts?: PaymentPart[]
  onDone: () => void
}

interface Row { method: string; amount: string }

const toNum = (s: string): number => {
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}

/**
 * "Receber pagamento": valor (editável) e uma ou mais formas de pagamento. Com mais de uma forma, a última sempre
 * leva o que falta, então a soma nunca passa nem fica abaixo do valor. Banco: receive_appointment_payment.
 */
export function ReceberPagamentoModal(props: Props) {
  // monta o formulário só com o modal aberto: o estado inicial vem das props, sem efeito para "resetar"
  if (!props.open || !props.appt) return null
  return <ReceberPagamentoForm {...props} />
}

function initialState(defaultTotal: number, initialParts?: PaymentPart[]): { total: string; rows: Row[] } {
  const parts = (initialParts ?? []).filter(p => p.amount > 0)
  const sum = parts.reduce((s, p) => s + p.amount, 0)
  const total = parts.length > 0 && Math.abs(sum - defaultTotal) > 0.005 ? sum : defaultTotal
  const rows: Row[] = parts.length > 0
    ? parts.map((p, i) => ({ method: p.method, amount: i < parts.length - 1 ? String(p.amount) : '' }))
    : [{ method: 'pix', amount: '' }]
  return { total: total > 0 ? String(total) : '', rows }
}

function ReceberPagamentoForm({ open, onClose, clinicId, appt, hasRevenue, defaultTotal, initialParts, onDone }: Props) {
  const [init] = useState(() => initialState(defaultTotal, initialParts))
  const [total, setTotal] = useState(init.total)
  const [rows, setRows] = useState<Row[]>(init.rows)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const totalN = toNum(total)
  const typedSum = useMemo(() => rows.slice(0, -1).reduce((s, r) => s + toNum(r.amount), 0), [rows])
  const lastAmount = Math.round((totalN - typedSum) * 100) / 100
  const split = rows.length > 1
  const lastOk = !split || lastAmount > 0
  const canConfirm = totalN > 0 && lastOk && rows.every(r => r.method) && !busy

  function setMethod(i: number, method: string) { setRows(prev => prev.map((r, idx) => (idx === i ? { ...r, method } : r))) }
  function setAmount(i: number, amount: string) { setRows(prev => prev.map((r, idx) => (idx === i ? { ...r, amount } : r))) }
  function addRow() {
    if (rows.length >= 4) return
    // forma que ainda não foi usada, para não repetir a mesma por engano
    const unused = PAYMENT_METHODS.find(m => !rows.some(r => r.method === m.value))?.value ?? 'dinheiro'
    setRows(prev => [...prev, { method: unused, amount: '' }])
  }
  function removeRow(i: number) { setRows(prev => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== i))) }

  async function confirm() {
    if (!appt || !canConfirm) return
    setBusy(true)
    setError('')
    const parts: PaymentPart[] = rows.map((r, i) => ({ method: r.method, amount: split ? (i === rows.length - 1 ? lastAmount : toNum(r.amount)) : totalN }))
    if (parts.some(p => !(p.amount > 0))) { setBusy(false); setError('Confira os valores: cada forma de pagamento precisa de um valor maior que zero.'); return }

    if (!hasRevenue) {
      let toLaunch = appt
      if (!(appt.procedure_price && appt.procedure_price > 0)) {
        // agendamento sem valor: grava o valor informado antes de lançar a receita
        const { error: upErr } = await supabase.from('appointments').update({ procedure_price: totalN }).eq('id', appt.id).eq('clinic_id', clinicId)
        if (upErr) { setBusy(false); setError('Não foi possível gravar o valor do atendimento. Tente de novo.'); return }
        toLaunch = { ...appt, procedure_price: totalN }
      }
      const res = await ensureRevenueForAppointment(clinicId, toLaunch)
      if (res.status === 'covered_by_package' || res.status === 'covered_by_credit') {
        setBusy(false)
        showToast('ok', 'Este atendimento está coberto por pacote ou saldo: não há pagamento a receber.')
        onDone()
        onClose()
        return
      }
      if (res.status !== 'created' && res.status !== 'existing') {
        setBusy(false)
        setError('Não foi possível lançar a receita deste atendimento. Tente de novo.')
        return
      }
    }
    const err = await receivePayment(appt.id, totalN, parts)
    setBusy(false)
    if (err) { setError(`Não foi possível registrar o pagamento: ${err}`); return }
    showToast('ok', 'Pagamento registrado.')
    onDone()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose() }}
      title="Receber pagamento"
      subtitle={appt ? `${appt.patients?.name ?? 'Paciente'} · ${appt.procedure_name ?? 'Atendimento'}` : undefined}
      size="md"
      footer={<>
        <button type="button" className={btn.ghost} onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="button" className={btn.primary} onClick={() => { void confirm() }} disabled={!canConfirm}>
          {busy ? 'Registrando...' : 'Confirmar recebimento'}
        </button>
      </>}
    >
      <div className={styles.wrap}>
        <label className={styles.field}>
          <span>Valor recebido</span>
          <MoneyInput value={total} onChange={setTotal} aria-label="Valor recebido" className={styles.money} />
          {defaultTotal > 0 && Math.abs(totalN - defaultTotal) > 0.005 && (
            <span className={styles.hint}>Valor lançado: {formatCurrency(defaultTotal)}. Ao confirmar, o lançamento passa para {formatCurrency(totalN)}.</span>
          )}
        </label>

        <div className={styles.rows}>
          <span className={styles.label}>Forma de pagamento</span>
          {rows.map((r, i) => {
            const isLast = i === rows.length - 1
            return (
              <div key={i} className={styles.row}>
                <select value={r.method} onChange={e => setMethod(i, e.target.value)} aria-label={`Forma de pagamento ${i + 1}`}>
                  {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                {split && (isLast
                  ? <span className={`${styles.rest} ${lastOk ? '' : styles.restBad}`}>{formatCurrency(Math.max(lastAmount, 0))}</span>
                  : <MoneyInput value={r.amount} onChange={v => setAmount(i, v)} aria-label={`Valor da forma ${i + 1}`} className={styles.money} />)}
                {split && <button type="button" className={styles.remove} onClick={() => removeRow(i)} aria-label={`Remover forma ${i + 1}`}>Remover</button>}
              </div>
            )
          })}
          {split && !lastOk && <span className={styles.error}>As formas de cima já passam do valor recebido.</span>}
          {rows.length < 4 && (
            <button type="button" className={styles.add} onClick={addRow}>Adicionar forma de pagamento</button>
          )}
        </div>

        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
