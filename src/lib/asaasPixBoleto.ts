// Assinatura mensal por Pix/boleto no Asaas (billingType UNDEFINED: o cliente escolhe Pix, boleto ou cartão na fatura).
// Sem acesso a banco: recebe a AsaasApi por parâmetro (os testes usam um mock) e quem chama decide onde guardar os ids.
//
// externalReference é o id da clínica: o webhook acha a clínica por ele, e as cobranças da assinatura o herdam.
// A assinatura NÃO tem endDate (sem fim).

import type { AsaasApi } from '@/lib/asaas'

export interface UndefinedSubscriptionInput {
  customerId: string
  clinicId: string
  /** Valor da PRIMEIRA cobrança (já com a promoção, se houver). */
  value: number
  /** AAAA-MM-DD da primeira cobrança. */
  firstDueDate: string
  description: string
}

/** Cria a assinatura mensal sem forma fixa (Pix/boleto/cartão na fatura). Lança em falha do Asaas. */
export async function createUndefinedSubscription(api: AsaasApi, i: UndefinedSubscriptionInput): Promise<{ id: string }> {
  const created = await api.post<{ id?: string }>('/subscriptions', {
    customer: i.customerId,
    billingType: 'UNDEFINED',
    value: i.value,
    nextDueDate: i.firstDueDate,
    cycle: 'MONTHLY',
    description: i.description,
    externalReference: i.clinicId,
  })
  if (!created?.id) throw new Error('Asaas não devolveu o id da assinatura')
  return { id: created.id }
}

/**
 * Passa uma assinatura existente para Pix/boleto (UNDEFINED). As cobranças pendentes acompanham (updatePendingPayments),
 * então a próxima fatura já sai com Pix e boleto. A mudança vale também para as cobranças geradas daqui para frente.
 */
export async function switchSubscriptionToPixBoleto(api: AsaasApi, subscriptionId: string): Promise<void> {
  await api.put(`/subscriptions/${encodeURIComponent(subscriptionId)}`, { billingType: 'UNDEFINED', updatePendingPayments: true })
}

interface AsaasPaymentRow { id?: string; status?: string; dueDate?: string; invoiceUrl?: string | null; bankSlipUrl?: string | null; value?: number }

export interface OpenInvoice {
  id: string
  dueDate: string
  value: number | null
  overdue: boolean
  url: string
}

const HTTPS_RE = /^https:\/\//

/**
 * Fatura em aberto mais urgente da assinatura: a vencida mais antiga, senão a pendente mais próxima. O link é o da
 * fatura hospedada no Asaas (Pix, boleto e cartão na mesma página). Null se não há nada em aberto ou o Asaas não respondeu.
 */
export async function openInvoiceOf(api: AsaasApi, subscriptionId: string): Promise<OpenInvoice | null> {
  let rows: AsaasPaymentRow[]
  try {
    const res = await api.get<{ data?: AsaasPaymentRow[] }>(`/subscriptions/${encodeURIComponent(subscriptionId)}/payments?limit=12`)
    rows = res?.data ?? []
  } catch {
    return null
  }
  const open = rows
    .filter(r => r?.id && (r.status === 'PENDING' || r.status === 'OVERDUE') && typeof r.dueDate === 'string')
    .map(r => ({ r, url: r.invoiceUrl || r.bankSlipUrl || '' }))
    .filter(x => HTTPS_RE.test(x.url))
  if (open.length === 0) return null
  const vencidas = open.filter(x => x.r.status === 'OVERDUE').sort((a, b) => (a.r.dueDate! < b.r.dueDate! ? -1 : 1))
  const pendentes = open.filter(x => x.r.status === 'PENDING').sort((a, b) => (a.r.dueDate! < b.r.dueDate! ? -1 : 1))
  const pick = vencidas[0] ?? pendentes[0]
  return {
    id: pick.r.id!,
    dueDate: pick.r.dueDate!,
    value: typeof pick.r.value === 'number' ? pick.r.value : null,
    overdue: pick.r.status === 'OVERDUE',
    url: pick.url,
  }
}
