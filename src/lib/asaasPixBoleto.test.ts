import { describe, expect, it, vi } from 'vitest'
import type { AsaasApi } from '@/lib/asaas'
import { createUndefinedSubscription, openInvoiceOf, switchSubscriptionToPixBoleto } from './asaasPixBoleto'

function mockApi(over: Partial<Record<'post' | 'get' | 'put', (...a: never[]) => unknown>> = {}) {
  return {
    post: vi.fn(over.post ?? (async () => ({ id: 'sub_1' }))),
    get: vi.fn(over.get ?? (async () => ({ data: [] }))),
    put: vi.fn(over.put ?? (async () => ({}))),
    delete: vi.fn(async () => ({})),
  } as unknown as AsaasApi & { post: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn> }
}

describe('createUndefinedSubscription', () => {
  it('cria assinatura UNDEFINED mensal, sem endDate, com externalReference da clínica', async () => {
    const api = mockApi()
    const out = await createUndefinedSubscription(api, {
      customerId: 'cus_1', clinicId: 'clin-1', value: 64.95, firstDueDate: '2027-01-15', description: 'MyClinica - Plano X',
    })
    expect(out).toEqual({ id: 'sub_1' })
    expect(api.post).toHaveBeenCalledWith('/subscriptions', {
      customer: 'cus_1', billingType: 'UNDEFINED', value: 64.95, nextDueDate: '2027-01-15', cycle: 'MONTHLY',
      description: 'MyClinica - Plano X', externalReference: 'clin-1',
    })
    expect(JSON.stringify(api.post.mock.calls[0][1])).not.toContain('endDate')
  })

  it('lança se o Asaas não devolve id', async () => {
    const api = mockApi({ post: async () => ({}) })
    await expect(createUndefinedSubscription(api, {
      customerId: 'c', clinicId: 'x', value: 1, firstDueDate: '2027-01-15', description: 'd',
    })).rejects.toThrow()
  })
})

describe('switchSubscriptionToPixBoleto', () => {
  it('faz PUT UNDEFINED atualizando as cobranças pendentes', async () => {
    const api = mockApi()
    await switchSubscriptionToPixBoleto(api, 'sub/9')
    expect(api.put).toHaveBeenCalledWith('/subscriptions/sub%2F9', { billingType: 'UNDEFINED', updatePendingPayments: true })
  })
})

describe('openInvoiceOf', () => {
  const rows = (data: unknown[]) => mockApi({ get: async () => ({ data }) })

  it('prefere a vencida mais antiga', async () => {
    const api = rows([
      { id: 'p3', status: 'PENDING', dueDate: '2027-03-15', value: 100, invoiceUrl: 'https://asaas.com/i/3' },
      { id: 'p2', status: 'OVERDUE', dueDate: '2027-02-15', value: 100, invoiceUrl: 'https://asaas.com/i/2' },
      { id: 'p1', status: 'OVERDUE', dueDate: '2027-01-15', value: 50, invoiceUrl: 'https://asaas.com/i/1' },
    ])
    expect(await openInvoiceOf(api, 's')).toEqual({ id: 'p1', dueDate: '2027-01-15', value: 50, overdue: true, url: 'https://asaas.com/i/1' })
  })

  it('sem vencida, pega a pendente mais próxima e cai para bankSlipUrl', async () => {
    const api = rows([
      { id: 'b', status: 'PENDING', dueDate: '2027-03-15', value: 100, invoiceUrl: 'https://asaas.com/i/b' },
      { id: 'a', status: 'PENDING', dueDate: '2027-02-15', value: 100, bankSlipUrl: 'https://asaas.com/b/a' },
    ])
    const r = await openInvoiceOf(api, 's')
    expect(r?.id).toBe('a')
    expect(r?.url).toBe('https://asaas.com/b/a')
    expect(r?.overdue).toBe(false)
  })

  it('ignora pagas, links não https e devolve null se não sobra nada', async () => {
    const api = rows([
      { id: 'x', status: 'RECEIVED', dueDate: '2027-01-15', invoiceUrl: 'https://asaas.com/i/x' },
      { id: 'y', status: 'PENDING', dueDate: '2027-02-15', invoiceUrl: 'http://inseguro/y' },
    ])
    expect(await openInvoiceOf(api, 's')).toBeNull()
  })

  it('devolve null quando o Asaas falha', async () => {
    const api = mockApi({ get: async () => { throw new Error('boom') } })
    expect(await openInvoiceOf(api, 's')).toBeNull()
  })
})
