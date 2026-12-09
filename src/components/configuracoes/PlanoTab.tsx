'use client'

import { useCallback, useEffect, useState } from 'react'
import type { AuthClinic } from '@/types'
import { Icon } from '@/components/ui/Icon'
import { IntegerInput } from '@/components/ui/NumericInput'
import { PLAN_CATALOG, PUBLIC_PLANS, getPlanEntry } from '@/lib/planCatalog'
import { CARD_BRAND_LABELS, formatBrl, formatDiaBr, normalizeCardBrand } from '@/lib/cartaoCheckout'
import { CheckoutCartaoModal } from '@/components/layout/CheckoutCartaoModal'
import { PixBoletoModal } from '@/components/layout/PixBoletoModal'
import { AssinarEscolha } from './AssinarEscolha'
import type { PublicPlan } from '@/lib/planCatalog'
import { avisoPromo, podeAssinarAgora, situacaoDoPlano } from './planoResumo'
import styles from './PlanoTab.module.css'

interface Cobranca { dueDate: string; paidAt: string | null; value: number; situacao: 'paga' | 'pendente' | 'atrasada' | 'outra'; url?: string | null }
interface FaturaAberta { dueDate: string; value: number | null; overdue: boolean; url: string }
type Metodo = 'cartao' | 'pix_boleto' | null
interface Resumo {
  hasSubscription: boolean
  plan: string
  planLabel: string
  fullValue: number
  firstValue: number
  promo: boolean
  firstDue: string | null
  nextDueDate: string | null
  paid: boolean
  card: { brand: string | null; last4: string | null } | null
  method?: Metodo
  openInvoice?: FaturaAberta | null
  payments: Cobranca[]
  asaas: 'ok' | 'sem_assinatura' | 'indisponivel'
}

const SITUACAO_TXT: Record<Cobranca['situacao'], { txt: string; cls: string }> = {
  paga: { txt: 'Paga', cls: styles.bOk },
  pendente: { txt: 'Pendente', cls: styles.bInfo },
  atrasada: { txt: 'Atrasada', cls: styles.bBad },
  outra: { txt: 'Outro', cls: styles.bWarn },
}
const TOM_CLS = { ok: styles.bOk, info: styles.bInfo, warn: styles.bWarn, bad: styles.bBad }

