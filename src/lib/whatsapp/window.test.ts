import { describe, it, expect } from 'vitest'
import {
  zonedTimeToUtc, isInsideWindow, adjustToWindow, plannedSends, decideSend, effectiveMode,
  MIN_LEAD_MINUTES, type SendSettings,
} from './window'

const TZ = 'America/Sao_Paulo' // UTC-3 o ano todo (sem horário de verão desde 2019)

const base: SendSettings = {
  mode: 'vespera',
  vesperaSendTime: '18:00',
  noDiaSendTime: '08:00',
  lembreteSendTime: '08:00',
  windowStart: '08:00',
  windowEnd: '20:00',
  lateBookingPolicy: 'enviar_agora',
  timezone: TZ,
}

// horário de Brasília → Date (UTC-3)
const br = (iso: string) => new Date(`${iso}-03:00`)

describe('zonedTimeToUtc', () => {
  it('São Paulo é UTC-3', () => {
    expect(zonedTimeToUtc(2026, 10, 14, 14, 0, TZ).toISOString()).toBe('2026-10-14T17:00:00.000Z')
  })

  it('funciona em fuso com horário de verão (Nova York, antes e depois da virada)', () => {
    // 2026: DST começa 8/mar (EST -5 → EDT -4)
    expect(zonedTimeToUtc(2026, 3, 7, 12, 0, 'America/New_York').toISOString()).toBe('2026-03-07T17:00:00.000Z')
    expect(zonedTimeToUtc(2026, 3, 9, 12, 0, 'America/New_York').toISOString()).toBe('2026-03-09T16:00:00.000Z')
  })
})

describe('isInsideWindow', () => {
  it('dentro, nas bordas e fora', () => {
    expect(isInsideWindow(br('2026-10-13T08:00:00'), base)).toBe(true)
    expect(isInsideWindow(br('2026-10-13T20:00:00'), base)).toBe(true)
    expect(isInsideWindow(br('2026-10-13T12:00:00'), base)).toBe(true)
    expect(isInsideWindow(br('2026-10-13T07:59:00'), base)).toBe(false)
    expect(isInsideWindow(br('2026-10-13T20:01:00'), base)).toBe(false)
    expect(isInsideWindow(br('2026-10-13T03:00:00'), base)).toBe(false)
  })
})

describe('plannedSends — véspera', () => {
  it('consulta quarta 14h → confirmação terça 18h', () => {
    const p = plannedSends(br('2026-10-14T14:00:00'), base)
    expect(p).toHaveLength(1)
    expect(p[0].kind).toBe('confirmacao')
    expect(p[0].at.toISOString()).toBe(br('2026-10-13T18:00:00').toISOString())
  })

  it('consulta cedo (7h) também recebe na véspera às 18h', () => {
    const p = plannedSends(br('2026-10-14T07:00:00'), base)
    expect(p[0].at.toISOString()).toBe(br('2026-10-13T18:00:00').toISOString())
  })

  it('virada de mês: consulta dia 1º → véspera é dia 30/31 do mês anterior', () => {
    const p = plannedSends(br('2026-11-01T10:00:00'), base)
    expect(p[0].at.toISOString()).toBe(br('2026-10-31T18:00:00').toISOString())
  })

  it('virada de ano: consulta 1º de janeiro → véspera 31/12', () => {
    const p = plannedSends(br('2027-01-01T10:00:00'), base)
    expect(p[0].at.toISOString()).toBe(br('2026-12-31T18:00:00').toISOString())
  })

  it('horário da véspera fora da janela é puxado para o fechamento', () => {
    const s = { ...base, vesperaSendTime: '22:00' }
    const p = plannedSends(br('2026-10-14T14:00:00'), s)
    expect(p[0].at.toISOString()).toBe(br('2026-10-13T20:00:00').toISOString())
  })
})

describe('plannedSends — no dia (hora do relógio)', () => {
  it('confirmação no dia às 08h, consulta 14h → sai às 08h', () => {
    const p = plannedSends(br('2026-10-14T14:00:00'), { ...base, mode: 'no_dia' })
    expect(p[0].kind).toBe('confirmacao')
    expect(p[0].at.toISOString()).toBe(br('2026-10-14T08:00:00').toISOString())
  })

  it('consulta 8h30: 1h antes seria 7h30 (antes da janela) → abertura 8h, ainda 30 min antes da consulta', () => {
    const p = plannedSends(br('2026-10-14T08:30:00'), { ...base, mode: 'no_dia' })
    expect(p[0].at.toISOString()).toBe(br('2026-10-14T08:00:00').toISOString())
  })

  it('consulta 9h, hora escolhida 8h → 8h (exatamente 1h antes)', () => {
    const p = plannedSends(br('2026-10-14T09:00:00'), { ...base, mode: 'no_dia' })
    expect(p[0].at.toISOString()).toBe(br('2026-10-14T08:00:00').toISOString())
  })

  it('consulta 10h, hora escolhida 11h → sai 1h antes, 9h', () => {
    const p = plannedSends(br('2026-10-14T10:00:00'), { ...base, mode: 'no_dia', noDiaSendTime: '11:00' })
    expect(p[0].at.toISOString()).toBe(br('2026-10-14T09:00:00').toISOString())
  })

  it('consulta 7h30: o dia anterior às 20h (fecha a janela)', () => {
    const p = plannedSends(br('2026-10-14T07:30:00'), { ...base, mode: 'no_dia' })
    expect(p[0].at.toISOString()).toBe(br('2026-10-13T20:00:00').toISOString())
  })
})

