'use client'
import { useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { showToast } from '@/components/ui/Toast'
import { useTeamPush } from '@/hooks/useTeamPush'
import styles from './ChatEquipe.module.css'

/**
 * Linha da lista de conversas: ativa ou desativa os avisos com o sistema fechado NESTE aparelho (cada aparelho pede a sua permissão).
 * Some quando o navegador não suporta ou o servidor não está configurado. O pedido de permissão só sai de um toque do usuário.
 */
export function PushPrompt() {
  const { state, enable, disable } = useTeamPush(true)
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem('team-push-dismissed') === '1' } catch { return false }
  })
  if (state === 'checking' || state === 'unsupported' || state === 'unavailable') return null
  // quem dispensou o convite só o vê de novo se já tiver ativado (para poder desativar)
  if (state === 'off' && hidden) return null

  const busy = state === 'busy'
  const on = state === 'on'
  async function toggle() {
    const e = on ? await disable() : await enable()
    if (e) showToast('error', e)
    else showToast('ok', on ? 'Avisos com o sistema fechado desativados neste aparelho.' : 'Pronto: você será avisado das mensagens mesmo com o sistema fechado.')
  }
  function dismiss() {
    try { localStorage.setItem('team-push-dismissed', '1') } catch { /* sem armazenamento: o convite volta na próxima visita */ }
    setHidden(true)
  }

  return (
    <div className={styles.pushRow}>
      <Icon name="bell" size={16} aria-hidden="true" />
      <span className={styles.pushText}>
        {state === 'denied'
          ? 'Avisos bloqueados neste navegador. Libere as notificações do site para receber mensagens com o sistema fechado.'
          : on ? 'Avisos com o sistema fechado: ativados neste aparelho.' : 'Receba aviso de mensagem mesmo com o sistema fechado.'}
      </span>
      {state !== 'denied' && (
        <button type="button" className={styles.smallBtn} onClick={() => void toggle()} disabled={busy} aria-busy={busy || undefined}>
          {on ? 'Desativar' : 'Ativar'}
        </button>
      )}
      {state === 'off' && (
        <button type="button" className={styles.iconBtn} onClick={dismiss} aria-label="Dispensar este convite" title="Dispensar">
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  )
}
