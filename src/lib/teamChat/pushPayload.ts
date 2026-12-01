// Texto do aviso de push do Chat da equipe. Função pura (testável); quem envia é a rota /api/team-chat/push/notify.
import { plainText } from './richText'
import type { TeamChannelKind } from './types'

const MAX_BODY = 90

export interface PushPayload {
  title: string
  body: string
  /** conversa a abrir ao tocar no aviso */
  channelId: string
  /** avisos da mesma conversa se substituem em vez de empilhar */
  tag: string
}

/**
 * Título: o nome da conversa (canal e grupo) ou de quem escreveu (conversa direta). Corpo: o começo do texto.
 * Mensagem que cita paciente NÃO leva o texto no aviso (a tela bloqueada não deve mostrar nome de paciente);
 * o mesmo vale para anexo sem legenda ("enviou um anexo").
 */
export function buildPushPayload(a: {
  kind: TeamChannelKind
  channelId: string
  channelName: string | null
  senderName: string | null
  body: string
  hasAttachment: boolean
}): PushPayload {
  const sender = a.senderName?.trim() || ''
  const first = sender.split(/\s+/)[0] || 'Um colega'
  const title = a.kind === 'direct' ? (sender || 'Um colega') : (a.channelName?.trim() || 'Chat da equipe')
  const citesPatient = /\[\[paciente:/.test(a.body)
  const raw = citesPatient ? '' : plainText(a.body).replace(/\s+/g, ' ').trim()
  const text = citesPatient ? 'mensagem com paciente citado' : raw || (a.hasAttachment ? 'enviou um anexo' : 'nova mensagem')
  const short = text.length > MAX_BODY ? `${text.slice(0, MAX_BODY - 1)}…` : text
  // conversa direta: o título já é a pessoa; nos demais, o corpo diz quem falou
  const body = a.kind === 'direct' ? short : `${first}: ${short}`
  return { title, body, channelId: a.channelId, tag: `team-${a.channelId}` }
}
