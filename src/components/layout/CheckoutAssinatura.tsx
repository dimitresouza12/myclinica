'use client'
import { useState } from 'react'
import { useAuthStore } from '@/store/auth'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { Icon } from '@/components/ui/Icon'
import { Modal } from '@/components/ui/Modal'
import btn from '@/components/ui/button.module.css'
import styles from './PaymentLateBanner.module.css'
import own from './CheckoutAssinatura.module.css'
import { PLAN_CATALOG, isSellablePlan, type SellablePlan } from '@/lib/planCatalog'
import { firstDueDateFor } from '@/lib/campanha'
import { elegivelPromoPrimeiraCobranca, valorPrimeiraCobranca } from '@/lib/promoPrimeiraCobranca'
import { formatBrl, formatDiaBr, CARD_BRAND_LABELS, type CardBrand } from '@/lib/cartaoCheckout'
import { TrialCardForm, type TrialCardResult } from './TrialCardForm'
import { PixBoletoForm, type PixBoletoResult } from './PixBoletoForm'

export type Metodo = 'cartao' | 'pix_boleto'

export interface AssinaturaResultado {
  metodo: Metodo
  atualizar: boolean
  firstDueDate: string
  firstValue: number
  fullValue: number
  cardLast4?: string | null
  cardBrand?: CardBrand | null
  invoiceUrl?: string | null
}

/** Tela de sucesso do checkout (cartão cadastrado/atualizado, ou fatura por Pix/boleto criada). */
export function SucessoAssinatura({ r, onConcluir }: { r: AssinaturaResultado; onConcluir: () => void }) {
  const marca = r.cardBrand ? CARD_BRAND_LABELS[r.cardBrand] : null
  const linha = [marca, r.cardLast4 ? `final ${r.cardLast4}` : null].filter(Boolean).join(' ')
  const pix = r.metodo === 'pix_boleto'
  const titulo = pix ? 'Assinatura criada' : r.atualizar ? 'Cartão atualizado' : 'Cartão cadastrado'
  const texto = pix
    ? `Seu acesso está liberado. A primeira fatura (${formatBrl(r.firstValue)}) vence em ${formatDiaBr(r.firstDueDate)} e chega por e-mail e WhatsApp, com Pix e boleto.`
    : r.atualizar
      ? 'Seu cartão foi salvo e o pagamento em aberto, se havia, foi enviado para cobrança.'
      : 'Seu acesso segue liberado e nada muda no seu uso.'
  return (
    <Modal open onClose={onConcluir} title={titulo}>
      <div className={styles.successHead}>
        <span className={styles.successIcon} aria-hidden="true"><Icon name="checkCircle" size={26} /></span>
        <div className={styles.successText}>
          {!pix && linha && <p className={styles.successCard}>{linha}</p>}
          <p className={styles.desc}>{texto}</p>
        </div>
      </div>
      {!r.atualizar && (
        <dl className={styles.successList}>
          <div className={styles.successRow}><dt>{pix ? 'Primeira fatura' : 'Primeira cobrança'}</dt><dd>{formatDiaBr(r.firstDueDate)}, {formatBrl(r.firstValue)}</dd></div>
          <div className={styles.successRow}><dt>Depois</dt><dd>{formatBrl(r.fullValue)} por mês</dd></div>
        </dl>
      )}
      <div className={styles.modalActions}>
        {pix && r.invoiceUrl && (
          <a className={`${btn.secondary} ${styles.block}`} href={r.invoiceUrl} target="_blank" rel="noopener noreferrer">Ver a primeira fatura</a>
        )}
        <button type="button" className={`${btn.primary} ${styles.block}`} onClick={onConcluir}>{pix || r.atualizar ? 'Concluir' : 'Começar a usar'}</button>
      </div>
    </Modal>
  )
}

interface Props {
  onClose: () => void
  plano?: SellablePlan
  /** Modal de fim de teste: não fecha por fora; "Voltar" chama onClose. */
  bloqueante?: boolean
  /** Quando informado, o sucesso é mostrado pelo chamador (que continua montado depois de o acesso liberar). */
  onConcluido?: (r: AssinaturaResultado) => void
}

