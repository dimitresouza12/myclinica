import { describe, it, expect } from 'vitest'
import { evolutionErrorFrom } from './evolution'

describe('evolutionErrorFrom', () => {
  it('Connection Closed dentro de um 400 → instância desconectada (404)', () => {
    const body = { data: null, isBoom: true, output: { statusCode: 428, payload: { statusCode: 428, error: 'Precondition Required', message: 'Connection Closed' } } }
    const e = evolutionErrorFrom(400, body)
    expect(e.status).toBe(404)
    expect(e.message).toBe('WhatsApp desconectado')
  })
  it('mensagem em texto continua sendo usada', () => {
    const e = evolutionErrorFrom(400, { response: { message: 'Bad number' } })
    expect(e).toMatchObject({ status: 400, message: 'Bad number' })
  })
  it('sem motivo legível → "Evolution respondeu N"', () => {
    expect(evolutionErrorFrom(400, { response: { message: [{ exists: false }] } }).message).toBe('Evolution respondeu 400')
    expect(evolutionErrorFrom(500, null).message).toBe('Evolution respondeu 500')
  })
})
