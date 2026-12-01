// run-confirmations: mensagem de aniversário (rotina embutida) e interruptores independentes.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createFakeDb } from '@/lib/automacao/fakeDb'

const state = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import('@/lib/automacao/fakeDb').createFakeDb> }))
const evo = vi.hoisted(() => ({ sendText: vi.fn(), checkNumbers: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ getAdminClient: () => state.db.client }))
vi.mock('./evolution', async (orig) => ({ ...(await orig<typeof import('./evolution')>()), sendText: evo.sendText, checkNumbers: evo.checkNumbers }))
vi.mock('./conversations', () => ({ recordOutgoing: vi.fn() }))
vi.mock('./safety', async (orig) => ({ ...(await orig<typeof import('./safety')>()), sendGapMs: () => 0 }))

import { runConfirmations } from './run'

const C1 = '11111111-1111-4111-8111-111111111111'
const NOW = new Date('2026-11-17T13:00:00Z') // 10:00 em Fortaleza, 17/11/2026
const UNIQUE = {
  appointment_confirmations: ['appointment_id', 'kind', 'appointment_at'],
  aniversario_envios: ['clinic_id', 'patient_id', 'ano'],
  whatsapp_optout: ['clinic_id', 'phone_key'],
}

const patient = (id: string, birth: string | null, phone: string | null = '(85) 99999-8888', over: Record<string, unknown> = {}) => ({
  id, clinic_id: C1, name: 'Maria da Silva', phone, birth_date: birth, is_active: true, ...over,
})

function load(wa: Record<string, unknown> = {}, over: Record<string, Record<string, unknown>[]> = {}) {
  state.db = createFakeDb({
    clinics: [{ id: C1, name: 'Clínica Sol', demo_mode: false }],
    clinic_whatsapp: [{
      clinic_id: C1, instance_name: 'mc_1', status: 'conectado',
      confirm_enabled: false, confirm_mode: 'vespera', lembrete_enabled: false, lembrete_template: 'Lembrete {paciente}',
      aniversario_enabled: true, aniversario_send_time: '09:00:00', aniversario_template: 'Parabéns, {paciente}! Da {clinica}.',
      vespera_send_time: '18:00:00', no_dia_send_time: '08:00:00', lembrete_send_time: '10:00:00', send_window_start: '08:00:00', send_window_end: '20:00:00',
      late_booking_policy: 'enviar_agora', timezone: 'America/Fortaleza', message_template: 'Olá, {paciente}!', ...wa,
    }],
    patients: [patient('p1', '1990-11-17'), patient('p2', '1985-03-02')],
    appointments: [], appointment_confirmations: [], aniversario_envios: [], whatsapp_optout: [],
    whatsapp_conversations: [], whatsapp_messages: [],
    ...over,
  }, { unique: UNIQUE })
}

beforeEach(() => {
  vi.restoreAllMocks()
  evo.sendText.mockReset().mockResolvedValue({ messageId: 'wamid.1' })
  evo.checkNumbers.mockReset().mockImplementation(async (_i: string, nums: string[]) => [{ number: nums[0], exists: true, jid: `${nums[0]}@s.whatsapp.net` }])
})

