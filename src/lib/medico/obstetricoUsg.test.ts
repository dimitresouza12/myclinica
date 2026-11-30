import { describe, it, expect } from 'vitest'
import { igPorCcn, igPorBiometria, pesoFetalHadlock, dppPorIg } from './obstetricoUsg'

describe('obstetricoUsg', () => {
  it('CCN 50 mm dá cerca de 12 semanas', () => {
    expect(igPorCcn('50')!.days).toBeGreaterThanOrEqual(11 * 7 + 4)
    expect(igPorCcn('50')!.days).toBeLessThanOrEqual(12 * 7 + 4)
  })
  it('CCN fora da faixa é null', () => { expect(igPorCcn('2')).toBeNull(); expect(igPorCcn('abc')).toBeNull() })
  it('biometria de termo (~36s) e peso plausível', () => {
    const ig = igPorBiometria('88', '320', '320', '68')!
    expect(ig.days).toBeGreaterThan(35 * 7); expect(ig.days).toBeLessThan(40 * 7)
    const w = pesoFetalHadlock('88', '320', '320', '68')!
    expect(w).toBeGreaterThan(2500); expect(w).toBeLessThan(3800)
  })
  it('DPP: exame com 40s dá o próprio dia, 20s dá 140 dias depois', () => {
    expect(dppPorIg(280, '2026-01-01')).toBe('2026-01-01')
    expect(dppPorIg(140, '2026-01-01')).toBe('2026-05-21')
  })
})
