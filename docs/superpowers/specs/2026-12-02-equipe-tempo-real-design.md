# Integração da equipe em tempo real — design

Data: 2026-12-02. Decisões do Dimitre: foco em tempo real; aviso na tela com som curto em qualquer tela; avisos de
paciente chegou, chamar paciente, atendimento finalizado e mudanças na agenda; abordagem "tabela de eventos
alimentada por gatilho no banco". "Pode fazer tudo" (aprovação geral dada em 2026-12-02).

## Problema

Hoje só chat, CRM e WhatsApp usam Realtime. Quando a recepção marca "paciente chegou", o profissional só vê
quando recarrega a Agenda (cache de 3 a 5 minutos). O inverso vale para "chamar" e "finalizar". Além disso, mudar
a permissão de alguém só vale no próximo login.

## Banco

Tabela `team_events` (migração `20261164_team_events.sql`):

- `id`, `clinic_id`, `appointment_id`, `professional_id`, `type`, `actor_user_id`, `payload jsonb`, `created_at`.
- Tipos: `chegou`, `chamado`, `finalizado`, `agendado`, `remarcado`, `cancelado`.
- Gatilho `AFTER INSERT OR UPDATE OR DELETE` em `appointments` (SECURITY DEFINER, `search_path = public`):
  - ignora `status = 'bloqueado'`;
  - só gera aviso quando a consulta é de hoje (Brasília), antes ou depois da mudança;
  - no máximo um evento por mudança, prioridade: finalizado, chamado, chegou, cancelado/faltou/exclusão,
    remarcado (horário ou profissional mudou), agendado (inserção);
  - ator = `auth.uid()`; vazio = automação (WhatsApp, agendamento online);
  - `payload`: `patient_name`, `procedure_name`, `professional_name`, `scheduled_at`, `old_scheduled_at`,
    `actor_name`.
  - apaga, da mesma clínica, eventos com mais de 7 dias (índice em `clinic_id, created_at`), sem depender de cron.
- RLS (SELECT apenas; sem INSERT/UPDATE/DELETE para o app):
  - mesma clínica (`get_my_clinic_id()`), e `has_module_perm('agenda')` ou admin;
  - profissional com acesso separado vê só os eventos das próprias consultas (`professional_id = get_my_professional_id()`),
    admin e recepção veem todos (mesma regra de `restrict_agenda_by_professional`).
- Tabela adicionada a `supabase_realtime`.

## Cliente

- `src/lib/equipe/events.ts`: tipos, texto do aviso (`eventText`) e regra de quem recebe (`shouldNotify`), funções puras
  com teste.
- `src/hooks/useTeamEvents.ts`: um canal Realtime `team-events-<clínica>-<uuid>` em `team_events`
  (`clinic_id=eq.<clínica>`), montado uma vez na barra lateral (como o chat). A cada evento:
  1. invalida `['agenda', clinic]` e `['dashboard', clinic]` (a Agenda atualiza sozinha, também para consultas de outros dias);
  2. se o evento é de outra pessoa (`actor_user_id !== meu id`), mostra `showToast` e toca `playChime`;
  3. ao reconectar ou voltar à aba, invalida a agenda (rede de segurança).
- Aviso: "Paciente X chegou (Dra. Y)", "Chamado: Paciente X", "Atendimento de X finalizado", "X agendou/remarcou/cancelou ...".
  Quem recebe, além da regra de RLS: chegou e chamado vão ao profissional da consulta e à recepção; finalizado vai à
  recepção; agenda (agendado/remarcado/cancelado) vai ao profissional afetado e à recepção. Admin vê todos. O aviso
  leva à Agenda.
- Permissões: `clinic_user_permissions` não está no Realtime, então `usePermissionsStore` passa a recarregar
  `get_my_permissions` ao voltar à aba (no máximo uma vez por minuto). Sem novo login para a mudança valer.
- Concorrência: ações de atendimento já usam `expectedStatuses`; o aviso de "outra pessoa mudou isto" aparece pelo
  evento e a Agenda recarrega, evitando editar com dado velho.

## Erros e testes

- Falha do canal não bloqueia nada: a Agenda segue com o cache normal e o refresh ao voltar à aba.
- Tabela ausente (migração não aplicada): o canal simplesmente não recebe eventos; sem erro na tela.
- Testes: vitest do texto e da regra de destino; no banco, simular mudanças de status e ver os eventos gerados e a
  RLS por papel; no navegador, duas contas (admin QA e recepção QA) vendo o aviso.

## Fora do escopo

Presença de quem está na recepção, chat por consulta, histórico de eventos em tela, push no celular fechado.
