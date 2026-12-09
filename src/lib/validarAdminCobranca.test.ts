import { describe, expect, it } from 'vitest'
import { validarAssinaturaAdmin, validarPagoPorFora } from './validarAdminCobranca'

const HOJE = '2026-12-09'
const holder = { name: 'Maria Silva', email: 'maria@exemplo.com', cpfCnpj: '529.982.247-25', phone: '(85) 99999-8888' }

describe('validarPagoPorFora', () => {
  it('aceita data futura e observacao vazia', () => {
    const r = validarPagoPorFora({ clinicId: 'c1', paidUntil: '2027-01-15', note: '' }, HOJE)
    expect(r).toEqual({ ok: true, value: { clinicId: 'c1', paidUntil: '2027-01-15', note: null } })
  })
  it('aceita hoje e rejeita passado, formato ruim, dia inexistente e data distante', () => {
    expect(validarPagoPorFora({ clinicId: 'c1', paidUntil: HOJE }, HOJE).ok).toBe(true)
    expect(validarPagoPorFora({ clinicId: 'c1', paidUntil: '2026-12-08' }, HOJE).ok).toBe(false)
    expect(validarPagoPorFora({ clinicId: 'c1', paidUntil: '15/01/2027' }, HOJE).ok).toBe(false)
    expect(validarPagoPorFora({ clinicId: 'c1', paidUntil: '2027-02-30' }, HOJE).ok).toBe(false)
    expect(validarPagoPorFora({ clinicId: 'c1', paidUntil: '2028-12-09' }, HOJE).ok).toBe(false)
  })
  it('exige clinicId e corpo objeto; limita a observacao', () => {
    expect(validarPagoPorFora(null, HOJE).ok).toBe(false)
    expect(validarPagoPorFora({ paidUntil: '2027-01-15' }, HOJE).ok).toBe(false)
    expect(validarPagoPorFora({ clinicId: 'c1', paidUntil: '2027-01-15', note: 'x'.repeat(201) }, HOJE).ok).toBe(false)
  })
})

describe('validarAssinaturaAdmin', () => {
  it('aceita sem titular e sem valor (usa o plano)', () => {
    const r = validarAssinaturaAdmin({ clinicId: 'c1', firstDueDate: '2027-01-15' }, HOJE)
    expect(r).toEqual({ ok: true, value: { clinicId: 'c1', firstDueDate: '2027-01-15', value: null, holder: null } })
  })
  it('normaliza titular e arredonda valor', () => {
    const r = validarAssinaturaAdmin({ clinicId: 'c1', firstDueDate: '2027-01-15', value: 99.999, holder }, HOJE)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.value).toBe(100)
      expect(r.value.holder?.cpfCnpj).toBe('52998224725')
    }
  })
  it('rejeita data passada, valor invalido e titular incompleto sem repetir o dado digitado', () => {
    expect(validarAssinaturaAdmin({ clinicId: 'c1', firstDueDate: '2026-12-01' }, HOJE).ok).toBe(false)
    expect(validarAssinaturaAdmin({ clinicId: 'c1', firstDueDate: '2027-01-15', value: -5 }, HOJE).ok).toBe(false)
    expect(validarAssinaturaAdmin({ clinicId: 'c1', firstDueDate: '2027-01-15', value: '10' }, HOJE).ok).toBe(false)
    const ruim = validarAssinaturaAdmin({ clinicId: 'c1', firstDueDate: '2027-01-15', holder: { ...holder, cpfCnpj: '11111111111' } }, HOJE)
    expect(ruim.ok).toBe(false)
    if (!ruim.ok) expect(ruim.error).not.toContain('11111111111')
    expect(validarAssinaturaAdmin({ clinicId: 'c1', firstDueDate: '2027-01-15', holder: { ...holder, email: 'x' } }, HOJE).ok).toBe(false)
  })
})
