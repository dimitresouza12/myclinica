-- ═══════════════════════════════════════════════════════════════════════════
-- CHAT DA EQUIPE — Web Push (aviso com o sistema fechado) | 2026-12-01 | Projeto Supabase: siohvtgbomvcprbzfamr
-- Guarda a inscrição de push de cada aparelho/navegador. Só o servidor (service_role, pelas rotas
-- /api/team-chat/push/*) lê e escreve: o navegador NÃO tem acesso à tabela (a chave de envio de outra pessoa
-- nunca passa por ele). Aditiva; não mexe em nenhuma tabela existente.
-- ROLLBACK: DROP TABLE IF EXISTS public.team_push_subscriptions;
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.team_push_subscriptions (
  id           uuid        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  clinic_id    uuid        NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  user_id      uuid        NOT NULL,           -- auth.users.id de quem ativou
  endpoint     text        NOT NULL UNIQUE,    -- URL do serviço de push do navegador (identifica o aparelho)
  p256dh       text        NOT NULL,
  auth         text        NOT NULL,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT team_push_endpoint_len CHECK (char_length(endpoint) BETWEEN 20 AND 2000)
);

CREATE INDEX IF NOT EXISTS idx_team_push_user ON public.team_push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_team_push_clinic ON public.team_push_subscriptions (clinic_id);

ALTER TABLE public.team_push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.team_push_subscriptions TO service_role;
-- (sem policy: RLS ligada e nenhum GRANT para anon/authenticated = negado; service_role ignora RLS)

COMMENT ON TABLE public.team_push_subscriptions IS
  'Chat da equipe: inscrições Web Push (uma por aparelho). Acesso só por service_role, nas rotas /api/team-chat/push/*.';
