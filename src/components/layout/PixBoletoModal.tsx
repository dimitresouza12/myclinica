'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuthStore } from '@/store/auth'
import { supabase } from '@/lib/supabase'
import { Icon } from '@/components/ui/Icon'
import { Modal } from '@/components/ui/Modal'
import { PhoneInput } from '@/components/ui/PhoneInput'
import btn from '@/components/ui/button.module.css'
import f from '@/components/ui/modalForm.module.css'
import styles from './PaymentLateBanner.module.css'
import { onlyDigits } from '@/lib/numericFormat'
import { phoneInputError } from '@/lib/phoneFormat'
import { PLAN_CATALOG, getPlanEntry, isSellablePlan, type SellablePlan } from '@/lib/planCatalog'
import { firstDueDateFor } from '@/lib/campanha'
import { elegivelPromoPrimeiraCobranca, valorPrimeiraCobranca } from '@/lib/promoPrimeiraCobranca'
import { formatBrl, formatDiaBr, maskCpfCnpj, cpfCnpjError, emailError, holderNameError } from '@/lib/cartaoCheckout'
import { TERMO_VERSAO_PIX_BOLETO, montarTermoPixBoleto } from '@/lib/termoAssinatura'
import { TermoAceite } from './TermoAceite'

interface Result { firstDueDate: string; firstValue: number; fullValue: number; promo: boolean; invoiceUrl: string | null }
interface ApiBody extends Partial<Omit<Result, 'invoiceUrl'>> { ok?: boolean; error?: string; code?: string; invoiceUrl?: string | null; subscriptionId?: string }

type Field = 'holder' | 'cpf' | 'email' | 'phone'
const ORDER: Field[] = ['holder', 'cpf', 'email', 'phone']

/**
 * Assinatura por Pix ou boleto, sem cartão. A 1ª fatura vence na data combinada (janeiro, na campanha) e chega por
 * e-mail e WhatsApp; o acesso segue liberado até lá. Nada é cobrado agora.
 */
