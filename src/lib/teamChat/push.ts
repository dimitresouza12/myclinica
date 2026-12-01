// Web Push no navegador: suporte, chave e abertura da conversa pelo aviso. Funções puras e pequenas.

/** Chave pública VAPID (base64url) → bytes, no formato que o pushManager.subscribe pede. */
export function urlBase64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Id de conversa vindo de fora (parâmetro da URL ou mensagem do service worker): só vale se for um uuid. */
export function parseChannelParam(v: unknown): string | null {
  return typeof v === 'string' && UUID.test(v) ? v : null
}

/** O navegador sabe receber push? (No iPhone só dentro do app instalado na tela de início.) */
export function pushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}
