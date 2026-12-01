import { describe, expect, it } from 'vitest'
import { itemsCountLabel, itemsToRows, revenueParts, rowToItem, summarizeItems, type ProcedureItem } from './procedureItems'

const item = (name: string, price: number, extra: Partial<ProcedureItem> = {}): ProcedureItem => ({
  key: name, procedure_id: `id-${name}`, name, price, duration_minutes: 20, ...extra,
})

describe('summarizeItems', () => {
  it('junta nomes, soma preço e duração e escolhe o principal', () => {
    const s = summarizeItems([item('US abdome', 150), item('US pélvico', 120.5)])
    expect(s).toEqual({ name: 'US abdome + US pélvico', price: 270.5, duration: 40, principalId: 'id-US abdome', count: 2 })
  })
  it('ignora item em branco e preço inválido', () => {
    const s = summarizeItems([item('A', 10), item('  ', 99), item('B', Number.NaN)])
    expect(s.name).toBe('A + B')
    expect(s.price).toBe(10)
    expect(s.count).toBe(2)
  })
  it('duração nula quando nenhum item tem', () => {
    expect(summarizeItems([item('A', 1, { duration_minutes: null })]).duration).toBeNull()
  })
  it('principal é o primeiro com cadastro (Outro não tem)', () => {
    const s = summarizeItems([item('Outro', 5, { procedure_id: null }), item('B', 5)])
    expect(s.principalId).toBe('id-B')
  })
  it('lista vazia', () => {
    expect(summarizeItems([])).toEqual({ name: null, price: 0, duration: null, principalId: null, count: 0 })
  })
  it('não acumula erro de ponto flutuante', () => {
    expect(summarizeItems([item('A', 0.1), item('B', 0.2)]).price).toBe(0.3)
  })
})

describe('itemsToRows', () => {
  it('um item só não grava linhas (agendamento comum)', () => {
    expect(itemsToRows('c', 'a', [item('A', 10)])).toEqual([])
  })
  it('vários itens viram linhas ordenadas', () => {
    const rows = itemsToRows('c', 'a', [item('A', 10), item('B', 20, { duration_minutes: null })])
    expect(rows).toEqual([
      { clinic_id: 'c', appointment_id: 'a', procedure_id: 'id-A', name: 'A', price: 10, duration_minutes: 20, position: 0 },
      { clinic_id: 'c', appointment_id: 'a', procedure_id: 'id-B', name: 'B', price: 20, duration_minutes: null, position: 1 },
    ])
  })
})

describe('revenueParts', () => {
  const appt = (price: number | null) => ({ procedure_id: 'id-A', procedure_name: 'A + B', procedure_price: price })
  it('agendamento comum: uma parte com o resumo', () => {
    expect(revenueParts(appt(100), [])).toEqual([{ procedure_id: 'id-A', name: 'A + B', price: 100, position: null }])
  })
  it('sem preço: nenhuma parte', () => {
    expect(revenueParts(appt(0), [])).toEqual([])
    expect(revenueParts(appt(null), [item('A', 0), item('B', 0)])).toEqual([])
  })
  it('um lançamento por procedimento, com o preço de cada um', () => {
    expect(revenueParts(appt(270), [item('A', 150), item('B', 120)])).toEqual([
      { procedure_id: 'id-A', name: 'A', price: 150, position: 0 },
      { procedure_id: 'id-B', name: 'B', price: 120, position: 1 },
    ])
  })
  it('total ajustado à mão: reparte proporcional e fecha a conta', () => {
    const parts = revenueParts(appt(200), [item('A', 150), item('B', 150)])
    expect(parts.map(p => p.price)).toEqual([100, 100])
    const odd = revenueParts(appt(100), [item('A', 1), item('B', 1), item('C', 1)])
    expect(odd.reduce((s, p) => s + p.price, 0)).toBe(100)
  })
  it('pula item sem preço', () => {
    expect(revenueParts(appt(100), [item('A', 100), item('B', 0)])).toEqual([
      { procedure_id: 'id-A', name: 'A', price: 100, position: 0 },
    ])
  })
})

describe('rowToItem e rótulo', () => {
  it('converte numeric do banco', () => {
    expect(rowToItem({ id: 'x', procedure_id: null, name: 'N', price: '12.50', duration_minutes: null }, 0))
      .toEqual({ key: 'x', procedure_id: null, name: 'N', price: 12.5, duration_minutes: null })
  })
  it('rótulo só com 2 ou mais', () => {
    expect(itemsCountLabel(1)).toBeNull()
    expect(itemsCountLabel(3)).toBe('3 procedimentos')
  })
})
