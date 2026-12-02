// Aviso de mensagem nova do Chat da equipe (texto do aviso e som). Fora da tela do chat, é o único sinal de que chegou algo.
import { plainText } from './richText'
import type { TeamChannelKind } from './types'

const MAX_TEXT = 80

/**
 * Texto curto do aviso: "Amanda: paciente chegou" (conversa direta) ou "Amanda em Geral: paciente chegou" (canal e grupo).
 * Mensagem só com anexo vira "enviou um anexo" (o tipo do anexo ainda não chegou quando o aviso sai).
 */
export function notificationText(a: {
  kind: TeamChannelKind
  channelName: string | null
  senderName: string | null
  body: string
  hasAttachment: boolean
}): string {
  const first = a.senderName?.trim().split(/\s+/)[0] || 'Um colega'
  const raw = plainText(a.body).replace(/\s+/g, ' ').trim()
  const text = raw || (a.hasAttachment ? 'enviou um anexo' : 'nova mensagem')
  const short = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text
  const where = a.kind !== 'direct' && a.channelName ? ` em ${a.channelName}` : ''
  return `${first}${where}: ${short}`
}

const SOUND_KEY = 'myclinica:som-dos-avisos'

/** Som dos avisos ligado? Preferência deste aparelho (localStorage); sem escolha feita, fica ligado. */
export function isSoundEnabled(): boolean {
  try { return window.localStorage.getItem(SOUND_KEY) !== 'off' } catch { return true }
}

export function setSoundEnabled(on: boolean): void {
  try { window.localStorage.setItem(SOUND_KEY, on ? 'on' : 'off') } catch { /* sem armazenamento: vale só até recarregar */ }
}

let ctx: AudioContext | null = null
let lastChimeAt = 0
/** Duas mensagens em sequência não tocam duas vezes. */
const CHIME_GAP_MS = 2500

/** Dois tons curtos e suaves, gerados na hora (sem arquivo de som). Falha em silêncio se o navegador não deixar tocar. */
export function playChime(): void {
  if (!isSoundEnabled()) return
  const now = Date.now()
  if (now - lastChimeAt < CHIME_GAP_MS) return
  lastChimeAt = now
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime
    ;[880, 1175].forEach((freq, i) => {
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      const start = t0 + i * 0.14
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)
      osc.connect(gain).connect(ctx!.destination)
      osc.start(start)
      osc.stop(start + 0.24)
    })
  } catch {
    // sem áudio disponível: o aviso na tela e o contador continuam
  }
}
