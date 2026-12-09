'use client'
import { useEffect } from 'react'

const CONTROL = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea'

let seq = 0

/**
 * Liga cada <label> solto ao campo vizinho (for/id). Vários formulários do sistema escrevem
 * <label>Nome</label><input/> sem ligar um ao outro: tocar no rótulo não focava o campo e o leitor de tela
 * não anunciava o nome. Só mexe onde falta a ligação; roda também para o que aparece depois (modais, abas).
 */
function link(root: ParentNode) {
  root.querySelectorAll<HTMLLabelElement>('label:not([for])').forEach(label => {
    if (label.querySelector(CONTROL) || label.dataset.linked) return
    // o campo é o irmão seguinte ou está dentro dele (ex.: PasswordInput, PhoneInput)
    let control: HTMLElement | null = null
    for (let el = label.nextElementSibling; el && !control; el = el.nextElementSibling) {
      if (el.matches(CONTROL)) control = el as HTMLElement
      else if (el.tagName !== 'LABEL') control = el.querySelector<HTMLElement>(CONTROL)
      if (!control && el.tagName !== 'SPAN' && el.tagName !== 'SMALL' && el.tagName !== 'P') break
    }
    if (!control) return
    // já tem nome por outro caminho: não troca
    if ((control as HTMLInputElement).labels?.length || control.getAttribute('aria-label') || control.getAttribute('aria-labelledby')) return
    if (!control.id) control.id = `lbl-${++seq}`
    label.htmlFor = control.id
    label.dataset.linked = '1'
  })
}

export function LabelLinker() {
  useEffect(() => {
    let raf = 0
    const run = () => { raf = 0; link(document.body) }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(run) }
    run()
    const obs = new MutationObserver(schedule)
    obs.observe(document.body, { childList: true, subtree: true })
    return () => { obs.disconnect(); if (raf) cancelAnimationFrame(raf) }
  }, [])
  return null
}