describe('plannedSends — ambos', () => {
  it('confirmação na véspera + lembrete no dia (hora do relógio)', () => {
    const p = plannedSends(br('2026-10-14T14:00:00'), { ...base, mode: 'ambos', lembreteSendTime: '10:00' })
    expect(p.map(x => x.kind)).toEqual(['confirmacao', 'lembrete'])
    expect(p[0].at.toISOString()).toBe(br('2026-10-13T18:00:00').toISOString())
    expect(p[1].at.toISOString()).toBe(br('2026-10-14T10:00:00').toISOString())
  })
})

describe('decideSend', () => {
  const appt = br('2026-10-14T14:00:00')
  const created = br('2026-10-01T10:00:00')
  const planned = { kind: 'confirmacao' as const, at: br('2026-10-13T18:00:00') }

  it('antes do horário planejado → aguardando', () => {
    const r = decideSend({ appointmentAt: appt, createdAt: created, now: br('2026-10-13T17:55:00'), planned }, base)
    expect(r).toEqual({ send: false, reason: 'aguardando' })
  })

  it('no horário planejado, dentro da janela → envia', () => {
    const r = decideSend({ appointmentAt: appt, createdAt: created, now: br('2026-10-13T18:03:00'), planned }, base)
    expect(r).toEqual({ send: true })
  })

  it('passou do planejado mas ainda na janela (rotina atrasou) → envia', () => {
    const r = decideSend({ appointmentAt: appt, createdAt: created, now: br('2026-10-13T19:30:00'), planned }, base)
    expect(r.send).toBe(true)
  })

  it('passou do planejado e saiu da janela → fora_da_janela (espera o dia seguinte)', () => {
    const r = decideSend({ appointmentAt: appt, createdAt: created, now: br('2026-10-13T21:00:00'), planned }, base)
    expect(r).toEqual({ send: false, reason: 'fora_da_janela' })
  })

  it('o dia seguinte de manhã retoma, se ainda falta tempo', () => {
    const r = decideSend({ appointmentAt: appt, createdAt: created, now: br('2026-10-14T08:05:00'), planned }, base)
    expect(r.send).toBe(true)
  })

  it(`faltando menos de ${MIN_LEAD_MINUTES} min para a consulta → muito_perto`, () => {
    const r = decideSend({ appointmentAt: appt, createdAt: created, now: br('2026-10-14T13:40:00'), planned }, base)
    expect(r).toEqual({ send: false, reason: 'muito_perto' })
  })

  it('consulta já passou → muito_perto (nunca confirma consulta que já aconteceu)', () => {
    const r = decideSend({ appointmentAt: appt, createdAt: created, now: br('2026-10-14T15:00:00'), planned }, base)
    expect(r.send).toBe(false)
  })

  describe('consulta marcada depois do horário ideal de envio', () => {
    const lateCreated = br('2026-10-13T19:00:00') // marcada às 19h, ideal era 18h
    const now = br('2026-10-13T19:05:00')

    it('política enviar_agora → envia', () => {
      const r = decideSend({ appointmentAt: appt, createdAt: lateCreated, now, planned }, base)
      expect(r.send).toBe(true)
    })

    it('política nao_enviar → agendada_em_cima_da_hora', () => {
      const r = decideSend({ appointmentAt: appt, createdAt: lateCreated, now, planned }, { ...base, lateBookingPolicy: 'nao_enviar' })
      expect(r).toEqual({ send: false, reason: 'agendada_em_cima_da_hora' })
    })

    it('política nao_enviar não afeta consulta marcada ANTES do horário ideal', () => {
      const r = decideSend({ appointmentAt: appt, createdAt: created, now: br('2026-10-13T18:03:00'), planned }, { ...base, lateBookingPolicy: 'nao_enviar' })
      expect(r.send).toBe(true)
    })
  })
})

describe('adjustToWindow', () => {
  it('dentro da janela não mexe', () => {
    const ideal = br('2026-10-13T12:00:00')
    expect(adjustToWindow(ideal, br('2026-10-13T16:00:00'), base).getTime()).toBe(ideal.getTime())
  })
})

describe('effectiveMode e modo "só lembrete"', () => {
  it('combina os interruptores de confirmação e lembrete', () => {
    expect(effectiveMode(false, 'vespera', false)).toBeNull()
    expect(effectiveMode(true, 'vespera', false)).toBe('vespera')
    expect(effectiveMode(true, 'no_dia', false)).toBe('no_dia')
    expect(effectiveMode(false, 'no_dia', true)).toBe('lembrete')
    expect(effectiveMode(true, 'vespera', true)).toBe('ambos')
    // 'ambos' antigo sem lembrete ligado vira só véspera
    expect(effectiveMode(true, 'ambos', false)).toBe('vespera')
  })

  it('só lembrete: um único envio do tipo lembrete, na hora do relógio do dia da consulta', () => {
    const planned = plannedSends(br('2026-11-17T15:00'), { ...base, mode: 'lembrete', lembreteSendTime: '09:30' })
    expect(planned).toHaveLength(1)
    expect(planned[0].kind).toBe('lembrete')
    expect(planned[0].at).toEqual(br('2026-11-17T09:30'))
  })

  it('lembrete: consulta pouco depois da hora escolhida sai 1h antes da consulta', () => {
    const s = { ...base, mode: 'lembrete' as const, lembreteSendTime: '10:00' }
    expect(plannedSends(br('2026-11-17T10:30'), s)[0].at).toEqual(br('2026-11-17T09:30'))
  })
})
