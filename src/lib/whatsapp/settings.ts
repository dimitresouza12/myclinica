// Configuração da confirmação automática (tabela clinic_whatsapp). Funções puras:
// a mesma validação roda no servidor (rota PUT) e serve de referência para a tela.

import type { ConfirmMode, LateBookingPolicy } from './window'

export interface WhatsAppSettings {
  /** Confirmação da consulta (pede SIM/NÃO). */
  confirmEnabled: boolean
  /** Quando a confirmação sai: véspera ou no dia. ('ambos' é legado: vira véspera + lembrete ligado.) */
  confirmMode: ConfirmMode
  /** Lembrete da consulta, no dia, às `lembreteSendTime`. Independe da confirmação. */
  lembreteEnabled: boolean
  lembreteTemplate: string
  /** Mensagem de aniversário do paciente. */
  aniversarioEnabled: boolean
  aniversarioSendTime: string  // 'HH:MM', dentro do horário permitido
  aniversarioTemplate: string
  vesperaSendTime: string      // 'HH:MM', confirmação na véspera
  noDiaSendTime: string        // 'HH:MM', confirmação no dia da consulta
  lembreteSendTime: string     // 'HH:MM', lembrete no dia da consulta
  windowStart: string          // 'HH:MM'
  windowEnd: string            // 'HH:MM'
  lateBookingPolicy: LateBookingPolicy
  timezone: string
  messageTemplate: string
  replyYesText: string
  replyNoText: string
}

export const DEFAULT_MESSAGE_TEMPLATE =
  'Olá, {paciente}! Sua consulta na {clinica} está marcada para {data} às {hora}{com_profissional}.'

export const DEFAULT_LEMBRETE_TEMPLATE =
  'Olá, {paciente}! Lembrete: sua consulta na {clinica} é {data} às {hora}{com_profissional}.'

export const DEFAULT_ANIVERSARIO_TEMPLATE =
  'Parabéns, {paciente}! A equipe da {clinica} deseja a você um dia muito feliz e com muita saúde.'

export const DEFAULT_SETTINGS: WhatsAppSettings = {
  confirmEnabled: false,
  confirmMode: 'vespera',
  lembreteEnabled: false,
  lembreteTemplate: DEFAULT_LEMBRETE_TEMPLATE,
  aniversarioEnabled: false,
  aniversarioSendTime: '09:00',
  aniversarioTemplate: DEFAULT_ANIVERSARIO_TEMPLATE,
  vesperaSendTime: '18:00',
  noDiaSendTime: '08:00',
  lembreteSendTime: '08:00',
  windowStart: '08:00',
  windowEnd: '20:00',
  lateBookingPolicy: 'enviar_agora',
  timezone: 'America/Sao_Paulo',
  messageTemplate: DEFAULT_MESSAGE_TEMPLATE,
  replyYesText: 'Consulta confirmada! Até lá.',
  replyNoText: 'Certo, a recepção vai entrar em contato para remarcar.',
}

/** Variáveis que o texto da mensagem aceita (ver message.ts). */
export const KNOWN_VARS = ['paciente', 'clinica', 'data', 'hora', 'profissional', 'com_profissional'] as const

/** Variáveis do texto de aniversário (não há consulta, então sem data, hora nem profissional). */
export const BIRTHDAY_VARS = ['paciente', 'clinica'] as const

export const MAX_TEMPLATE = 500
export const MAX_REPLY = 300

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const MODES: ConfirmMode[] = ['vespera', 'no_dia', 'ambos']
const POLICIES: LateBookingPolicy[] = ['enviar_agora', 'nao_enviar']

export type ValidateResult = { ok: true; value: WhatsAppSettings } | { ok: false; error: string }

function validTimezone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true } catch { return false }
}

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/

function cleanText(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.replace(/\r\n/g, '\n').trim()
  return t && !CONTROL_CHARS.test(t) ? t : null
}

export function unknownVariables(template: string, known: readonly string[] = KNOWN_VARS): string[] {
  const found = new Set<string>()
  for (const m of template.matchAll(/\{(\w+)\}/g)) {
    if (!known.includes(m[1])) found.add(m[1])
  }
  return [...found]
}

