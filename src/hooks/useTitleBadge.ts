'use client'
import { useEffect } from 'react'

/**
 * Põe o número de mensagens não lidas no título da aba: "(2) My Clinica". O Next troca o título a cada página, então
 * o prefixo é recolocado quando o título muda. Com 0, o título fica como o da página.
 */
export function useTitleBadge(count: number): void {
  useEffect(() => {
    if (typeof document === 'undefined') return
    const prefix = count > 0 ? `(${count > 99 ? '99+' : count}) ` : ''
    const strip = (t: string) => t.replace(/^\(\d+\+?\)\s/, '')
    const apply = () => {
      const want = prefix + strip(document.title)
      if (document.title !== want) document.title = want
    }
    apply()
    const el = document.querySelector('title')
    if (!el) return
    const obs = new MutationObserver(apply)
    obs.observe(el, { childList: true, characterData: true, subtree: true })
    return () => {
      obs.disconnect()
      document.title = strip(document.title)
    }
  }, [count])
}
