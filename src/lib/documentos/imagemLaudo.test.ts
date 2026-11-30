import { describe, it, expect } from 'vitest'
import { dimensoesReduzidas, ehImagemSuportada, htmlImagemExame } from './imagemLaudo'
import { sanitizeRichHtml } from '@/lib/sanitize'

describe('imagemLaudo', () => {
  it('reduz mantendo proporção e não amplia', () => {
    expect(dimensoesReduzidas(1800, 900)).toEqual({ w: 900, h: 450 })
    expect(dimensoesReduzidas(400, 300)).toEqual({ w: 400, h: 300 })
    expect(dimensoesReduzidas(0, 10)).toEqual({ w: 0, h: 0 })
  })
  it('aceita só jpeg, png e webp', () => {
    expect(ehImagemSuportada({ type: 'image/png' })).toBe(true)
    expect(ehImagemSuportada({ type: 'application/pdf' })).toBe(false)
  })
  it('o editor mantém a imagem depois de sanitizar', () => {
    const html = htmlImagemExame('data:image/jpeg;base64,/9j/4AAQ', 'Fígado')
    expect(sanitizeRichHtml(html)).toContain('<img')
  })
})
