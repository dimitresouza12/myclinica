// Desconectar o WhatsApp: a conta de demonstração é barrada no servidor.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const demoRead = vi.hoisted(() => ({ value: false }))
const stopConnection = vi.hoisted(() => vi.fn())
const getConnection = vi.hoisted(() => vi.fn())
const ctx = vi.hoisted(() => ({ isAdmin: true }))

vi.mock('@/lib/supabaseAdmin', () => ({
  getAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { demo_mode: demoRead.value }, error: null }) }) }) }),
  }),
}))
vi.mock('@/lib/whatsapp/auth', () => ({ requireClinicConnector: vi.fn(async () => ({ clinicId: 'c1', userId: 'u1', isAdmin: ctx.isAdmin })) }))
vi.mock('@/lib/whatsapp/connection', () => ({ stopConnection, getConnection }))

import { POST } from './route'

const req = () => new Request('http://localhost/x', { method: 'POST', headers: { authorization: 'Bearer t' } })

beforeEach(() => { stopConnection.mockReset(); getConnection.mockReset(); demoRead.value = false; ctx.isAdmin = true })

describe('POST /api/whatsapp/disconnect', () => {
  it('demo → 403', async () => {
    demoRead.value = true
    expect((await POST(req())).status).toBe(403)
    expect(stopConnection).not.toHaveBeenCalled()
  })

  it('clínica normal → desconecta', async () => {
    stopConnection.mockResolvedValue({ status: 'desconectado', phone: null, connectedAt: null })
    expect((await POST(req())).status).toBe(200)
    expect(stopConnection).toHaveBeenCalledWith('c1')
  })

  it('recepção: conexão ativa → 403, não desconecta', async () => {
    ctx.isAdmin = false
    getConnection.mockResolvedValue({ status: 'conectado' })
    expect((await POST(req())).status).toBe(403)
    expect(stopConnection).not.toHaveBeenCalled()
  })

  it('recepção: cancela um pareamento em andamento', async () => {
    ctx.isAdmin = false
    getConnection.mockResolvedValue({ status: 'aguardando_qr' })
    stopConnection.mockResolvedValue({ status: 'desconectado', phone: null, connectedAt: null })
    expect((await POST(req())).status).toBe(200)
  })
})