describe('aniversário na rotina embutida', () => {
  it('envia só para quem faz aniversário hoje, com o texto da clínica e o primeiro nome', async () => {
    load()
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(1)
    expect(evo.sendText).toHaveBeenCalledTimes(1)
    expect(evo.sendText.mock.calls[0][2]).toBe('Parabéns, Maria! Da Clínica Sol.')
    expect(state.db.tables.aniversario_envios).toHaveLength(1)
    expect(state.db.tables.aniversario_envios[0]).toMatchObject({ patient_id: 'p1', ano: 2026, status: 'enviado' })
  })

  it('não repete no mesmo ano: segunda rodada pula como já enviada', async () => {
    load()
    await runConfirmations({ now: NOW })
    const r = await runConfirmations({ now: new Date(NOW.getTime() + 10 * 60_000) })
    expect(r.clinics[0].sent).toBe(0)
    expect(r.clinics[0].skipped.ja_enviada).toBe(1)
    expect(evo.sendText).toHaveBeenCalledTimes(1)
  })

  it('antes do horário escolhido pela clínica não envia', async () => {
    load({ aniversario_send_time: '11:00:00' })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(0)
    expect(evo.sendText).not.toHaveBeenCalled()
  })

  it('fora do horário permitido não envia, mesmo depois do horário escolhido', async () => {
    load({ send_window_start: '12:00:00' })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(0)
    expect(evo.sendText).not.toHaveBeenCalled()
  })

  it('aniversário desligado: clínica nem entra na rodada', async () => {
    load({ aniversario_enabled: false })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics).toHaveLength(0)
    expect(evo.sendText).not.toHaveBeenCalled()
  })

  it('paciente sem telefone, inativo ou sem data de nascimento não recebe', async () => {
    load({}, { patients: [
      patient('p1', '1990-11-17', null),
      patient('p2', '1990-11-17', '(85) 98888-7777', { is_active: false }),
      patient('p3', null),
    ] })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(0)
    expect(evo.sendText).not.toHaveBeenCalled()
  })

  it('quem escreveu PARAR não recebe', async () => {
    load({}, { whatsapp_optout: [{ clinic_id: C1, phone_key: '8599998888' }] })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(0)
    expect(r.clinics[0].skipped.opt_out).toBe(1)
    expect(evo.sendText).not.toHaveBeenCalled()
  })

  it('número sem WhatsApp fica como falha, sem nova tentativa', async () => {
    load()
    evo.checkNumbers.mockResolvedValue([{ number: '5585999998888', exists: false }])
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(0)
    expect(state.db.tables.aniversario_envios[0]).toMatchObject({ status: 'falhou', error: 'sem_whatsapp' })
    const again = await runConfirmations({ now: new Date(NOW.getTime() + 60 * 60_000) })
    expect(again.clinics[0].skipped.ja_enviada).toBe(1)
  })

  it('clínica de demonstração nunca envia aniversário', async () => {
    load({}, { clinics: [{ id: C1, name: 'Demo', demo_mode: true }] })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics).toHaveLength(0)
    expect(evo.sendText).not.toHaveBeenCalled()
  })
})

describe('interruptores independentes', () => {
  const appt = {
    id: 'a1', clinic_id: C1, patient_id: 'p9', status: 'agendado', scheduled_at: '2026-11-17T15:00:00Z', created_at: '2026-11-10T10:00:00Z',
    patients: { name: 'Paciente', phone: '(85) 99999-8888' }, professionals: { name: 'Dra. Ana' },
  }

  it('só aniversário ligado: as consultas do dia não recebem nada', async () => {
    load({}, { appointments: [appt], patients: [] })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(0)
    expect(state.db.tables.appointment_confirmations).toHaveLength(0)
  })

  it('só lembrete ligado: manda o lembrete com o texto dele e sem pedir SIM/NÃO', async () => {
    load({ aniversario_enabled: false, lembrete_enabled: true }, { appointments: [{ ...appt, status: 'confirmado' }], patients: [] })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(1)
    expect(evo.sendText.mock.calls[0][2]).toBe('Lembrete Paciente')
    expect(state.db.tables.appointment_confirmations[0]).toMatchObject({ kind: 'lembrete', status: 'enviado' })
  })

  it('só confirmação ligada: usa o texto da confirmação e pede resposta', async () => {
    load({ aniversario_enabled: false, confirm_enabled: true, confirm_mode: 'no_dia' }, { appointments: [appt], patients: [] })
    const r = await runConfirmations({ now: NOW })
    expect(r.clinics[0].sent).toBe(1)
    expect(evo.sendText.mock.calls[0][2]).toContain('Olá, Paciente!')
    expect(evo.sendText.mock.calls[0][2]).toContain('Responda *SIM*')
    expect(state.db.tables.appointment_confirmations[0]).toMatchObject({ kind: 'confirmacao' })
  })
})
