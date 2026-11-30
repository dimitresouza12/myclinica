import { describe, it, expect } from 'vitest'
import { parseLote, parsePrice, nameKey } from './procedimentosLote'

describe('parsePrice', () => {
  it.each([
    ['250', 250], ['250,50', 250.5], ['R$ 250,00', 250], ['1.250,50', 1250.5], ['1.250', 1250],
    ['250.5', 250.5], ['250.50', 250.5], ['1,250.50', 1250.5], ['0', 0],
  ])('%s -> %s', (raw, out) => { expect(parsePrice(raw)).toBe(out) })
  it.each(['abc', '12a', '-5', '', '1,2,3x'])('%j é inválido', raw => { expect(parsePrice(raw)).toBeNull() })
})

describe('parseLote', () => {
  it('lê nome; valor; categoria e ignora linhas vazias', () => {
    const r = parseLote('Extração simples; 250; Cirurgia\n\nLimpeza;180\nAvaliação', [])
    expect(r.problems).toEqual([])
    expect(r.valid).toEqual([
      { line: 1, name: 'Extração simples', price: 250, category: 'Cirurgia' },
      { line: 3, name: 'Limpeza', price: 180, category: null },
      { line: 4, name: 'Avaliação', price: 0, category: null },
    ])
  })
  it('aceita colar de planilha (tab) e quebra de linha do Windows', () => {
    const r = parseLote('Ultrassom abdome\t200,00\tUltrassom\r\nUltrassom pélvico\t180\tUltrassom', [])
    expect(r.valid.map(v => [v.name, v.price, v.category])).toEqual([['Ultrassom abdome', 200, 'Ultrassom'], ['Ultrassom pélvico', 180, 'Ultrassom']])
  })
  it('aponta valor inválido, nome vazio, repetido e já cadastrado', () => {
    const r = parseLote('Raio X; dois mil\n; 50\nCanal; 600\ncanal ; 700\nLimpeza; 100', ['LIMPEZA'])
    expect(r.valid.map(v => v.name)).toEqual(['Canal'])
    expect(r.problems.map(p => [p.line, p.problem])).toEqual([
      [1, 'valor_invalido'], [2, 'sem_nome'], [4, 'repetido_na_lista'], [5, 'ja_cadastrado'],
    ])
  })
  it('compara nome sem acento e sem diferença de maiúscula', () => {
    expect(nameKey('  Extração  de Siso ')).toBe(nameKey('extracao de siso'))
  })
})
