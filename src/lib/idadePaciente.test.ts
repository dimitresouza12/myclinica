import { describe, expect, it } from 'vitest'
import { idadePaciente } from './idadePaciente'

describe('idadePaciente', () => {
  it('adulto em anos completos', () => {
    expect(idadePaciente('1984-12-09', '2026-12-08')).toBe('41 anos')
    expect(idadePaciente('1984-12-08', '2026-12-08')).toBe('42 anos')
  })
  it('1 ano no singular', () => {
    expect(idadePaciente('2025-12-08', '2026-12-08')).toBe('1 ano')
  })
  it('bebê em meses e dias', () => {
    expect(idadePaciente('2026-04-08', '2026-12-08')).toBe('8 meses')
    expect(idadePaciente('2026-11-08', '2026-12-08')).toBe('1 mês')
    expect(idadePaciente('2026-11-28', '2026-12-08')).toBe('10 dias')
    expect(idadePaciente('2026-12-07', '2026-12-08')).toBe('1 dia')
  })
  it('aceita ISO com hora', () => {
    expect(idadePaciente('1990-01-01T00:00:00Z', '2026-12-08')).toBe('36 anos')
  })
  it('vazio sem data válida, futura ou absurda', () => {
    expect(idadePaciente(null, '2026-12-08')).toBe('')
    expect(idadePaciente('', '2026-12-08')).toBe('')
    expect(idadePaciente('2027-01-01', '2026-12-08')).toBe('')
    expect(idadePaciente('1800-01-01', '2026-12-08')).toBe('')
    expect(idadePaciente('2020-13-40', '2026-12-08')).toBe('')
  })
})
