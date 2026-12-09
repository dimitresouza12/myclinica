// Peças compartilhadas pelas rotas de assinatura do Asaas (cartão e Pix/boleto). SÓ NO SERVIDOR.

import { createHash } from 'node:crypto'
import { getAdminClient } from '@/lib/supabaseAdmin'
import { motivoDoErro } from '@/lib/nutri/erros'
import type { Termo } from '@/lib/termoAssinatura'

const IP_RE = /^[0-9a-fA-F:.]{3,45}$/

// IP do cliente: o cabeçalho do Cloudflare primeiro, depois x-real-ip, e por último o ÚLTIMO item de x-forwarded-for
// (o primeiro item é escrito pelo próprio cliente e pode ser forjado; o último foi acrescentado pelo nosso proxy).
export function clientIp(req: Request): string | null {
  const lastForwarded = req.headers.get('x-forwarded-for')?.split(',').map(x => x.trim()).filter(Boolean).pop()
  const candidates = [req.headers.get('cf-connecting-ip')?.trim(), req.headers.get('x-real-ip')?.trim(), lastForwarded]
  for (const c of candidates) if (c && IP_RE.test(c)) return c
  // Em desenvolvimento local não há proxy na frente; em produção sem IP real não há prova de aceite confiável.
  return process.env.NODE_ENV === 'production' ? null : '127.0.0.1'
}

// Falha fechada: fora de produção só roda contra o sandbox do Asaas, nunca contra a conta real por engano.
export function ambienteAsaasPermitido(): boolean {
  return process.env.NODE_ENV === 'production' || (process.env.ASAAS_ENV ?? '').trim().toLowerCase() === 'sandbox'
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export interface AceiteInput {
  clinicId: string
  userId: string
  ip: string
  userAgent: string | null
  termo: Termo
  planoLabel: string
  valorCheio: number
  firstValue: number
  firstDueDate: string
  promo: boolean
  subscriptionId: string
  /** Forma de pagamento do aceite (vai no registro). */
  metodo: 'cartao' | 'pix_boleto'
}

// Prova do aceite do termo: uma linha em audit_logs (as clínicas só leem; INSERT só pelo service role aqui). O texto do
// termo é remontado pelo servidor com os valores que ELE calculou e o sha256 dele vai junto, com versão, IP e navegador.
// Falha aqui não derruba o cadastro: a assinatura já existe no Asaas e cancelá-la por causa do log seria pior.
export async function registrarAceite(tag: string, db: ReturnType<typeof getAdminClient>, p: AceiteInput) {
  try {
    const { error } = await db.from('audit_logs').insert({
      clinic_id: p.clinicId,
      user_id: p.userId,
      action: 'billing.terms_accepted',
      module: 'billing',
      resource_id: p.clinicId,
      ip_address: p.ip,
      user_agent: p.userAgent ? p.userAgent.slice(0, 300) : null,
      details: {
        terms_version: p.termo.versao,
        terms_sha256: createHash('sha256').update(p.termo.texto, 'utf8').digest('hex'),
        accepted_at: new Date().toISOString(),
        plan: p.planoLabel,
        first_value: p.firstValue,
        full_value: p.valorCheio,
        first_due: p.firstDueDate,
        promo: p.promo,
        subscription_id: p.subscriptionId,
        payment_method: p.metodo,
      },
    })
    if (error) console.error(tag, 'ATENCAO aceite nao gravado', p.clinicId, error.code ?? '', motivoDoErro(error))
  } catch (e) {
    console.error(tag, 'ATENCAO aceite nao gravado', p.clinicId, e instanceof Error ? e.message.slice(0, 120) : '')
  }
}
