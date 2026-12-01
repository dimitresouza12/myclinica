'use client'
import { Icon } from '@/components/ui/Icon'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorNotice } from '@/components/ui/ErrorNotice'
import { SearchInput } from '@/components/ui/SearchInput'
import { Skeleton } from '@/components/ui/Skeleton'
import btn from '@/components/ui/button.module.css'
import { listTimeLabel } from '@/lib/whatsapp/inbox'
import type { useTeamMessageSearch } from '@/hooks/useTeamChat'
import { TEAM_SEARCH_MIN } from '@/hooks/useTeamChat'
import {
  arrangeChannelViews, availableFilters, lastPreview, memberRoleLabel, normalizeSearch, unreadByFilter, type ChannelFilter, type ChannelView,
} from '@/lib/teamChat/format'
import type { TeamDirectoryEntry, TeamMessage } from '@/lib/teamChat/types'
import { ChannelAvatar } from './ChannelAvatar'
import { MessageSearchResults } from './MessageSearchResults'
import { PresenceDot } from './PresenceDot'
import { PushPrompt } from './PushPrompt'
import styles from './ChatEquipe.module.css'

interface Props {
  views: ChannelView[]
  directory: TeamDirectoryEntry[]
  meId: string | null
  loading: boolean
  error: boolean
  onRetry: () => void
  selectedId: string | null
  query: string
  onQuery: (q: string) => void
  now: Date
  timezone: string
  onSelect: (view: ChannelView) => void
  onNewChat: () => void
  /** filtro da lista (só em memória: quem guarda é a tela); vale 'all' quando o filtro escolhido deixa de existir */
  filter: ChannelFilter
  onFilter: (f: ChannelFilter) => void
  search: ReturnType<typeof useTeamMessageSearch>
  onPickMessage: (m: TeamMessage) => void
  /** logins online agora (clinic_user_id) */
  online: ReadonlySet<string>
  /** colegas ativos (sem o próprio login): os que ainda não têm conversa direta aparecem no bloco "Equipe" */
  colleagues: TeamDirectoryEntry[]
  /** colega cuja conversa está sendo aberta agora (desliga os outros toques) */
  openingId: string | null
  onOpenColleague: (clinicUserId: string) => void
}

