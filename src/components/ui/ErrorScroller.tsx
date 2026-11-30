'use client'
import { useEffect } from 'react'

// Rede de segurança para avisos de erro: se uma mensagem de erro aparece (ou muda) fora da área visível,
// por exemplo no fim de um formulário comprido dentro de um modal, a tela rola até ela. Não cria aviso
// novo: quem valida continua mostrando o texto; aqui só se garante que ele seja visto.
const ERRO = /(error|erro)/i

function ehAviso(el: Element): boolean {
  if (el.closest('[aria-hidden="true"], [class*="oast"]')) return false
  const marcado = el.getAttribute('role') === 'alert' || (typeof el.className === 'string' && ERRO.test(el.className))
  if (!marcado) return false
  const campo = /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName)
  if (!campo && !(el.textContent ?? '').trim()) return false
  return el.getClientRects().length > 0
}

function candidatos(no: Node, achados: Element[]) {
  const el = no.nodeType === Node.ELEMENT_NODE ? (no as Element) : no.parentElement
  if (!el) return
  if (ehAviso(el)) achados.push(el)
  if (no.nodeType === Node.ELEMENT_NODE) el.querySelectorAll('[role="alert"], [class*="rror"], [class*="rro"]').forEach(c => { if (ehAviso(c)) achados.push(c) })
  const pai = el.closest('[role="alert"], [class*="rror"], [class*="rro"]')
  if (pai && pai !== el && ehAviso(pai)) achados.push(pai)
}

export function ErrorScroller() {
  useEffect(() => {
    let pendente: Element[] = []
    let quadro = 0
    const rolar = () => {
      quadro = 0
      const alvo = pendente[pendente.length - 1]
      pendente = []
      if (alvo?.isConnected) alvo.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
    const obs = new MutationObserver(muts => {
      for (const m of muts) {
        if (m.type === 'childList') m.addedNodes.forEach(n => candidatos(n, pendente))
        else candidatos(m.target, pendente)
      }
      if (pendente.length && !quadro) quadro = requestAnimationFrame(rolar)
    })
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'role'] })
    return () => { obs.disconnect(); if (quadro) cancelAnimationFrame(quadro) }
  }, [])
  return null
}
