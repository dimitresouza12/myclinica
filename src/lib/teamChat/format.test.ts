import { describe, expect, it } from 'vitest'
import { arrangeChannelViews, availableFilters, matchesChannelFilter, normalizeSearch, readReceiptLabel, unreadByFilter, type ChannelView } from './format'
import type { TeamChannelKind } from './types'

function view(id: string, kind: TeamChannelKind, title: string, opts: { at?: string; unread?: number; muted?: boolean } = {}): ChannelView {
  return {
    channel: { id, clinic_id: 'c', kind, specialty_type: null, name: title, direct_key: null, created_by: null, archived_at: null, created_at: '2026-01-01T00:00:00Z' },
    title,
    subtitle: '',
    avatarName: title,
    otherUserId: null,
    members: [],
    isMember: true,
    readOnly: null,
    muted: !!opts.muted,
    unread: opts.unread ?? 0,
    last: opts.at
      ? { id: `m-${id}`, channel_id: id, sender_clinic_user_id: null, body: 'oi', created_at: opts.at, deleted_at: null, has_attachment: false }
      : null,
  }
}

const ids = (list: ChannelView[]) => list.map(v => v.channel.id)

describe('arrangeChannelViews', () => {
  it('mistura todos os tipos pela mensagem mais recente', () => {
    const list = [
      view('g', 'group', 'Plantão', { at: '2026-05-01T10:00:00Z' }),
      view('d', 'direct', 'Ana', { at: '2026-05-03T10:00:00Z' }),
      view('a', 'area', 'Dentística', { at: '2026-05-02T10:00:00Z' }),
    ]
    expect(ids(arrangeChannelViews(list, 'all'))).toEqual(['d', 'a', 'g'])
  })

  it('o Geral fica fixo no topo, mesmo com mensagem mais antiga', () => {
    const list = [
      view('d', 'direct', 'Ana', { at: '2026-05-03T10:00:00Z' }),
      view('ge', 'general', 'Geral', { at: '2026-05-01T10:00:00Z' }),
    ]
    expect(ids(arrangeChannelViews(list, 'all'))).toEqual(['ge', 'd'])
  })

  it('manda canais sem mensagem para o fim, por tipo e depois por nome', () => {
    const list = [
      view('g2', 'group', 'Zeladoria'),
      view('d1', 'direct', 'Bruno'),
      view('a1', 'area', 'Clínica geral'),
      view('g1', 'group', 'Almoço'),
      view('ge', 'general', 'Geral'),
      view('d2', 'direct', 'Ana'),
      view('rec', 'direct', 'Zé', { at: '2026-05-01T10:00:00Z' }),
    ]
    expect(ids(arrangeChannelViews(list, 'all'))).toEqual(['ge', 'rec', 'a1', 'd2', 'd1', 'g1', 'g2'])
  })

  it('empate de horário cai para o nome', () => {
    const at = '2026-05-01T10:00:00Z'
    const list = [view('b', 'direct', 'Bia', { at }), view('a', 'direct', 'Ana', { at })]
    expect(ids(arrangeChannelViews(list, 'all'))).toEqual(['a', 'b'])
  })

  it('não altera a lista recebida', () => {
    const list = [view('x', 'group', 'B'), view('y', 'group', 'A')]
    arrangeChannelViews(list, 'all')
    expect(ids(list)).toEqual(['x', 'y'])
  })

  it('filtra por tipo; o Geral não entra em Áreas', () => {
    const list = [
      view('d', 'direct', 'Ana', { at: '2026-05-01T10:00:00Z' }),
      view('g', 'group', 'Plantão', { at: '2026-05-02T10:00:00Z' }),
      view('a', 'area', 'Dentística', { at: '2026-05-03T10:00:00Z' }),
      view('ge', 'general', 'Geral', { at: '2026-05-04T10:00:00Z' }),
    ]
    expect(ids(arrangeChannelViews(list, 'direct'))).toEqual(['d'])
    expect(ids(arrangeChannelViews(list, 'group'))).toEqual(['g'])
    expect(ids(arrangeChannelViews(list, 'area'))).toEqual(['a'])
  })

  it('filtra por não lidas, sem as silenciadas', () => {
    const list = [
      view('d1', 'direct', 'Ana', { unread: 1 }),
      view('d2', 'direct', 'Bia', { unread: 4, muted: true }),
      view('g', 'group', 'Plantão'),
    ]
    expect(ids(arrangeChannelViews(list, 'unread'))).toEqual(['d1'])
  })

  it('busca por nome (sem acento, sem caixa) em conjunto com o filtro', () => {
    const list = [
      view('d', 'direct', 'Ação Rápida'),
      view('g', 'group', 'Acao do plantão'),
      view('x', 'group', 'Outro'),
    ]
    const q = normalizeSearch('ACAO')
    expect(ids(arrangeChannelViews(list, 'all', q))).toEqual(['d', 'g'])
    expect(ids(arrangeChannelViews(list, 'group', q))).toEqual(['g'])
    expect(arrangeChannelViews(list, 'direct', normalizeSearch('plantao'))).toEqual([])
  })
})

