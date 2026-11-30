import { describe, it, expect } from 'vitest'
import { LAUDO_VET_MODELOS, findLaudoVetModelo } from './laudoModelos'

describe('laudoModelos vet', () => {
  it('ids únicos, com cabeçalho do paciente e assinatura com CRMV', () => {
    expect(new Set(LAUDO_VET_MODELOS.map(m => m.id)).size).toBe(LAUDO_VET_MODELOS.length)
    for (const m of LAUDO_VET_MODELOS) { expect(m.texto).toContain('[nome do animal]'); expect(m.texto).toContain('CRMV') }
  })
  it('encontra por id', () => { expect(findLaudoVetModelo('eco')?.label).toBe('Ecocardiograma'); expect(findLaudoVetModelo('x')).toBeUndefined() })
})
