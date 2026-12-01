// Chamadas do navegador às rotas /api/team-chat/push/*. Sem dependência de componente ou hook (o envio de mensagem também usa).
import { supabase } from '@/lib/supabase'

export interface PushConfig { enabled: boolean; publicKey?: string }

export async function authedFetch(path: string, init?: RequestInit): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession()
  return fetch(path, {
    ...init,
    headers: { ...(init?.headers ?? {}), 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
  })
}

let configPromise: Promise<PushConfig> | null = null
/** Pergunta uma vez ao servidor se o push está ligado (guarda a resposta enquanto a página vive). */
export function loadPushConfig(): Promise<PushConfig> {
  configPromise ??= authedFetch('/api/team-chat/push/config')
    .then(r => (r.ok ? (r.json() as Promise<PushConfig>) : { enabled: false }))
    .catch(() => ({ enabled: false }))
  return configPromise
}

/** Depois de enviar uma mensagem: o servidor avisa os colegas que têm o push ligado. Falha em silêncio (o chat não depende disso). */
export function notifyTeamPush(messageId: string): void {
  void loadPushConfig().then(cfg => {
    if (!cfg.enabled) return
    return authedFetch('/api/team-chat/push/notify', { method: 'POST', body: JSON.stringify({ messageId }) })
  }).catch(() => undefined)
}