/**
 * Checkout único de assinatura: o resumo de valores e o aceite do termo são os mesmos; só muda a forma de pagamento
 * (cartão ou fatura por Pix/boleto), escolhida no seletor do topo. Os dois formulários ficam montados para não perder o
 * que foi digitado ao alternar. Clínica que já tem assinatura só atualiza o cartão, sem seletor.
 */
export function CheckoutAssinatura({ onClose, plano, bloqueante = false, onConcluido }: Props) {
  const { clinic, user, setSession } = useAuthStore()
  const wide = useMediaQuery('(min-width: 900px)')
  const [metodo, setMetodo] = useState<Metodo>('cartao')
  const [done, setDone] = useState<AssinaturaResultado | null>(null)
  if (!clinic) return null

  const atualizar = !!clinic.asaasSubscriptionId
  const planoDaClinica: SellablePlan = isSellablePlan(clinic.plan) ? clinic.plan : 'essencial'
  const plan: SellablePlan = plano ?? planoDaClinica
  const frozen = plan === planoDaClinica ? clinic.customMonthlyPrice : null
  const hasFrozen = typeof frozen === 'number' && Number.isFinite(frozen) && frozen > 0
  const fullValue = Math.round((hasFrozen ? frozen : PLAN_CATALOG[plan].priceValue) * 100) / 100
  const promo = elegivelPromoPrimeiraCobranca(clinic.createdAt)
  const firstValue = valorPrimeiraCobranca(fullValue, promo)
  const dueLabel = formatDiaBr(firstDueDateFor(clinic.trialEndsAt))

  function concluir(r: AssinaturaResultado, subscriptionId?: string | null) {
    if (clinic && user) {
      setSession(r.atualizar
        ? { ...clinic, billingOverdueSince: null }
        : { ...clinic, plan, billingFirstDue: r.firstDueDate, asaasSubscriptionId: subscriptionId ?? clinic.asaasSubscriptionId }, user)
    }
    if (onConcluido) onConcluido(r)
    else setDone(r)
  }

  function onCartao(r: TrialCardResult) {
    concluir({ metodo: 'cartao', atualizar, firstDueDate: r.firstDueDate, firstValue: r.firstValue, fullValue: r.fullValue, cardLast4: r.cardLast4, cardBrand: r.cardBrand })
  }
  function onPix(r: PixBoletoResult) {
    concluir({ metodo: 'pix_boleto', atualizar: false, firstDueDate: r.firstDueDate, firstValue: r.firstValue, fullValue: r.fullValue, invoiceUrl: r.invoiceUrl }, r.subscriptionId)
  }

  if (done) return <SucessoAssinatura r={done} onConcluir={onClose} />

  const titulo = atualizar ? 'Pagar com cartão' : `Assinar o plano ${PLAN_CATALOG[plan].label}`
  return (
    <Modal open onClose={bloqueante ? () => {} : onClose} dismissible={!bloqueante} title={titulo} size={wide ? 'xl' : 'md'}>
      {!atualizar && (
        <div className={own.metodo} role="radiogroup" aria-label="Forma de pagamento">
          {([['cartao', 'Cartão de crédito'], ['pix_boleto', 'Pix ou boleto']] as const).map(([v, label]) => (
            <button
              key={v} type="button" role="radio" aria-checked={metodo === v}
              className={`${own.metodoBtn} ${metodo === v ? own.metodoOn : ''}`}
              onClick={() => setMetodo(v)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div hidden={metodo !== 'cartao'}>
        <TrialCardForm
          clinicId={clinic.id}
          plan={plan}
          fullValue={fullValue}
          firstValue={firstValue}
          promo={promo}
          dueLabel={dueLabel}
          defaultPhone={clinic.billingPhone ?? ''}
          modo={atualizar ? 'atualizar' : 'nova'}
          onBack={onClose}
          onSuccess={onCartao}
        />
      </div>
      {!atualizar && (
        <div hidden={metodo !== 'pix_boleto'}>
          <PixBoletoForm plano={plan} onBack={onClose} onSuccess={onPix} />
        </div>
      )}
    </Modal>
  )
}