export function PlanoTab({ clinic }: { clinic: AuthClinic }) {
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  const [busy, setBusy] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [escolhaOpen, setEscolhaOpen] = useState(false)
  const [pixOpen, setPixOpen] = useState(false)
  const [confirmaPix, setConfirmaPix] = useState(false)
  const [faturaLink, setFaturaLink] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState('')
  const [planoCheckout, setPlanoCheckout] = useState<PublicPlan | undefined>(undefined)
  const [actionError, setActionError] = useState('')
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [changingDay, setChangingDay] = useState(false)
  const [dueDayInput, setDueDayInput] = useState('')
  const [dueDayMsg, setDueDayMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // `tentativa` só muda no "Tentar de novo" e na troca do dia de vencimento: refaz a consulta.
  const [tentativa, setTentativa] = useState(0)
  const carregar = useCallback(() => setTentativa(n => n + 1), [])

  useEffect(() => {
    let vivo = true
    fetch('/api/asaas/assinatura', { cache: 'no-store' })
      .then(res => (res.ok ? res.json() as Promise<Resumo> : Promise.reject(new Error('status'))))
      .then(data => { if (vivo) { setResumo(data); setLoadError(false) } })
      .catch(() => { if (vivo) setLoadError(true) })
      .finally(() => { if (vivo) setLoading(false) })
    return () => { vivo = false }
  }, [tentativa])

  const situacao = situacaoDoPlano({
    trialEndsAt: clinic.trialEndsAt,
    billingPaid: clinic.billingPaid,
    billingOverdueSince: clinic.billingOverdueSince,
    billingFirstDue: clinic.billingFirstDue ?? null,
    asaasSubscriptionId: clinic.asaasSubscriptionId,
    metodo: resumo?.method ?? null,
  })
  const podeAssinar = podeAssinarAgora({
    trialEndsAt: clinic.trialEndsAt, billingPaid: clinic.billingPaid, billingOverdueSince: clinic.billingOverdueSince,
    billingFirstDue: clinic.billingFirstDue ?? null, asaasSubscriptionId: clinic.asaasSubscriptionId,
  })

  // Valores: o servidor manda o que vale (preço congelado, promoção); sem resposta, cai no preço do plano.
  const entry = getPlanEntry(clinic.plan)
  const fullValue = resumo?.fullValue ?? (clinic.customMonthlyPrice && clinic.customMonthlyPrice > 0 ? clinic.customMonthlyPrice : entry.priceValue)
  const planLabel = resumo?.planLabel ?? (clinic.plan === 'avancado' ? 'Avançado' : entry.label)
  const promo = resumo?.promo === true
  const congelado = !promo && !!clinic.customMonthlyPrice && clinic.customMonthlyPrice > 0
  const firstDue = resumo?.firstDue ?? clinic.billingFirstDue ?? null
  const proxima = resumo?.nextDueDate ?? clinic.nextBillingDate ?? firstDue
  const proximoValor = clinic.billingPaid ? fullValue : (resumo?.firstValue ?? fullValue)

  async function postBilling(action: 'change_due_day' | 'anticipate' | 'switch_to_pix_boleto', extra: object = {}) {
    const res = await fetch('/api/asaas/billing-action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clinicId: clinic.id, action, ...extra }),
    })
    return res.json() as Promise<{ url?: string; ok?: boolean; error?: string; message?: string; nextDueDate?: string; invoiceUrl?: string | null }>
  }

  // Preço combinado (congelado) não entra na tabela de contratos: segue direto para o cartão.
  const precoCombinado = !!clinic.customMonthlyPrice && clinic.customMonthlyPrice > 0
  function handleSubscribe() {
    setActionError('')
    if (precoCombinado) { setPlanoCheckout(undefined); setCheckoutOpen(true) } else setEscolhaOpen(true)
  }
  function handleRegularizar() { setActionError(''); setPlanoCheckout(undefined); setCheckoutOpen(true) }

  async function handleAntecipar() {
    setBusy(true); setActionError(''); setOkMsg(''); setFaturaLink(null)
    try {
      const data = await postBilling('anticipate')
      if (data.url) setFaturaLink(data.url)
      else setActionError(data.error ?? 'Não foi possível abrir a fatura agora.')
    } catch { setActionError('Erro de conexão. Tente novamente.') } finally { setBusy(false) }
  }

  async function handleTrocarParaPix() {
    setBusy(true); setActionError(''); setOkMsg(''); setFaturaLink(null)
    try {
      const data = await postBilling('switch_to_pix_boleto')
      if (data.ok) {
        setConfirmaPix(false)
        setOkMsg('Pronto. A partir de agora você recebe a fatura por e-mail e WhatsApp, com Pix e boleto.')
        if (data.invoiceUrl) setFaturaLink(data.invoiceUrl)
        carregar()
      } else setActionError(data.error ?? 'Não foi possível trocar a forma de pagamento agora.')
    } catch { setActionError('Erro de conexão. Tente novamente.') } finally { setBusy(false) }
  }

  async function handleChangeDueDay() {
    const day = parseInt(dueDayInput, 10)
    if (isNaN(day) || day < 1 || day > 28) { setDueDayMsg({ ok: false, text: 'Escolha um dia entre 1 e 28.' }); return }
    setBusy(true); setDueDayMsg(null)
    try {
      const data = await postBilling('change_due_day', { day })
      if (data.ok) {
        setDueDayMsg({ ok: true, text: data.nextDueDate ? `Próximo vencimento: ${formatDiaBr(data.nextDueDate)}` : data.message ?? 'Dia de preferência salvo.' })
        setChangingDay(false); setDueDayInput('')
        carregar()
      } else setDueDayMsg({ ok: false, text: data.error ?? 'Erro ao alterar vencimento.' })
    } catch { setDueDayMsg({ ok: false, text: 'Erro de conexão. Tente novamente.' }) } finally { setBusy(false) }
  }

  const publicCatalog = Object.fromEntries(PUBLIC_PLANS.map(k => [k, PLAN_CATALOG[k]])) as Record<string, { label: string; price: string }>
  // 'avancado' some da grade de upgrade; só reaparece se a própria clínica ainda estiver nele.
  const planos: Record<string, { label: string; price: string }> = clinic.plan === 'avancado'
    ? { avancado: { label: 'Avançado', price: 'R$119,90/mês' }, ...publicCatalog }
    : clinic.plan && !(PUBLIC_PLANS as readonly string[]).includes(clinic.plan) && clinic.plan in PLAN_CATALOG
      ? { [clinic.plan]: PLAN_CATALOG[clinic.plan as keyof typeof PLAN_CATALOG], ...publicCatalog }
      : publicCatalog

  const marca = resumo?.card?.brand ? (normalizeCardBrand(resumo.card.brand) ? CARD_BRAND_LABELS[normalizeCardBrand(resumo.card.brand)!] : resumo.card.brand) : null

  return (
    <div className={styles.stack}>
      {checkoutOpen && <CheckoutCartaoModal plano={planoCheckout} onClose={() => { setCheckoutOpen(false); carregar() }} />}
      {pixOpen && <PixBoletoModal plano={planoCheckout} onClose={() => { setPixOpen(false); carregar() }} />}
      {escolhaOpen && (
        <AssinarEscolha
          clinic={clinic}
          onClose={() => setEscolhaOpen(false)}
          onCartao={plano => { setEscolhaOpen(false); setPlanoCheckout(plano); setCheckoutOpen(true) }}
          onPixBoleto={plano => { setEscolhaOpen(false); setPlanoCheckout(plano); setPixOpen(true) }}
          onContratoConcluido={() => { setEscolhaOpen(false); carregar() }}
        />
      )}
      {/* 1. Situação + fatura em aberto */}
      <section className={styles.card} aria-labelledby="pl-sit">
        <div className={styles.head}>
          <h2 id="pl-sit" className={styles.title}>Plano e faturamento</h2>
          <span className={`${styles.badge} ${TOM_CLS[situacao.tom]}`}>
            <Icon name={situacao.tom === 'bad' ? 'alert' : 'check'} size={12} /> {situacao.badge}
          </span>
        </div>
        <p className={styles.sub}>{situacao.frase}</p>
        {resumo?.openInvoice && (
          <div className={`${styles.invoice} ${resumo.openInvoice.overdue ? styles.invoiceBad : ''}`}>
            <div className={styles.invoiceTxt}>
              <strong>{resumo.openInvoice.overdue ? 'Fatura em atraso' : 'Fatura em aberto'}</strong>
              <span>
                {resumo.openInvoice.value != null ? `${formatBrl(resumo.openInvoice.value)}, ` : ''}vencimento {formatDiaBr(resumo.openInvoice.dueDate)}
              </span>
            </div>
            <a className={styles.btn} href={resumo.openInvoice.url} target="_blank" rel="noopener noreferrer">Pagar agora</a>
          </div>
        )}
      </section>

      {/* 2. Cobrança */}
      <section className={styles.card} aria-labelledby="pl-cob">
        <h2 id="pl-cob" className={styles.title}>Cobrança</h2>
        {loading && !resumo ? (
          <div aria-busy="true" aria-label="Carregando"><div className={styles.skel} style={{ width: '60%' }} /></div>
        ) : (
          <>
            {promo && resumo && (
              <p className={styles.promo}><Icon name="check" size={14} /> {avisoPromo(resumo.firstValue, resumo.fullValue)}</p>
            )}
            <dl className={styles.rows}>
              <div><dt>Plano</dt><dd>{planLabel}</dd></div>
              <div>
                <dt>Mensalidade</dt>
                <dd>{formatBrl(fullValue)}{congelado && <small>Preço garantido para a sua clínica</small>}</dd>
              </div>
              {firstDue && resumo?.hasSubscription && (
                <div><dt>Primeira cobrança</dt><dd>{formatBrl(resumo.firstValue)}<small>em {formatDiaBr(firstDue)}</small></dd></div>
              )}
              {proxima && (clinic.billingPaid || resumo?.hasSubscription) && !(proxima === firstDue && !clinic.billingPaid) && (
                <div><dt>Próxima cobrança</dt><dd>{formatBrl(proximoValor)}<small>em {formatDiaBr(proxima)}</small></dd></div>
              )}
              {!resumo?.hasSubscription && clinic.trialEndsAt && !clinic.billingPaid && (
                <div><dt>Fim do teste</dt><dd>{formatDiaBr(clinic.trialEndsAt.slice(0, 10))}</dd></div>
              )}
            </dl>
          </>
        )}
      </section>

      {/* 3. Forma de pagamento */}
      <section className={styles.card} aria-labelledby="pl-card">
        <h2 id="pl-card" className={styles.title}>Forma de pagamento</h2>
        {loading && !resumo ? (
          <div aria-busy="true"><div className={styles.skel} style={{ width: '40%' }} /></div>
        ) : loadError ? (
          <div className={styles.retry}>
            <p className={styles.msgErr}><Icon name="alert" size={13} /> Não foi possível carregar os dados da assinatura.</p>
            <button type="button" className={styles.btnGhost} onClick={() => { setLoading(true); setLoadError(false); carregar() }}>Tentar de novo</button>
          </div>
        ) : !resumo?.hasSubscription ? (
          <>
            <p className={styles.sub}>Nenhuma forma de pagamento cadastrada. Escolha como prefere pagar: cartão de crédito ou fatura por Pix e boleto.</p>
            {podeAssinar && (
              <div className={styles.actions}>
                <button type="button" className={styles.btn} onClick={handleSubscribe} disabled={busy}>Escolher prazo e assinar</button>
                <button type="button" className={styles.btnGhost} onClick={() => { setActionError(''); setPlanoCheckout(undefined); setPixOpen(true) }} disabled={busy}>Pagar por Pix ou boleto</button>
              </div>
            )}
          </>
        ) : resumo.method === 'pix_boleto' ? (
          <>
            <div className={styles.cardLine}>
              <span className={styles.cardChip}>Pix ou boleto</span>
            </div>
            <p className={styles.sub}>Todo mês você recebe a fatura por e-mail e WhatsApp, com Pix e boleto. O pagamento não é automático: pague até o vencimento para manter o acesso.</p>
            <div className={styles.actions}>
              <button type="button" className={styles.btnGhost} onClick={handleRegularizar} disabled={busy}>Pagar com cartão (cobrança automática)</button>
            </div>
          </>
        ) : (
          <>
            <div className={styles.cardLine}>
              {resumo.card
                ? <span className={styles.cardChip}>{marca ?? 'Cartão'} final {resumo.card.last4 ?? '----'}</span>
                : <span className={styles.cardChip}>Cartão de crédito</span>}
              <button type="button" className={styles.btnGhost} onClick={handleRegularizar} disabled={busy}>Trocar cartão</button>
            </div>
            {!resumo.card && (
              <p className={styles.sub}>
                {resumo.asaas === 'indisponivel'
                  ? 'Seu cartão está cadastrado, mas não conseguimos consultar os detalhes agora. Tente de novo em instantes.'
                  : 'Seu cartão está cadastrado.'}
              </p>
            )}
            {!confirmaPix ? (
              <button type="button" className={styles.link} onClick={() => { setConfirmaPix(true); setActionError(''); setOkMsg('') }}>Prefiro pagar por Pix ou boleto</button>
            ) : (
              <div className={styles.confirm} role="group" aria-label="Trocar para Pix ou boleto">
                <p className={styles.sub}>
                  Ao trocar, a cobrança deixa de ser automática no cartão. A cada mês você recebe a fatura por e-mail e WhatsApp, com Pix e boleto, e precisa pagar até o vencimento. Quer continuar?
                </p>
                <div className={styles.actions}>
                  <button type="button" className={styles.btn} onClick={handleTrocarParaPix} disabled={busy}>{busy ? 'Trocando...' : 'Trocar para Pix ou boleto'}</button>
                  <button type="button" className={styles.btnGhost} onClick={() => setConfirmaPix(false)} disabled={busy}>Manter cartão</button>
                </div>
              </div>
            )}
          </>
        )}
        {okMsg && <p className={styles.msgOk}><Icon name="check" size={13} /> {okMsg}</p>}
        {faturaLink && <a className={styles.btnGhost} href={faturaLink} target="_blank" rel="noopener noreferrer">Abrir a fatura</a>}
        {actionError && <p className={styles.msgErr}><Icon name="alert" size={13} /> {actionError}</p>}
      </section>

      {/* 4. Gerenciar */}
      {(resumo?.hasSubscription || !!clinic.billingOverdueSince) && (
        <section className={styles.card} aria-labelledby="pl-acoes">
          <h2 id="pl-acoes" className={styles.title}>Gerenciar</h2>
          <ul className={styles.acoes}>
            {!!clinic.billingOverdueSince && (
              <li className={styles.acao}>
                <div className={styles.acaoTxt}><strong>Regularizar pagamento</strong><span>Pague a fatura em atraso para manter o acesso.</span></div>
                <button type="button" className={styles.btn} onClick={handleRegularizar} disabled={busy}>Pagar com cartão</button>
              </li>
            )}
            {resumo?.hasSubscription && (
              <li className={styles.acao}>
                <div className={styles.acaoTxt}><strong>Antecipar pagamento</strong><span>Pague a próxima fatura agora, sem esperar o vencimento.</span></div>
                <button type="button" className={styles.btnGhost} onClick={handleAntecipar} disabled={busy}>{busy ? 'Abrindo...' : 'Ver fatura'}</button>
              </li>
            )}
            {clinic.billingPaid && resumo?.hasSubscription && (
              <li className={styles.acao}>
                <div className={styles.acaoTxt}><strong>Dia do vencimento</strong><span>Escolha o melhor dia do mês (1 a 28) para a cobrança.</span></div>
                {!changingDay && <button type="button" className={styles.btnGhost} onClick={() => { setChangingDay(true); setDueDayMsg(null) }}>Mudar dia</button>}
              </li>
            )}
          </ul>
          {changingDay && (
            <div className={styles.dayRow}>
              <span className={styles.sub}>Novo dia de vencimento (1–28):</span>
              <IntegerInput min={1} max={28} value={dueDayInput} onChange={setDueDayInput} className={styles.dayInput} placeholder="15" />
              <button type="button" className={styles.btn} onClick={handleChangeDueDay} disabled={busy}>{busy ? 'Salvando...' : 'Confirmar'}</button>
              <button type="button" className={styles.link} onClick={() => { setChangingDay(false); setDueDayInput(''); setDueDayMsg(null) }}>Cancelar</button>
            </div>
          )}
          {dueDayMsg && (
            <p className={dueDayMsg.ok ? styles.msgOk : styles.msgErr}>
              <Icon name={dueDayMsg.ok ? 'check' : 'alert'} size={13} /> {dueDayMsg.text}
            </p>
          )}
        </section>
      )}

      {/* 5. Histórico */}
      <section className={styles.card} aria-labelledby="pl-hist">
        <h2 id="pl-hist" className={styles.title}>Histórico de cobranças</h2>
        {loading && !resumo ? (
          <div aria-busy="true"><div className={styles.skel} style={{ width: '70%' }} /></div>
        ) : resumo && resumo.payments.length > 0 ? (
          <ul className={styles.list}>
            {resumo.payments.map(p => {
              const s = SITUACAO_TXT[p.situacao]
              return (
                <li key={p.dueDate} className={styles.item}>
                  <span className={styles.itemDate}>Vencimento {formatDiaBr(p.dueDate)}</span>
                  <span className={styles.itemVal}>{formatBrl(p.value)}</span>
                  <span className={styles.itemNote}>
                    {p.paidAt ? `Paga em ${formatDiaBr(p.paidAt)}` : p.url ? <a className={styles.itemLink} href={p.url} target="_blank" rel="noopener noreferrer">Pagar esta fatura</a> : ' '}
                  </span>
                  <span className={`${styles.badge} ${s.cls} ${styles.itemTag}`}>{s.txt}</span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className={styles.sub}>
            {resumo?.asaas === 'indisponivel'
              ? 'Não conseguimos consultar o histórico agora. Tente de novo em instantes.'
              : resumo?.hasSubscription
                ? `Ainda não há cobranças. A primeira será${firstDue ? ` em ${formatDiaBr(firstDue)}` : ' na data combinada'}.`
                : 'Ainda não há cobranças.'}
          </p>
        )}
      </section>

      {/* 6. Trocar de plano */}
      <section className={styles.card} aria-labelledby="pl-up">
        <h2 id="pl-up" className={styles.title}>Trocar de plano</h2>
        {!showUpgrade ? (
          <div className={styles.actions}>
            <button type="button" className={styles.btnGhost} onClick={() => setShowUpgrade(true)}>Ver planos</button>
          </div>
        ) : (
          <>
            <p className={styles.sub}>Selecione o plano desejado e entraremos em contato:</p>
            <div className={styles.plans}>
              {Object.entries(planos).map(([slug, info]) => {
                const atual = slug === (clinic.plan ?? 'essencial')
                const msg = `Olá! Gostaria de fazer upgrade do meu plano para *${info.label}* (${info.price}). Minha clínica é *${clinic.name}*.`
                return (
                  <a
                    key={slug}
                    className={`${styles.planOpt} ${atual ? styles.planOptCur : ''}`}
                    href={atual ? undefined : `https://wa.me/5588920020570?text=${encodeURIComponent(msg)}`}
                    target="_blank" rel="noopener noreferrer"
                    onClick={atual ? e => e.preventDefault() : undefined}
                    aria-current={atual ? 'true' : undefined}
                  >
                    <span className={styles.planName}>{info.label}{atual && <Icon name="check" size={12} />}</span>
                    <span className={styles.planPrice}>{info.price}</span>
                    {!atual && <span className={styles.planCta}>Solicitar via WhatsApp <Icon name="chevronRight" size={11} /></span>}
                  </a>
                )
              })}
            </div>
            <button type="button" className={styles.link} onClick={() => setShowUpgrade(false)}>Fechar</button>
          </>
        )}
      </section>
    </div>
  )
}
