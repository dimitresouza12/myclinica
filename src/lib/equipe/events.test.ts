import { describe, it, expect } from 'vitest'
import { eventText, shouldNotify, type TeamEventRow } from './events'

const base = { actor_user_id: 'u-ana', professional_id: 'p-bia', payload: { patient_name: 'Maria Souza', professional_name: 'Dra. Bia', actor_name: 'Ana Lima' } }
const NOW = new Date('2026-12-02T15:00:00Z') // 12:00 em Brasília

describe('eventText', () => {
  it('paciente chegou, com o primeiro nome de quem marcou e o profissional', () => {
    expect(eventText({ type: 'chegou', ...base }, NOW)).toBe('Ana: Maria Souza chegou (Dra. Bia)')
  })
  it('chamado e finalizado', () => {
    expect(eventText({ type: 'chamado', ...base }, NOW)).toBe('Ana: Chamado: Maria Souza (Dra. Bia)')
    expect(eventText({ type: 'finalizado', ...base }, NOW)).toBe('Ana: Atendimento de Maria Souza finalizado (Dra. Bia)')
  })
  it('agendado mostra o horário de Brasília; remarcado para outro dia mostra a data', () => {
    const p = { ...base.payload, scheduled_at: '2026-12-02T17:30:00Z' }
    expect(eventText({ type: 'agendado', ...base, payload: p }, NOW)).toBe('Ana: Nova consulta: Maria Souza às 14:30 (Dra. Bia)')
    const q = { ...base.payload, scheduled_at: '2026-12-05T12:00:00Z' }
    expect(eventText({ type: 'remarcado', ...base, payload: q }, NOW)).toBe('Ana: Consulta de Maria Souza remarcada para 05/12 09:00 (Dra. Bia)')
  })
  it('sem login é automação; sem nome de paciente não quebra', () => {
    expect(eventText({ type: 'cancelado', actor_user_id: null, payload: null }, NOW)).toBe('Automação: Consulta de Paciente cancelada')
  })
})

describe('shouldNotify', () => {
  const ev = (type: TeamEventRow['type'], over: Partial<TeamEventRow> = {}) => ({ type, actor_user_id: 'u-ana', professional_id: 'p-bia', ...over })
  const recepcao = { userId: 'u-rec', wide: true, professionalId: null }
  const bia = { userId: 'u-bia', wide: false, professionalId: 'p-bia' }
  const carlos = { userId: 'u-car', wide: false, professionalId: 'p-car' }

  it('nunca avisa a própria ação', () => {
    expect(shouldNotify(ev('chegou'), { ...recepcao, userId: 'u-ana' })).toBe(false)
  })
  it('automação (sem ator) avisa todo mundo que tem direito', () => {
    expect(shouldNotify(ev('cancelado', { actor_user_id: null }), recepcao)).toBe(true)
  })
  it('recepção e admin recebem tudo, inclusive finalizado', () => {
    expect(shouldNotify(ev('finalizado'), recepcao)).toBe(true)
    expect(shouldNotify(ev('agendado'), recepcao)).toBe(true)
  })
  it('profissional recebe só o da própria agenda e não recebe finalizado', () => {
    expect(shouldNotify(ev('chegou'), bia)).toBe(true)
    expect(shouldNotify(ev('chegou'), carlos)).toBe(false)
    expect(shouldNotify(ev('finalizado'), bia)).toBe(false)
  })
  it('login sem profissional vinculado e sem acesso amplo não recebe aviso', () => {
    expect(shouldNotify(ev('chegou'), { userId: 'u-x', wide: false, professionalId: null })).toBe(false)
  })
})
