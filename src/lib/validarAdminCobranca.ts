// Validação do corpo das rotas de cobrança manual do superadmin. Pura e sem log.

import { isValidCnpj, isValidCpf } from '@/lib/cartaoCheckout'
import { isValidBrPhone, normalizeBrPhone } from '@/lib/whatsapp/phone'

const DIA_RE = /^\d{4}-\d{2}-\d{2}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t.length > 0 && t.length <= max ? t : null
}

function diaValido(v: unknown): v is string {
  if (typeof v !== 'string' || !DIA_RE.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

type Res<T> = { ok: true; value: T } | { ok: false; error: string }

export interface PagoPorForaInput { clinicId: string; paidUntil: string; note: string | null }

/** "Registrar pago por fora até DD/MM": a data tem de ser de hoje até 400 dias à frente. */
export function validarPagoPorFora(body: unknown, hoje: string): Res<PagoPorForaInput> {
  if (!isObj(body)) return { ok: false, error: 'Corpo inválido.' }
  const clinicId = text(body.clinicId, 64)
  if (!clinicId) return { ok: false, error: 'clinicId obrigatório.' }
  if (!diaValido(body.paidUntil)) return { ok: false, error: 'Informe a data até quando está pago.' }
  if (body.paidUntil < hoje) return { ok: false, error: 'A data até quando está pago não pode estar no passado.' }
  if (body.paidUntil > addDays(hoje, 400)) return { ok: false, error: 'A data está longe demais (máximo de 400 dias).' }
  const note = body.note == null || body.note === '' ? null : text(body.note, 200)
  if (body.note != null && body.note !== '' && !note) return { ok: false, error: 'Observação muito longa (máximo de 200 caracteres).' }
  return { ok: true, value: { clinicId, paidUntil: body.paidUntil, note } }
}

export interface AssinaturaAdminInput {
  clinicId: string
  firstDueDate: string
  /** Valor mensal; null usa o valor do plano da clínica (preço congelado ou tabela). */
  value: number | null
  holder: { name: string; email: string; cpfCnpj: string; phone: string } | null
}

/** "Criar assinatura Pix/boleto": data da 1ª cobrança de hoje a 400 dias; titular opcional se já existe cliente no Asaas. */
export function validarAssinaturaAdmin(body: unknown, hoje: string): Res<AssinaturaAdminInput> {
  if (!isObj(body)) return { ok: false, error: 'Corpo inválido.' }
  const clinicId = text(body.clinicId, 64)
  if (!clinicId) return { ok: false, error: 'clinicId obrigatório.' }
  if (!diaValido(body.firstDueDate)) return { ok: false, error: 'Informe a data da primeira cobrança.' }
  if (body.firstDueDate < hoje) return { ok: false, error: 'A primeira cobrança não pode ser no passado.' }
  if (body.firstDueDate > addDays(hoje, 400)) return { ok: false, error: 'A data está longe demais (máximo de 400 dias).' }

  let value: number | null = null
  if (body.value != null && body.value !== '') {
    if (typeof body.value !== 'number' || !Number.isFinite(body.value) || body.value <= 0 || body.value > 100000) {
      return { ok: false, error: 'Valor inválido.' }
    }
    value = Math.round(body.value * 100) / 100
  }

  let holder: AssinaturaAdminInput['holder'] = null
  if (body.holder != null) {
    if (!isObj(body.holder)) return { ok: false, error: 'Dados do titular inválidos.' }
    const h = body.holder
    const name = text(h.name, 100)
    if (!name) return { ok: false, error: 'Nome do titular inválido.' }
    const email = text(h.email, 120)
    if (!email || !EMAIL_RE.test(email)) return { ok: false, error: 'E-mail do titular inválido.' }
    const cpfCnpj = typeof h.cpfCnpj === 'string' ? h.cpfCnpj.replace(/\D/g, '') : ''
    if (!(cpfCnpj.length === 11 ? isValidCpf(cpfCnpj) : cpfCnpj.length === 14 ? isValidCnpj(cpfCnpj) : false)) {
      return { ok: false, error: 'CPF ou CNPJ do titular inválido.' }
    }
    const phone = typeof h.phone === 'string' ? normalizeBrPhone(h.phone) : ''
    if (!phone || !isValidBrPhone(phone)) return { ok: false, error: 'Telefone do titular inválido.' }
    holder = { name, email, cpfCnpj, phone }
  }
  return { ok: true, value: { clinicId, firstDueDate: body.firstDueDate, value, holder } }
}