export function PixBoletoModal({ onClose, plano }: { onClose: () => void; plano?: SellablePlan }) {
  const { clinic, user, setSession } = useAuthStore()
  const [shown, setShown] = useState<{ fullValue: number; firstValue: number; promo: boolean } | null>(null)
  const [holder, setHolder] = useState('')
  const [cpf, setCpf] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState(clinic?.billingPhone ?? '')
  const [accepted, setAccepted] = useState(false)
  const [leuTudo, setLeuTudo] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [serverError, setServerError] = useState('')
  const [done, setDone] = useState<Result | null>(null)
  const lock = useRef(false)
  const emailTouched = useRef(false)

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(({ data }) => {
      const mail = data.session?.user?.email
      if (alive && mail && !emailTouched.current) setEmail(mail)
    }).catch(() => {})
    return () => { alive = false }
  }, [])

  const planoDaClinica: SellablePlan = clinic && isSellablePlan(clinic.plan) ? clinic.plan : 'essencial'
  const plan: SellablePlan = plano ?? planoDaClinica
  const frozen = clinic && plan === planoDaClinica ? clinic.customMonthlyPrice : null
  const hasFrozen = typeof frozen === 'number' && Number.isFinite(frozen) && frozen > 0
  const fullValue = Math.round((hasFrozen ? frozen : PLAN_CATALOG[plan].priceValue) * 100) / 100
  const promo = clinic ? elegivelPromoPrimeiraCobranca(clinic.createdAt) : false
  const base = shown ?? { fullValue, firstValue: valorPrimeiraCobranca(fullValue, promo), promo }
  const dueLabel = clinic ? formatDiaBr(firstDueDateFor(clinic.trialEndsAt)) : ''

  const errors: Record<Field, string | null> = {
    holder: holderNameError(holder),
    cpf: cpfCnpjError(cpf),
    email: emailError(email),
    phone: phoneInputError(phone, { required: true }),
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const err = (k: Field) => (submitted ? errors[k] : null)
  const show = (k: Field) => {
    const msg = err(k)
    return msg ? <span id={`pbm-${k}-err`} className={f.error} role="alert">{msg}</span> : null
  }
  const a11y = (k: Field) => (err(k) ? { 'aria-invalid': true as const, 'aria-describedby': `pbm-${k}-err` } : {})

  const termo = useMemo(
    () => montarTermoPixBoleto({ planoLabel: getPlanEntry(plan).label, valorCheio: base.fullValue, valorPrimeira: base.firstValue, dataPrimeira: dueLabel, promo: base.promo }),
    [plan, base.fullValue, base.firstValue, base.promo, dueLabel],
  )

  if (!clinic) return null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (lock.current || loading || !clinic) return
    setSubmitted(true)
    setServerError('')
    if (hasErrors || !accepted) {
      const first = ORDER.find(k => errors[k])
      const id = first ? `pbm-${first}` : (leuTudo ? 'tcf-consent' : 'tcf-termo')
      document.getElementById(id)?.focus()
      return
    }
    lock.current = true
    setLoading(true)
    try {
      const res = await fetch('/api/asaas/assinatura-pix-boleto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clinicId: clinic.id, plan, termsAccepted: true, termsVersion: TERMO_VERSAO_PIX_BOLETO,
          expectedFullValue: base.fullValue,
          holder: { name: holder.trim(), email: email.trim(), cpfCnpj: onlyDigits(cpf), phone: onlyDigits(phone) },
        }),
      })
      const data = await res.json().catch(() => ({})) as ApiBody
      if (res.ok && data.ok && data.firstDueDate) {
        if (user) setSession({ ...clinic, plan, billingFirstDue: data.firstDueDate, asaasSubscriptionId: data.subscriptionId ?? clinic.asaasSubscriptionId }, user)
        setDone({
          firstDueDate: data.firstDueDate,
          firstValue: data.firstValue ?? base.firstValue,
          fullValue: data.fullValue ?? base.fullValue,
          promo: data.promo ?? base.promo,
          invoiceUrl: data.invoiceUrl ?? null,
        })
        return
      }
      if (res.status === 409 && data.code === 'valor_diferente' && typeof data.fullValue === 'number' && typeof data.firstValue === 'number') {
        setShown({ fullValue: data.fullValue, firstValue: data.firstValue, promo: !!data.promo })
        setAccepted(false)
        setServerError('O valor do seu plano mudou. Revise e confirme novamente.')
        return
      }
      setServerError(data.error ?? (res.status === 409
        ? 'Já existe uma assinatura cadastrada para esta clínica.'
        : 'Não foi possível criar a assinatura. Confira os dados e tente novamente.'))
    } catch {
      setServerError('Erro de conexão. Tente novamente.')
    } finally {
      lock.current = false
      setLoading(false)
    }
  }

  if (done) {
    return (
      <Modal open onClose={onClose} title="Assinatura criada">
        <div className={styles.successHead}>
          <span className={styles.successIcon} aria-hidden="true"><Icon name="checkCircle" size={26} /></span>
          <div className={styles.successText}>
            <p className={styles.desc}>
              Seu acesso está liberado. A primeira fatura ({formatBrl(done.firstValue)}) vence em {formatDiaBr(done.firstDueDate)} e chega por e-mail e WhatsApp, com Pix e boleto.
            </p>
          </div>
        </div>
        <dl className={styles.successList}>
          <div className={styles.successRow}><dt>Primeira fatura</dt><dd>{formatDiaBr(done.firstDueDate)}, {formatBrl(done.firstValue)}</dd></div>
          <div className={styles.successRow}><dt>Depois</dt><dd>{formatBrl(done.fullValue)} por mês</dd></div>
        </dl>
        <div className={styles.modalActions}>
          {done.invoiceUrl && (
            <a className={`${btn.secondary} ${styles.block}`} href={done.invoiceUrl} target="_blank" rel="noopener noreferrer">Ver a primeira fatura</a>
          )}
          <button type="button" className={`${btn.primary} ${styles.block}`} onClick={onClose}>Concluir</button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open onClose={onClose} title="Pagar por Pix ou boleto" size="md">
      <form className={styles.planStep} onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p className={styles.desc}>
          Hoje nada é cobrado e o acesso segue liberado. A primeira fatura de {formatBrl(base.firstValue)}
          {base.promo ? ' (50% off)' : ''} vence em {dueLabel} e chega por e-mail e WhatsApp, com Pix e boleto.
          Depois, {formatBrl(base.fullValue)} por mês. Não há débito automático.
        </p>

        <div className={f.field}>
          <label htmlFor="pbm-holder">Nome do titular</label>
          <input id="pbm-holder" type="text" autoComplete="name" value={holder} onChange={e => setHolder(e.target.value.slice(0, 100))} {...a11y('holder')} disabled={loading} />
          {show('holder')}
        </div>
        <div className={f.field}>
          <label htmlFor="pbm-cpf">CPF ou CNPJ</label>
          <input id="pbm-cpf" type="text" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={cpf} onChange={e => setCpf(maskCpfCnpj(e.target.value))} {...a11y('cpf')} disabled={loading} />
          {show('cpf')}
        </div>
        <div className={f.field}>
          <label htmlFor="pbm-email">E-mail</label>
          <input id="pbm-email" type="email" inputMode="email" autoComplete="email" placeholder="voce@exemplo.com" value={email} onChange={e => { emailTouched.current = true; setEmail(e.target.value) }} {...a11y('email')} disabled={loading} />
          {show('email')}
        </div>
        <div className={f.field}>
          <label htmlFor="pbm-phone">Telefone (WhatsApp)</label>
          <PhoneInput id="pbm-phone" value={phone} onChange={setPhone} {...a11y('phone')} disabled={loading} />
          {show('phone')}
        </div>

        <TermoAceite
          termo={termo}
          leuTudo={leuTudo}
          onLeuTudo={setLeuTudo}
          accepted={accepted}
          onAccepted={setAccepted}
          disabled={loading}
          showError={submitted && !accepted}
          autorizacao={`Contrato o plano ${getPlanEntry(plan).label} com fatura mensal por Pix ou boleto: primeira de ${formatBrl(base.firstValue)} em ${dueLabel} e depois ${formatBrl(base.fullValue)} por mês.`}
        />

        {serverError && <p className={f.error} role="alert">{serverError}</p>}

        <div className={styles.modalActions}>
          <button type="submit" className={`${btn.primary} ${styles.block}`} disabled={loading || !accepted} aria-busy={loading}>
            {loading ? 'Processando...' : 'Confirmar assinatura'}
          </button>
          <button type="button" className={`${btn.ghost} ${styles.block}`} onClick={onClose} disabled={loading}>Voltar</button>
        </div>
      </form>
    </Modal>
  )
}
