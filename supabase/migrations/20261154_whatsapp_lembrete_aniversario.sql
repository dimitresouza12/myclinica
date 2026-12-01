-- ═══════════════════════════════════════════════════════════════════════════
-- WHATSAPP — interruptores separados: confirmação, lembrete e aniversário
-- Criado em: 2026-11-30
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Antes: um interruptor só (confirm_enabled) e um modo (vespera | no_dia | ambos).
-- Agora: confirmação, lembrete e aniversário se ligam e desligam de forma independente,
-- cada um com o próprio texto. Tudo nasce DESLIGADO.
--
-- Não muda o que clínica nenhuma recebe hoje:
--   * confirm_enabled continua sendo o interruptor da confirmação;
--   * quem estava em 'ambos' (confirmação na véspera + lembrete no dia) passa a ter
--     confirm_mode = 'vespera' e lembrete_enabled = confirm_enabled, com o mesmo texto;
--   * a CHECK de confirm_mode continua aceitando 'ambos' (linhas e telas antigas não quebram).
--
-- Aniversário: a rotina embutida (run-confirmations) envia no dia, uma vez por paciente por ano.
-- A tabela aniversario_envios é a trava contra envio duplicado: UNIQUE (clinic_id, patient_id, ano).
-- ESCRITA só pelo servidor (service role); a clínica só lê as próprias linhas.

ALTER TABLE public.clinic_whatsapp
  ADD COLUMN IF NOT EXISTS lembrete_enabled      boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lembrete_template     text    NOT NULL DEFAULT
    'Olá, {paciente}! Lembrete: sua consulta na {clinica} é {data} às {hora}{com_profissional}.',
  ADD COLUMN IF NOT EXISTS aniversario_enabled   boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS aniversario_send_time time    NOT NULL DEFAULT '09:00',
  ADD COLUMN IF NOT EXISTS aniversario_template  text    NOT NULL DEFAULT
    'Parabéns, {paciente}! A equipe da {clinica} deseja a você um dia muito feliz e com muita saúde.';

-- 'ambos' → confirmação (véspera) + lembrete, com o texto que a clínica já usava.
-- Só mexe nas linhas ainda em 'ambos': rodar de novo não altera nada.
UPDATE public.clinic_whatsapp
   SET lembrete_enabled  = confirm_enabled,
       lembrete_template = message_template,
       confirm_mode      = 'vespera',
       updated_at        = now()
 WHERE confirm_mode = 'ambos';

CREATE TABLE IF NOT EXISTS public.aniversario_envios (
  id                    uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  clinic_id             uuid        NOT NULL REFERENCES public.clinics(id)  ON DELETE CASCADE,
  patient_id            uuid        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  -- ano do aniversário no fuso da clínica
  ano                   integer     NOT NULL,

  status                text        NOT NULL DEFAULT 'enviando'
                                    CHECK (status IN ('enviando', 'enviado', 'falhou')),

  to_jid                text,
  phone_key             text,
  provider_message_id   text,
  sent_at               timestamptz,
  error                 text,

  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

-- idempotência: um envio por paciente por ano, mesmo com a rotina rodando em paralelo
CREATE UNIQUE INDEX IF NOT EXISTS uq_aniversario_envios_once
  ON public.aniversario_envios (clinic_id, patient_id, ano);

-- aquecimento e pausa do número olham os envios e falhas recentes da clínica
CREATE INDEX IF NOT EXISTS idx_aniversario_envios_clinic_recent
  ON public.aniversario_envios (clinic_id, updated_at DESC);

ALTER TABLE public.aniversario_envios ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies
                 WHERE tablename = 'aniversario_envios' AND policyname = 'tenant_read_aniversario_envios') THEN
    CREATE POLICY "tenant_read_aniversario_envios" ON public.aniversario_envios
      FOR SELECT
      USING (clinic_id = public.get_my_clinic_id() OR public.is_superadmin());
  END IF;
END $$;

COMMENT ON TABLE public.aniversario_envios IS
  'Mensagens de aniversário enviadas pela rotina embutida. UNIQUE (clinic_id, patient_id, ano) impede envio duplicado. Escrita só pelo servidor.';
