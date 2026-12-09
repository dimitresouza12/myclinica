'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuthStore } from '@/store/auth'
import { supabase } from '@/lib/supabase'
import { Icon } from '@/components/ui/Icon'
import { PhoneInput } from '@/components/ui/PhoneInput'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import btn from '@/components/ui/button.module.css'
import f from '@/components/ui/modalForm.module.css'
import cf from './TrialCardForm.module.css'
import { onlyDigits } from '@/lib/numericFormat'
import { phoneInputError } from '@/lib/phoneFormat'
import { PLAN_CATALOG, getPlanEntry, isSellablePlan, type SellablePlan } from '@/lib/planCatalog'
import { firstDueDateFor } from '@/lib/campanha'
import { elegivelPromoPrimeiraCobranca, valorPrimeiraCobranca } from '@/lib/promoPrimeiraCobranca'
import { formatBrl, formatDiaBr, maskCpfCnpj, cpfCnpjError, emailError, holderNameError } from '@/lib/cartaoCheckout'
import { TERMO_VERSAO_PIX_BOLETO, montarTermoPixBoleto } from '@/lib/termoAssinatura'
import { TermoAceite } from './TermoAceite'

export interface PixBoletoResult { firstDueDate: string; firstValue: number; fullValue: number; promo: boolean; invoiceUrl: string | null; subscriptionId: string | null }
interface ApiBody { ok?: boolean; error?: string; code?: string; firstDueDate?: string; firstValue?: number; fullValue?: number; promo?: boolean; invoiceUrl?: string | null; subscriptionId?: string }

type Field = 'holder' | 'cpf' | 'email' | 'phone'
const ORDER: Field[] = ['holder', 'cpf', 'email', 'phone']

/**
 * Formulário de assinatura por Pix ou boleto, sem cartão, para dentro do checkout. A 1ª fatura vence na data combinada
 * (janeiro, na campanha) e chega por e-mail e WhatsApp; o acesso segue liberado até lá. Nada é cobrado agora.
 */
export function PixBoletoForm({ plano, onBack, onSuccess }: { plano?: SellablePlan; onBack: () => void; onSuccess: (r: PixBoletoResult) => void }) {
  const { clinic } = useAuthStore()
  const wide = useMediaQuery('(min-width: 900px)')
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
      const id = first ? `pbm-${first}` : (leuTudo ? 'pbm-consent' : 'pbm-termo')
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
        onSuccess({
          firstDueDate: data.firstDueDate,
          firstValue: data.firstValue ?? base.firstValue,
          fullValue: data.fullValue ?? base.fullValue,
          promo: data.promo ?? base.promo,
          invoiceUrl: data.invoiceUrl ?? null,
          subscriptionId: data.subscriptionId ?? null,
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

  const termoUi = (
    <TermoAceite
      idPrefix="pbm"
      termo={termo}
      leuTudo={leuTudo}
      onLeuTudo={setLeuTudo}
      accepted={accepted}
      onAccepted={setAccepted}
      disabled={loading}
      showError={submitted && !accepted}
      autorizacao={`Contrato o plano ${getPlanEntry(plan).label} com fatura mensal por Pix ou boleto: primeira de ${formatBrl(base.firstValue)} em ${dueLabel} e depois ${formatBrl(base.fullValue)} por mês.`}
    />
  )

  return (
    <form className={cf.form} onSubmit={handleSubmit} noValidate>
      <div className={cf.side}>
        <section className={cf.timeline} aria-label="Resumo da cobrança">
          <p className={cf.planoNome}>Plano {getPlanEntry(plan).label}</p>
          <ol className={cf.steps}>
            <li className={cf.step}><span className={cf.when}>Hoje</span><span className={cf.amount}>{formatBrl(0)}</span></li>
            <li className={cf.step}>
              <span className={cf.when}>{dueLabel}</span>
              <span className={cf.amount}>{formatBrl(base.firstValue)}{base.promo && <span className={cf.promoBadge}>50% off</span>}</span>
            </li>
            <li className={cf.step}><span className={cf.when}>Depois</span><span className={cf.amount}>{formatBrl(base.fullValue)} por mês</span></li>
          </ol>
          <p className={cf.cancel}>Cancele quando quiser.</p>
        </section>
        <section className={cf.timeline} aria-label="Como funciona">
          <p className={cf.planoNome}>Como funciona</p>
          <p className={cf.cancel}>
            A fatura chega por e-mail e WhatsApp, com Pix e boleto. Não há débito automático: pague até o vencimento para manter o acesso.
          </p>
        </section>
        {wide && termoUi}
      </div>

      <div className={cf.main}>
        <fieldset className={cf.group}>
          <legend className={cf.legend}>Quem recebe a fatura</legend>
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
        </fieldset>

        {!wide && termoUi}

        {serverError && <p className={f.error} role="alert">{serverError}</p>}

        <div className={cf.actions}>
          <button type="submit" className={`${btn.primary} ${cf.block}`} disabled={loading || !accepted} aria-busy={loading}>
            {loading ? 'Processando...' : 'Assinar por Pix ou boleto'}
          </button>
          <button type="button" className={`${btn.ghost} ${cf.block}`} onClick={onBack} disabled={loading}>
            <Icon name="chevronLeft" size={16} /> Voltar
          </button>
        </div>
      </div>
    </form>
  )
}
