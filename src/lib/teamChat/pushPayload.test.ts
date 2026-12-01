import { describe, expect, it } from 'vitest'
import { buildPushPayload } from './pushPayload'

const base = { channelId: 'c1', channelName: 'Recepção', senderName: 'Amanda Souza', body: 'paciente chegou', hasAttachment: false }

describe('buildPushPayload', () => {
  it('conversa direta: título é a pessoa, corpo é o texto', () => {
    const p = buildPushPayload({ ...base, kind: 'direct' })
    expect(p).toMatchObject({ title: 'Amanda Souza', body: 'paciente chegou', channelId: 'c1', tag: 'team-c1' })
  })
  it('canal e grupo: título é a conversa, corpo diz quem falou', () => {
    expect(buildPushPayload({ ...base, kind: 'area' })).toMatchObject({ title: 'Recepção', body: 'Amanda: paciente chegou' })
  })
  it('não leva texto que cita paciente', () => {
    const p = buildPushPayload({ ...base, kind: 'group', body: 'olhar [[paciente:11111111-1111-1111-1111-111111111111|Maria Silva]]' })
    expect(p.body).toBe('Amanda: mensagem com paciente citado')
    expect(JSON.stringify(p)).not.toContain('Maria')
  })
  it('anexo sem texto e texto longo', () => {
    expect(buildPushPayload({ ...base, kind: 'direct', body: '', hasAttachment: true }).body).toBe('enviou um anexo')
    expect(buildPushPayload({ ...base, kind: 'direct', body: 'x'.repeat(300) }).body.length).toBeLessThanOrEqual(90)
  })
  it('sem nomes: usa valores neutros', () => {
    const p = buildPushPayload({ ...base, kind: 'general', channelName: null, senderName: null, body: '' })
    expect(p.title).toBe('Chat da equipe')
    expect(p.body).toBe('Um colega: nova mensagem')
  })
})
