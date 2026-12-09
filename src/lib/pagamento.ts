import { supabase } from '@/lib/supabase'
import { formatCurrency } from '@/lib/utils'

/** Formas de pagamento aceitas na recepção. 'misto' só existe no banco, quando o pagamento foi dividido. */
export const PAYMENT_METHODS = [
  { value: 'pix', label: 'PIX' },
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'cartao_credito', label: 'Cartão de crédito' },
  { value: 'cartao_debito', label: 'Cartão de débito' },
] as const

export interface PaymentPart { method: string; amount: number }

export function paymentLabel(method: string | null | undefined): string {
  if (!method) return ''
  if (method === 'misto') return 'Misto'
  return PAYMENT_METHODS.find(m => m.value === method)?.label ?? method
}

/** "PIX R$ 100,00 + Dinheiro R$ 50,00" (uma forma só: "PIX"). */
export function formatPaymentParts(parts: PaymentPart[]): string {
  const valid = parts.filter(p => p.method)
  if (valid.length === 0) return ''
  if (valid.length === 1) return paymentLabel(valid[0].method)
  return valid.map(p => `${paymentLabel(p.method)} ${formatCurrency(p.amount)}`).join(' + ')
}

/** Nome curto para a coluna "Forma de pagamento" do Financeiro: "Misto (PIX + Dinheiro)". */
export function paymentMethodSummary(method: string | null | undefined, parts: PaymentPart[] | null | undefined): string {
  if (!method) return ''
  if (method === 'misto' && parts && parts.length > 0) return `Misto (${parts.map(p => paymentLabel(p.method)).join(' + ')})`
  return paymentLabel(method)
}

/**
 * Valor por forma de pagamento de um lançamento: pagamento simples = uma forma com o valor todo; misto = as partes.
 * Sem forma de pagamento definida devolve lista vazia.
 */
export function recordPaymentParts(rec: { total_amount: number | null; payment_method: string | null; payment_parts?: PaymentPart[] | null }): PaymentPart[] {
  if (!rec.payment_method) return []
  if (rec.payment_method === 'misto') return (rec.payment_parts ?? []).filter(p => p && p.method && Number(p.amount) > 0).map(p => ({ method: p.method, amount: Number(p.amount) }))
  return [{ method: rec.payment_method, amount: Number(rec.total_amount ?? 0) }]
}

/** Ajusta as partes de um pagamento dividido a um novo total, mantendo a proporção (a última leva a sobra de centavos). */
export function scaleParts(parts: PaymentPart[] | null | undefined, newTotal: number): PaymentPart[] | null {
  const valid = (parts ?? []).filter(p => p && p.method && Number(p.amount) > 0).map(p => ({ method: p.method, amount: Number(p.amount) }))
  if (valid.length === 0) return null
  const old = valid.reduce((s, p) => s + p.amount, 0)
  if (Math.abs(old - newTotal) < 0.005) return valid
  let acc = 0
  return valid.map((p, i) => {
    const amount = i === valid.length - 1 ? Math.round((newTotal - acc) * 100) / 100 : Math.round((p.amount / old) * newTotal * 100) / 100
    acc += amount
    return { method: p.method, amount }
  })
}

export interface PaymentSummary { appointment_id: string; total: number; paid: boolean; parts: PaymentPart[] }

/** Situação do pagamento dos agendamentos (a recepção não lê o Financeiro, por isso passa por função do banco). */
export async function fetchPaymentSummary(ids: string[]): Promise<Record<string, PaymentSummary>> {
  if (ids.length === 0) return {}
  const { data, error } = await supabase.rpc('get_appointment_payment_summary', { p_appointment_ids: ids.slice(0, 500) })
  if (error || !Array.isArray(data)) return {}
  const out: Record<string, PaymentSummary> = {}
  for (const r of data as { appointment_id: string; total: number | string; paid: boolean; parts: PaymentPart[] | null }[]) {
    out[r.appointment_id] = {
      appointment_id: r.appointment_id,
      total: Number(r.total),
      paid: !!r.paid,
      parts: (r.parts ?? []).map(p => ({ method: p.method, amount: Number(p.amount) })),
    }
  }
  return out
}

/** Grava o recebimento (valor + formas). Devolve a mensagem de erro, se houver. */
export async function receivePayment(appointmentId: string, total: number, parts: PaymentPart[]): Promise<string | null> {
  const { error } = await supabase.rpc('receive_appointment_payment', {
    p_appointment_id: appointmentId,
    p_total: Math.round(total * 100) / 100,
    p_parts: parts.map(p => ({ method: p.method, amount: Math.round(p.amount * 100) / 100 })),
  })
  return error ? error.message : null
}