describe('matchesChannelFilter', () => {
  it('todas aceita qualquer tipo', () => {
    for (const k of ['general', 'area', 'direct', 'group'] as const) expect(matchesChannelFilter(view('x', k, 'X'), 'all')).toBe(true)
  })
  it('direta e grupo só casam com o próprio tipo', () => {
    expect(matchesChannelFilter(view('x', 'direct', 'X'), 'group')).toBe(false)
    expect(matchesChannelFilter(view('x', 'group', 'X'), 'direct')).toBe(false)
    expect(matchesChannelFilter(view('x', 'general', 'X'), 'direct')).toBe(false)
    expect(matchesChannelFilter(view('x', 'general', 'X'), 'area')).toBe(false)
  })
})

describe('availableFilters', () => {
  const six = (extra: ChannelView[] = []) => [
    view('ge', 'general', 'Geral'),
    view('d1', 'direct', 'Ana'),
    view('d2', 'direct', 'Bia'),
    view('d3', 'direct', 'Caio'),
    view('d4', 'direct', 'Dani'),
    view('d5', 'direct', 'Edu'),
    ...extra,
  ]
  it('não mostra filtro numa lista curta', () => {
    expect(availableFilters([view('ge', 'general', 'Geral'), view('d', 'direct', 'Ana')])).toEqual([])
    expect(availableFilters(six().slice(0, 5))).toEqual([])
  })
  it('com 6 conversas mostra só os tipos que existem', () => {
    expect(availableFilters(six()).map(f => f.value)).toEqual(['all', 'unread', 'direct'])
    expect(availableFilters(six([view('g', 'group', 'Plantão')])).map(f => f.value)).toEqual(['all', 'unread', 'direct', 'group'])
    expect(availableFilters(six([view('a', 'area', 'Dentística')])).map(f => f.value)).toEqual(['all', 'unread', 'direct', 'area'])
  })
})

describe('unreadByFilter', () => {
  it('soma não lidas por chip e ignora conversas silenciadas', () => {
    const list = [
      view('d1', 'direct', 'Ana', { unread: 2 }),
      view('d2', 'direct', 'Bia', { unread: 5, muted: true }),
      view('g', 'group', 'Plantão', { unread: 3 }),
      view('a', 'area', 'Dentística', { unread: 1 }),
      view('ge', 'general', 'Geral', { unread: 4 }),
      view('z', 'group', 'Sem novidade'),
    ]
    expect(unreadByFilter(list)).toEqual({ all: 10, unread: 10, direct: 2, group: 3, area: 1 })
  })
})

describe('readReceiptLabel', () => {
  const mem = (id: string, readAt: string) => ({ channel_id: 'c', clinic_user_id: id, last_read_at: readAt, muted: false })
  const sentAt = '2026-05-01T10:00:00Z'
  const before = '2026-05-01T09:00:00Z'
  const after = '2026-05-01T10:05:00Z'

  it('conversa direta: Enviada até o outro abrir, depois Lida', () => {
    const base = { kind: 'direct' as const, sentAt, meId: 'me' }
    expect(readReceiptLabel({ ...base, members: [mem('me', after), mem('ana', before)] })).toBe('Enviada')
    expect(readReceiptLabel({ ...base, members: [mem('me', after), mem('ana', after)] })).toBe('Lida')
  })
  it('grupo ou Geral: conta quantos leram, sem contar a mim', () => {
    const base = { kind: 'general' as const, sentAt, meId: 'me' }
    expect(readReceiptLabel({ ...base, members: [mem('me', after), mem('a', before), mem('b', before)] })).toBe('Enviada')
    expect(readReceiptLabel({ ...base, members: [mem('me', before), mem('a', after), mem('b', before)] })).toBe('Lida por 1 de 2')
    expect(readReceiptLabel({ ...base, members: [mem('me', before), mem('a', after), mem('b', after)] })).toBe('Lida por todos')
  })
  it('sem outros participantes não mostra nada', () => {
    expect(readReceiptLabel({ kind: 'group', sentAt, meId: 'me', members: [mem('me', after)] })).toBeNull()
    expect(readReceiptLabel({ kind: 'group', sentAt, meId: 'me', members: [] })).toBeNull()
  })
})
