import { describe, expect, it } from 'vitest'
import { notificationText } from './notify'

const base = { kind: 'direct' as const, channelName: null, senderName: 'Amanda Souza', body: 'paciente chegou', hasAttachment: false }

describe('notificationText', () => {
  it('conversa direta: primeiro nome e texto', () => {
    expect(notificationText(base)).toBe('Amanda: paciente chegou')
  })

  it('canal e grupo dizem onde foi', () => {
    expect(notificationText({ ...base, kind: 'general', channelName: 'Geral' })).toBe('Amanda em Geral: paciente chegou')
    expect(notificationText({ ...base, kind: 'group', channelName: 'Plantão' })).toBe('Amanda em Plantão: paciente chegou')
  })

  it('só anexo vira "enviou um anexo"', () => {
    expect(notificationText({ ...base, body: '', hasAttachment: true })).toBe('Amanda: enviou um anexo')
  })

  it('texto longo é cortado e quebras de linha viram espaço', () => {
    const out = notificationText({ ...base, body: `linha um\n\n${'x'.repeat(200)}` })
    expect(out.startsWith('Amanda: linha um xxx')).toBe(true)
    expect(out.endsWith('…')).toBe(true)
    expect(out.length).toBeLessThanOrEqual('Amanda: '.length + 80)
  })

  it('remetente desconhecido não quebra', () => {
    expect(notificationText({ ...base, senderName: null })).toBe('Um colega: paciente chegou')
  })

  it('paciente citado aparece pelo nome, sem o código interno', () => {
    const out = notificationText({ ...base, body: 'ver [[paciente:11111111-1111-1111-1111-111111111111|Maria Lima]] agora' })
    expect(out).toBe('Amanda: ver Maria Lima agora')
  })
})
