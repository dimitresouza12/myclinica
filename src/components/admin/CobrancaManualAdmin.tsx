'use client'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Clinic } from '@/types'
import { hojeBrasil } from '@/lib/brasilDate'
import { Badge } from '@/components/ui/Badge'
import { DatePicker } from '@/components/ui/DatePicker'
import { PhoneInput } from '@/components/ui/PhoneInput'
import { toInputValue } from '@/lib/phoneFormat'
import { maskCpfCnpj } from '@/lib/cartaoCheckout'
import f from '@/components/ui/modalForm.module.css'
import btn from '@/components/ui/button.module.css'
import styles from './admin.module.css'
import s from './cobrancaManual.module.css'

interface Props {
  clinic: Clinic
  /** Chamado depois de uma ação que mudou a clínica: o pai recarrega a lista. */
  onChanged: () => void
}

function brDate(day: string): string {
  const [y, m, d] = day.split('-')
  return `${d}/${m}/${y}`
}

async function post(path: string, body: unknown): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
  const { data: { session } } = await supabase.auth.getSession()
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    return res.ok ? { ...data, ok: true } : { ok: false, error: data.error ?? 'Não foi possível concluir.' }
  } catch {
    return { ok: false, error: 'Erro de conexão.' }
  }
}

/** Ferramentas do superadmin para clínicas que pagam fora do fluxo automático (Black, Pix direto, dinheiro). */
export function CobrancaManualAdmin({ clinic, onChanged }: Props) {
  const hoje = hojeBrasil()
  const hasSub = !!clinic.asaas_subscription_id
  const [open, setOpen] = useState<'' | 'fora' | 'assinatura'>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  // pago por fora
  const [paidUntil, setPaidUntil] = useState(clinic.next_billing_date?.slice(0, 10) ?? '')
  const [note, setNote] = useState('')

  // assinatura Pix/boleto
  const [firstDue, setFirstDue] = useState(clinic.next_billing_date && clinic.next_billing_date.slice(0, 10) >= hoje ? clinic.next_billing_date.slice(0, 10) : '')
  const [value, setValue] = useState('')
  const [holderName, setHolderName] = useState(clinic.name)
  const [holderEmail, setHolderEmail] = useState(clinic.email ?? '')
  const [holderDoc, setHolderDoc] = useState('')
  const [holderPhone, setHolderPhone] = useState(() => toInputValue(clinic.billing_phone ?? clinic.phone ?? ''))
  const [invoiceUrl, setInvoiceUrl] = useState('')

  function toggle(which: 'fora' | 'assinatura') {
    setOpen(o => (o === which ? '' : which))
    setError('')
    setDone('')
  }

  async function registrarPagoFora() {
    setError(''); setDone('')
    if (!paidUntil) { setError('Escolha até quando está pago.'); return }
    setBusy(true)
    const r = await post('/api/admin/cobranca/pago-por-fora', { clinicId: clinic.id, paidUntil, note: note.trim() || null })
    setBusy(false)
    if (!r.ok) { setError(r.error ?? 'Não foi possível registrar.'); return }
    setDone(`Registrado: pago até ${brDate(paidUntil)}. Nada vence sozinho nessa data; use-a como lembrete para cobrar de novo.`)
    onChanged()
  }

  async function criarAssinatura() {
    setError(''); setDone(''); setInvoiceUrl('')
    if (!firstDue) { setError('Escolha a data da primeira cobrança.'); return }
    const raw = value.trim().replace(',', '.')
    const num = raw ? Number(raw) : null
    if (raw && (num === null || !Number.isFinite(num))) { setError('Valor inválido.'); return }
    setBusy(true)
    const r = await post('/api/admin/cobranca/assinatura-pix-boleto', {
      clinicId: clinic.id,
      firstDueDate: firstDue,
      value: num,
      holder: { name: holderName, email: holderEmail, cpfCnpj: holderDoc, phone: holderPhone },
    })
    setBusy(false)
    if (!r.ok) { setError(r.error ?? 'Não foi possível criar a assinatura.'); return }
    setInvoiceUrl(typeof r.invoiceUrl === 'string' ? r.invoiceUrl : '')
    setDone(`Assinatura criada. A primeira fatura vence em ${brDate(firstDue)} e chega por e-mail e WhatsApp, com Pix e boleto.`)
    onChanged()
  }

  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <span className={s.title}>Pagamento fora do automático</span>
        <Badge tone={hasSub ? 'success' : 'neutral'}>{hasSub ? 'Com assinatura' : 'Sem assinatura'}</Badge>
      </div>

      <div className={s.actions}>
        <button type="button" className={btn.secondary} aria-expanded={open === 'fora'} onClick={() => toggle('fora')}>
          Registrar pago por fora
        </button>
        {!hasSub && (
          <button type="button" className={btn.secondary} aria-expanded={open === 'assinatura'} onClick={() => toggle('assinatura')}>
            Criar assinatura Pix/boleto
          </button>
        )}
      </div>

      {open === 'fora' && (
        <div className={s.panel}>
          <p className={f.hint}>Marca a mensalidade como paga e guarda até quando. Serve para quem pagou na Black, por Pix direto ou em dinheiro.</p>
          <div className={f.field}>
            <label>Pago até</label>
            <DatePicker ariaLabel="Pago até" value={paidUntil} onChange={setPaidUntil} min={hoje} />
          </div>
          <div className={f.field}>
            <label>Observação (opcional)</label>
            <input type="text" value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder="Ex.: Black Friday, anual" />
          </div>
          <button type="button" className={btn.primary} onClick={registrarPagoFora} disabled={busy}>
            {busy ? 'Registrando...' : 'Registrar pagamento'}
          </button>
        </div>
      )}

      {open === 'assinatura' && !hasSub && (
        <div className={s.panel}>
          <p className={f.hint}>Cria a assinatura no Asaas com Pix e boleto. A primeira fatura vence na data escolhida (por exemplo, a da renovação); depois, todo mês.</p>
          <div className={f.field}>
            <label>Vencimento da primeira fatura</label>
            <DatePicker ariaLabel="Vencimento da primeira fatura" value={firstDue} onChange={setFirstDue} min={hoje} />
          </div>
          <div className={f.field}>
            <label>Valor mensal (opcional)</label>
            <input type="text" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder="Vazio = valor do plano" />
          </div>
          <div className={f.field}>
            <label>Nome do titular</label>
            <input type="text" value={holderName} onChange={e => setHolderName(e.target.value)} autoComplete="off" />
          </div>
          <div className={f.field}>
            <label>E-mail do titular</label>
            <input type="email" value={holderEmail} onChange={e => setHolderEmail(e.target.value)} autoComplete="off" />
          </div>
          <div className={f.row2}>
            <div className={f.field}>
              <label>CPF ou CNPJ</label>
              <input type="text" inputMode="numeric" value={holderDoc} onChange={e => setHolderDoc(maskCpfCnpj(e.target.value))} autoComplete="off" />
            </div>
            <div className={f.field}>
              <label>WhatsApp</label>
              <PhoneInput className={styles.fieldInput} value={holderPhone} onChange={setHolderPhone} />
            </div>
          </div>
          <button type="button" className={btn.primary} onClick={criarAssinatura} disabled={busy}>
            {busy ? 'Criando...' : 'Criar assinatura'}
          </button>
        </div>
      )}

      {error && <p className={f.error} role="alert">{error}</p>}
      {done && <p className={s.done} role="status">{done}</p>}
      {invoiceUrl && (
        <a className={`${btn.secondary} ${s.link}`} href={invoiceUrl} target="_blank" rel="noopener noreferrer">Abrir a primeira fatura</a>
      )}
    </div>
  )
}
