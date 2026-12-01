'use client'
// Aviso do Chat da equipe com o sistema fechado (Web Push): ativar/desativar neste aparelho e avisar o servidor de cada mensagem enviada.
import { useCallback, useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { authedFetch, loadPushConfig as loadConfig } from '@/lib/teamChat/pushClient'
import { parseChannelParam, pushSupported, urlBase64ToUint8Array } from '@/lib/teamChat/push'
import { useTeamChatUi } from '@/hooks/useTeamChat'

export type TeamPushState =
  | 'checking'
  /** o navegador não sabe receber push (no iPhone: só com o app instalado na tela de início) */
  | 'unsupported'
  /** o servidor não está configurado para push */
  | 'unavailable'
  /** o usuário bloqueou as notificações no navegador */
  | 'denied'
  | 'off'
  | 'on'
  | 'busy'

const SW_URL = '/sw.js'

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/')
  return (await reg?.pushManager.getSubscription()) ?? null
}

export function useTeamPush(active: boolean): { state: TeamPushState; enable: () => Promise<string | null>; disable: () => Promise<string | null> } {
  const [state, setState] = useState<TeamPushState>('checking')

  useEffect(() => {
    if (!active) return
    let cancelled = false
    async function init() {
      if (!pushSupported()) { if (!cancelled) setState('unsupported'); return }
      const cfg = await loadConfig()
      if (cancelled) return
      if (!cfg.enabled) { setState('unavailable'); return }
      if (Notification.permission === 'denied') { setState('denied'); return }
      const sub = Notification.permission === 'granted' ? await currentSubscription().catch(() => null) : null
      if (!cancelled) setState(sub ? 'on' : 'off')
    }
    void init()
    return () => { cancelled = true }
  }, [active])

  const enable = useCallback(async (): Promise<string | null> => {
    setState('busy')
    try {
      const cfg = await loadConfig()
      if (!cfg.enabled || !cfg.publicKey) { setState('unavailable'); return 'Os avisos com o sistema fechado não estão ligados neste servidor.' }
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        setState(perm === 'denied' ? 'denied' : 'off')
        return perm === 'denied' ? 'As notificações estão bloqueadas neste navegador. Libere nas configurações do site.' : 'Para receber os avisos, permita as notificações.'
      }
      await navigator.serviceWorker.register(SW_URL, { scope: '/', updateViaCache: 'none' })
      const reg = await navigator.serviceWorker.ready
      const sub = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(cfg.publicKey) })
      const res = await authedFetch('/api/team-chat/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) })
      if (!res.ok) { await sub.unsubscribe().catch(() => false); setState('off'); return 'Não foi possível ativar os avisos. Tente de novo.' }
      setState('on')
      return null
    } catch {
      setState('off')
      return 'Não foi possível ativar os avisos neste aparelho.'
    }
  }, [])

  const disable = useCallback(async (): Promise<string | null> => {
    setState('busy')
    try {
      const sub = await currentSubscription()
      if (sub) {
        await authedFetch('/api/team-chat/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined)
        await sub.unsubscribe().catch(() => false)
      }
      setState('off')
      return null
    } catch {
      setState('on')
      return 'Não foi possível desativar os avisos.'
    }
  }, [])

  return { state, enable, disable }
}

/**
 * Tocar no aviso com o sistema fechado abre a conversa: o service worker manda uma mensagem (app já aberto) ou abre
 * /chat-equipe?canal=ID (app fechado). Vai montado uma vez, na barra lateral.
 */
export function useTeamPushOpen(active: boolean): void {
  const router = useRouter()
  const pathname = usePathname()
  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    const open = (id: string) => {
      useTeamChatUi.getState().requestOpen(id)
      if (pathname !== '/chat-equipe') router.push('/chat-equipe')
    }
    const onMessage = (ev: MessageEvent) => {
      const d = ev.data as { type?: unknown; channelId?: unknown } | null
      if (d?.type !== 'team-chat-open') return
      const id = parseChannelParam(d.channelId)
      if (id) open(id)
    }
    navigator.serviceWorker?.addEventListener('message', onMessage)

    // aberto pelo aviso com o app fechado: o canal vem na URL. O atraso deixa o chat montar antes (ele limpa pedidos antigos ao montar).
    const wanted = parseChannelParam(new URLSearchParams(window.location.search).get('canal'))
    let t: ReturnType<typeof setTimeout> | undefined
    if (wanted) {
      window.history.replaceState(null, '', window.location.pathname)
      t = setTimeout(() => open(wanted), 400)
    }
    return () => {
      navigator.serviceWorker?.removeEventListener('message', onMessage)
      if (t) clearTimeout(t)
    }
  }, [active, pathname, router])
}
