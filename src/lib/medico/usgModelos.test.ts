import { describe, it, expect } from 'vitest'
import { USG_MODELOS, findUsgModelo, aplicarUsgModelo } from './usgModelos'

describe('usgModelos', () => {
  it('ids únicos e textos preenchidos', () => {
    expect(new Set(USG_MODELOS.map(m => m.id)).size).toBe(USG_MODELOS.length)
    for (const m of USG_MODELOS) expect(m.tecnica && m.achados && m.conclusao).toBeTruthy()
  })
  it('sem texto prévio não há conflito', () => {
    const r = aplicarUsgModelo(findUsgModelo('tireoide')!, {})
    expect(r.conflito).toBe(false)
    expect(r.campos['e-achados']).toContain('Tireoide')
  })
  it('com texto prévio sinaliza conflito', () => {
    expect(aplicarUsgModelo(findUsgModelo('mamas')!, { 'e-achados': 'x' }).conflito).toBe(true)
  })
})