/** Texto de mensagem: obrigatório, até MAX_TEMPLATE, só com variáveis conhecidas. */
function checkTemplate(raw: unknown, label: string, known: readonly string[]): { ok: true; value: string } | { ok: false; error: string } {
  const t = cleanText(raw)
  if (!t) return { ok: false, error: `Escreva o texto ${label}.` }
  if (t.length > MAX_TEMPLATE) return { ok: false, error: `O texto ${label} pode ter até ${MAX_TEMPLATE} caracteres.` }
  const unknown = unknownVariables(t, known)
  if (unknown.length > 0) {
    return { ok: false, error: `O texto ${label} usa uma variável que não existe: {${unknown[0]}}. Use só ${known.map(v => `{${v}}`).join(', ')}.` }
  }
  return { ok: true, value: t }
}

export function validateSettings(raw: unknown): ValidateResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const fail = (error: string): ValidateResult => ({ ok: false, error })

  if (typeof r.confirmEnabled !== 'boolean') return fail('Informe se a confirmação automática fica ligada.')
  if (typeof r.lembreteEnabled !== 'boolean') return fail('Informe se o lembrete fica ligado.')
  if (typeof r.aniversarioEnabled !== 'boolean') return fail('Informe se a mensagem de aniversário fica ligada.')
  if (!MODES.includes(r.confirmMode as ConfirmMode)) return fail('Escolha quando enviar a confirmação.')
  if (!POLICIES.includes(r.lateBookingPolicy as LateBookingPolicy)) return fail('Escolha o que fazer com consulta marcada em cima da hora.')

  // 'ambos' (versão antiga da tela) = confirmação na véspera + lembrete no dia
  const legacyBoth = r.confirmMode === 'ambos'
  const confirmMode: ConfirmMode = legacyBoth ? 'vespera' : (r.confirmMode as ConfirmMode)
  const lembreteEnabled = r.lembreteEnabled || (legacyBoth && r.confirmEnabled === true)
  if (r.confirmEnabled && lembreteEnabled && confirmMode === 'no_dia') {
    return fail('Com o lembrete ligado, a confirmação precisa sair na véspera. No dia, o paciente receberia as duas mensagens na mesma hora.')
  }

  for (const [key, label] of [
    ['vesperaSendTime', 'horário da véspera'], ['noDiaSendTime', 'horário da confirmação no dia'],
    ['lembreteSendTime', 'horário do lembrete'], ['windowStart', 'início do horário de envio'],
    ['windowEnd', 'fim do horário de envio'], ['aniversarioSendTime', 'horário da mensagem de aniversário'],
  ] as const) {
    if (typeof r[key] !== 'string' || !HHMM.test(r[key] as string)) return fail(`O ${label} precisa estar no formato HH:MM.`)
  }
  const windowStart = r.windowStart as string
  const windowEnd = r.windowEnd as string
  if (windowStart >= windowEnd) return fail('O início do horário de envio precisa ser antes do fim.')

  // Os horários escolhidos precisam caber no horário permitido (seção Avançado da tela)
  const vesperaSendTime = r.vesperaSendTime as string
  const noDiaSendTime = r.noDiaSendTime as string
  const lembreteSendTime = r.lembreteSendTime as string
  const aniversarioSendTime = r.aniversarioSendTime as string
  const inWindow = (t: string) => t >= windowStart && t <= windowEnd
  const outside = (what: string) => fail(`O horário ${what} precisa estar dentro do horário permitido para envio (${windowStart} às ${windowEnd}). Escolha outra hora ou ajuste o horário em Avançado.`)
  if (r.confirmEnabled && confirmMode === 'vespera' && !inWindow(vesperaSendTime)) return outside('da confirmação')
  if (r.confirmEnabled && confirmMode === 'no_dia' && !inWindow(noDiaSendTime)) return outside('da confirmação')
  if (lembreteEnabled && !inWindow(lembreteSendTime)) return outside('do lembrete')
  if (r.aniversarioEnabled && !inWindow(aniversarioSendTime)) return outside('da mensagem de aniversário')

  const timezone = typeof r.timezone === 'string' ? r.timezone : ''
  if (!validTimezone(timezone)) return fail('Fuso horário inválido.')

  const messageTemplate = checkTemplate(r.messageTemplate, 'da confirmação', KNOWN_VARS)
  if (!messageTemplate.ok) return fail(messageTemplate.error)
  const lembreteTemplate = checkTemplate(r.lembreteTemplate, 'do lembrete', KNOWN_VARS)
  if (!lembreteTemplate.ok) return fail(lembreteTemplate.error)
  const aniversarioTemplate = checkTemplate(r.aniversarioTemplate, 'do aniversário', BIRTHDAY_VARS)
  if (!aniversarioTemplate.ok) return fail(aniversarioTemplate.error)

  const replyYesText = cleanText(r.replyYesText)
  const replyNoText = cleanText(r.replyNoText)
  if (!replyYesText || !replyNoText) return fail('Escreva as duas respostas automáticas (sim e não).')
  if (replyYesText.length > MAX_REPLY || replyNoText.length > MAX_REPLY) {
    return fail(`As respostas automáticas podem ter até ${MAX_REPLY} caracteres.`)
  }

  return {
    ok: true,
    value: {
      confirmEnabled: r.confirmEnabled,
      confirmMode,
      lembreteEnabled,
      lembreteTemplate: lembreteTemplate.value,
      aniversarioEnabled: r.aniversarioEnabled,
      aniversarioSendTime,
      aniversarioTemplate: aniversarioTemplate.value,
      vesperaSendTime,
      noDiaSendTime,
      lembreteSendTime,
      windowStart,
      windowEnd,
      lateBookingPolicy: r.lateBookingPolicy as LateBookingPolicy,
      timezone,
      messageTemplate: messageTemplate.value,
      replyYesText,
      replyNoText,
    },
  }
}

