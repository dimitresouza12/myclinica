// Validação estrita (servidor) do corpo de POST /api/asaas/assinatura-pix-boleto. Pura e sem log.
// As mensagens dizem QUAL campo falhou, nunca devolvem o valor digitado.

import { isValidCnpj, isValidCpf } from '@/lib/cartaoCheckout'
import { isSellablePlan, type SellablePlan } from '@/lib/planCatalog'
import { TERMO_VERSAO_PIX_BOLETO } from '@/lib/termoAssinatura'
import { isValidBrPhone, normalizeBrPhone } from '@/lib/whatsapp/phone'

export interface TitularPixBoleto {
  name: string
  email: string
  /** CPF ou CNPJ, só dígitos. */
  cpfCnpj: string
  /** Telefone com DDD, só dígitos. */
  phone: string
}

export interface AssinaturaPixBoletoInput {
  clinicId: string
  plan: SellablePlan
  /** Valor cheio mensal que a tela mostrou ao cliente; a rota recusa se o servidor calcular outro. */
  expectedFullValue: number
  holder: TitularPixBoleto
}

export type ValidacaoPixBoleto = { ok: true; value: AssinaturaPixBoletoInput } | { ok: false; error: string }

const fail = (error: string): ValidacaoPixBoleto => ({ ok: false, error })
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t.length > 0 && t.length <= max ? t : null
}
const digitsOnly = (v: unknown): string => (typeof v === 'string' ? v.replace(/\D/g, '') : '')
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validarAssinaturaPixBoleto(body: unknown): ValidacaoPixBoleto {
  if (!isObj(body)) return fail('Corpo inválido.')
  const clinicId = text(body.clinicId, 64)
  if (!clinicId) return fail('clinicId obrigatório.')
  if (body.termsAccepted !== true) return fail('É preciso aceitar os termos para continuar.')
  if (body.termsVersion !== TERMO_VERSAO_PIX_BOLETO) return fail('Os termos foram atualizados. Recarregue a página e leia de novo antes de aceitar.')
  const plan = body.plan
  if (typeof plan !== 'string' || !isSellablePlan(plan)) return fail('Plano inválido.')
  const expectedFullValue = body.expectedFullValue
  if (typeof expectedFullValue !== 'number' || !Number.isFinite(expectedFullValue) || expectedFullValue <= 0 || expectedFullValue > 100000) {
    return fail('Valor da assinatura ausente ou inválido.')
  }

  if (!isObj(body.holder)) return fail('Dados do titular ausentes.')
  const h = body.holder
  const name = text(h.name, 100)
  if (!name) return fail('Nome do titular inválido.')
  const email = text(h.email, 120)
  if (!email || !EMAIL_RE.test(email)) return fail('E-mail do titular inválido.')
  const cpfCnpj = digitsOnly(h.cpfCnpj)
  if (!(cpfCnpj.length === 11 ? isValidCpf(cpfCnpj) : cpfCnpj.length === 14 ? isValidCnpj(cpfCnpj) : false)) {
    return fail('CPF ou CNPJ do titular inválido.')
  }
  const phone = normalizeBrPhone(typeof h.phone === 'string' ? h.phone : '')
  if (!phone || !isValidBrPhone(phone)) return fail('Telefone do titular inválido.')

  return { ok: true, value: { clinicId, plan, expectedFullValue, holder: { name, email, cpfCnpj, phone } } }
}