export function ChannelList(p: Props) {
  const q = normalizeSearch(p.query)
  // uma busca só: acha conversas pelo nome e, logo abaixo, mensagens pelo texto
  const searchingMessages = p.query.trim().length >= TEAM_SEARCH_MIN
  const channelTitles = new Map(p.views.map(v => [v.channel.id, v.title]))
  const filters = availableFilters(p.views)
  const filter: ChannelFilter = filters.some(f => f.value === p.filter) ? p.filter : 'all'
  const visible = arrangeChannelViews(p.views, filter, q)
  const unreadChips = unreadByFilter(p.views)
  // colegas sem conversa direta ainda: um toque abre a conversa (quem já tem conversa a vê na lista acima)
  const withDirect = new Set(p.views.filter(v => v.channel.kind === 'direct' && v.otherUserId).map(v => v.otherUserId))
  const showColleagues = !p.loading && !p.error && (filter === 'all' || filter === 'direct')
  const colleagues = showColleagues
    ? p.colleagues
      .filter(c => !withDirect.has(c.clinic_user_id) && (!q || normalizeSearch(c.display_name).includes(q)))
      .sort((a, b) => Number(p.online.has(b.clinic_user_id)) - Number(p.online.has(a.clinic_user_id)) || a.display_name.localeCompare(b.display_name, 'pt-BR'))
    : []

  return (
    <div className={`${styles.pane} ${styles.list}`}>
      <div className={styles.listHead}>
        <div className={styles.listActions}>
          <button type="button" className={btn.primary} onClick={p.onNewChat} disabled={p.loading || p.error}>
            <Icon name="plus" size={16} />Nova conversa
          </button>
        </div>
        <SearchInput placeholder="Buscar conversa ou mensagem" value={p.query} onChange={p.onQuery} />
        <PushPrompt />
        {filters.length > 0 && (
          <div className={styles.filterRow} role="group" aria-label="Filtrar conversas">
            {filters.map(f => {
              const on = filter === f.value
              const n = f.value === 'all' ? 0 : unreadChips[f.value]
              return (
                <button
                  key={f.value}
                  type="button"
                  className={`${styles.modeBtn} ${styles.filterChip} ${on ? styles.modeBtnOn : ''}`}
                  aria-pressed={on}
                  onClick={() => p.onFilter(f.value)}
                >
                  {f.label}
                  {n > 0 && <span className={styles.chipCount} aria-label={`${n} não lidas`}>{n > 99 ? '99+' : n}</span>}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className={styles.convs}>
        {p.error && (
          <div className={styles.listError}>
            <ErrorNotice message="Não foi possível carregar as conversas." onRetry={p.onRetry} />
          </div>
        )}

        {p.loading && !p.error && (
          <div className={styles.convSkelList} aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className={styles.convSkel}>
                <Skeleton width={40} height={40} radius="50%" />
                <span className={styles.convSkelText}>
                  <Skeleton width={i % 2 ? '55%' : '70%'} height={14} />
                  <Skeleton width={i % 2 ? '80%' : '60%'} height={12} />
                </span>
              </div>
            ))}
          </div>
        )}

        {!p.loading && !p.error && p.views.length === 0 && colleagues.length === 0 && (
          <EmptyState
            compact
            icon="chat"
            title="Nenhuma conversa ainda"
            description="Toque em Nova conversa para falar com um colega, ou em Novo grupo para reunir várias pessoas."
          />
        )}

        {!p.loading && !p.error && p.views.length > 0 && visible.length === 0 && colleagues.length === 0 && !searchingMessages && (
          <EmptyState
            compact
            icon={filter === 'unread' ? 'check' : 'search'}
            title={filter === 'unread' ? 'Nenhuma conversa não lida' : 'Nenhuma conversa encontrada'}
            description={filter === 'unread' ? 'Você está em dia com a equipe.' : filter === 'all' ? 'Tente outro nome.' : 'Tente outro nome ou outro filtro.'}
          />
        )}

        {visible.map(v => {
          const selected = v.channel.id === p.selectedId
          const hasUnread = v.unread > 0
          const kindTag = v.channel.kind === 'area' ? 'Área' : v.channel.kind === 'group' ? 'Grupo' : null
          return (
            <button
              key={v.channel.id}
              type="button"
              className={`${styles.conv} ${selected ? styles.convOn : ''} ${hasUnread && !v.muted ? styles.unreadRow : ''}`}
              aria-current={selected || undefined}
              onClick={() => p.onSelect(v)}
            >
              <ChannelAvatar kind={v.channel.kind} name={v.avatarName} avatar={v.avatarData} />
              <span className={styles.mid}>
                <span className={styles.l1}>
                  <span className={styles.nmRow}>
                    <span className={styles.nm}>{v.title}</span>
                    {kindTag && <span className={styles.kindTag}>{kindTag}</span>}
                    {v.otherUserId && p.online.has(v.otherUserId) && <PresenceDot />}
                  </span>
                  {v.last && <span className={styles.tm}>{listTimeLabel(new Date(v.last.created_at), p.now, p.timezone)}</span>}
                </span>
                <span className={styles.l2}>
                  <span className={styles.pv}>{lastPreview(v, p.meId, p.directory)}</span>
                  <span className={styles.l2End}>
                    {v.readOnly === 'admin' && <span className={styles.readOnlyTag}>Somente leitura</span>}
                    {v.muted && (
                      <span className={styles.mutedMark}>
                        <Icon name="bell" size={14} />
                        <span className={styles.srOnly}>Silenciada</span>
                      </span>
                    )}
                    {hasUnread && (
                      <span className={`${styles.badge} ${v.muted ? styles.badgeMuted : ''}`} aria-label={`${v.unread} não lidas`}>
                        {v.unread > 99 ? '99+' : v.unread}
                      </span>
                    )}
                  </span>
                </span>
              </span>
            </button>
          )
        })}

        {colleagues.length > 0 && (
          <>
            <div className={styles.sectionLabel} id="team-colleagues-label">Equipe</div>
            <div role="group" aria-labelledby="team-colleagues-label">
              {colleagues.map(c => (
                <button
                  key={c.clinic_user_id}
                  type="button"
                  className={styles.conv}
                  onClick={() => p.onOpenColleague(c.clinic_user_id)}
                  disabled={!!p.openingId}
                  aria-busy={p.openingId === c.clinic_user_id || undefined}
                  aria-label={`Conversar com ${c.display_name}`}
                >
                  <ChannelAvatar kind="direct" name={c.display_name} avatar={c.avatar_data} />
                  <span className={styles.mid}>
                    <span className={styles.l1}>
                      <span className={styles.nmRow}>
                        <span className={styles.nm}>{c.display_name}</span>
                        {p.online.has(c.clinic_user_id) && <PresenceDot />}
                      </span>
                    </span>
                    <span className={styles.l2}>
                      <span className={styles.pv}>{p.openingId === c.clinic_user_id ? 'Abrindo…' : memberRoleLabel(c)}</span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {searchingMessages && !p.loading && !p.error && (
          <>
            <div className={styles.sectionLabel} id="team-messages-label">Mensagens</div>
            <MessageSearchResults
              embedded
              term={p.search.term}
              active={p.search.active}
              waiting={p.search.waiting}
              loading={p.search.isLoading}
              error={p.search.isError}
              onRetry={() => { void p.search.refetch() }}
              results={p.search.data}
              more={p.search.more}
              directory={p.directory}
              meId={p.meId}
              channelTitle={id => channelTitles.get(id) ?? null}
              now={p.now}
              timezone={p.timezone}
              onPick={p.onPickMessage}
            />
          </>
        )}
      </div>
    </div>
  )
}