// ── tabela ⇄ objeto ─────────────────────────────────────────────────────────

export interface SettingsRow {
  confirm_enabled: boolean
  confirm_mode: ConfirmMode
  lembrete_enabled: boolean
  lembrete_template: string
  aniversario_enabled: boolean
  aniversario_send_time: string
  aniversario_template: string
  vespera_send_time: string
  no_dia_send_time: string
  lembrete_send_time: string
  send_window_start: string
  send_window_end: string
  late_booking_policy: LateBookingPolicy
  timezone: string
  message_template: string
  reply_yes_text: string
  reply_no_text: string
}

const hhmm = (t: string) => t.slice(0, 5)

export function rowToSettings(r: SettingsRow): WhatsAppSettings {
  return {
    confirmEnabled: r.confirm_enabled,
    // 'ambos' antigo (linha ainda não migrada) já é lido como véspera + lembrete
    confirmMode: r.confirm_mode === 'ambos' ? 'vespera' : r.confirm_mode,
    lembreteEnabled: r.lembrete_enabled || (r.confirm_mode === 'ambos' && r.confirm_enabled),
    lembreteTemplate: r.lembrete_template,
    aniversarioEnabled: r.aniversario_enabled,
    aniversarioSendTime: hhmm(r.aniversario_send_time),
    aniversarioTemplate: r.aniversario_template,
    vesperaSendTime: hhmm(r.vespera_send_time),
    noDiaSendTime: hhmm(r.no_dia_send_time),
    lembreteSendTime: hhmm(r.lembrete_send_time),
    windowStart: hhmm(r.send_window_start),
    windowEnd: hhmm(r.send_window_end),
    lateBookingPolicy: r.late_booking_policy,
    timezone: r.timezone,
    messageTemplate: r.message_template,
    replyYesText: r.reply_yes_text,
    replyNoText: r.reply_no_text,
  }
}

export function settingsToRow(s: WhatsAppSettings): SettingsRow {
  return {
    confirm_enabled: s.confirmEnabled,
    confirm_mode: s.confirmMode,
    lembrete_enabled: s.lembreteEnabled,
    lembrete_template: s.lembreteTemplate,
    aniversario_enabled: s.aniversarioEnabled,
    aniversario_send_time: s.aniversarioSendTime,
    aniversario_template: s.aniversarioTemplate,
    vespera_send_time: s.vesperaSendTime,
    no_dia_send_time: s.noDiaSendTime,
    lembrete_send_time: s.lembreteSendTime,
    send_window_start: s.windowStart,
    send_window_end: s.windowEnd,
    late_booking_policy: s.lateBookingPolicy,
    timezone: s.timezone,
    message_template: s.messageTemplate,
    reply_yes_text: s.replyYesText,
    reply_no_text: s.replyNoText,
  }
}
