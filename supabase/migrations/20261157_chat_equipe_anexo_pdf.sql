-- ═══════════════════════════════════════════════════════════════════════════
-- CHAT DA EQUIPE — anexo de PDF (exames, guias) | 2026-12-01 | Projeto Supabase: siohvtgbomvcprbzfamr
-- Depende de: 20261123_chat_equipe_anexos.sql.
--
-- MUDANÇA (aditiva):
--   1. Bucket team-chat: aceita application/pdf; limite do bucket sobe para 5 MB (o limite POR TIPO fica na RPC:
--      imagem 600 KB, áudio 1,5 MB, PDF 5 MB).
--   2. team_message_attachments: kind aceita 'file' (só application/pdf); coluna nova file_name (nome original, ≤ 120).
--   3. team_send_attachment_message: nova versão com p_file_name e limites por tipo (a assinatura de 10 parâmetros sai;
--      o app chama por nome, e p_file_name tem default).
-- A expiração (15 dias), a limpeza (service_role) e as policies de Storage valem para o PDF sem mudança (são por caminho).
--
-- ROLLBACK (à mão): recriar a RPC da 20261123; ALTER TABLE ... DROP COLUMN file_name; recolocar as constraints sem 'file'
--   (antes, apagar/expirar anexos kind='file'); UPDATE storage.buckets SET file_size_limit=1572864, allowed_mime_types=<5 tipos antigos>.
-- ═══════════════════════════════════════════════════════════════════════════

UPDATE storage.buckets
   SET file_size_limit = 5242880,
       allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'audio/webm', 'audio/ogg', 'audio/mp4', 'application/pdf']
 WHERE id = 'team-chat';

ALTER TABLE public.team_message_attachments
  ADD COLUMN IF NOT EXISTS file_name text;

ALTER TABLE public.team_message_attachments DROP CONSTRAINT IF EXISTS team_attachments_file_name_len;
ALTER TABLE public.team_message_attachments ADD CONSTRAINT team_attachments_file_name_len
  CHECK (file_name IS NULL OR char_length(file_name) BETWEEN 1 AND 120);

ALTER TABLE public.team_message_attachments DROP CONSTRAINT IF EXISTS team_message_attachments_kind_check;
ALTER TABLE public.team_message_attachments ADD CONSTRAINT team_message_attachments_kind_check
  CHECK (kind IN ('image', 'audio', 'file'));

ALTER TABLE public.team_message_attachments DROP CONSTRAINT IF EXISTS team_attachments_kind_mime;
ALTER TABLE public.team_message_attachments ADD CONSTRAINT team_attachments_kind_mime CHECK (
  (kind = 'image' AND mime IN ('image/webp', 'image/jpeg'))
  OR (kind = 'audio' AND mime IN ('audio/webm', 'audio/ogg', 'audio/mp4'))
  OR (kind = 'file'  AND mime = 'application/pdf')
);

COMMENT ON COLUMN public.team_message_attachments.file_name IS 'Nome original do arquivo (só kind=file, PDF); exibido na bolha.';

DROP FUNCTION IF EXISTS public.team_send_attachment_message(uuid, text, text, text, integer, integer, integer, integer, text, uuid);

CREATE OR REPLACE FUNCTION public.team_send_attachment_message(
  p_channel_id   uuid,
  p_kind         text,
  p_storage_path text,
  p_mime         text,
  p_size_bytes   integer,
  p_width        integer DEFAULT NULL,
  p_height       integer DEFAULT NULL,
  p_duration_ms  integer DEFAULT NULL,
  p_body         text    DEFAULT '',
  p_reply_to     uuid    DEFAULT NULL,
  p_file_name    text    DEFAULT NULL
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c_max_image_bytes CONSTANT integer := 614400;
  c_max_audio_bytes CONSTANT integer := 1572864;
  c_max_file_bytes  CONSTANT integer := 5242880;
  c_max_audio_ms    CONSTANT integer := 300000;
  v_max     integer;
  v_me      uuid := public.team_my_member_id();
  v_clinic  uuid := public.get_my_clinic_id();
  v_body    text := COALESCE(p_body, '');
  v_name    text := NULLIF(btrim(COALESCE(p_file_name, '')), '');
  v_prefix  text;
  v_rest    text;
  v_obj     record;
  v_size    bigint;
  v_obj_mime text;
  v_existing uuid;
  v_msg     uuid;
BEGIN
  IF v_me IS NULL OR v_clinic IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.team_clinic_has_chat(v_clinic) THEN
    RAISE EXCEPTION 'chat_disabled' USING ERRCODE = '42501';
  END IF;
  IF p_channel_id IS NULL OR NOT public.team_channel_writable(p_channel_id, v_clinic) THEN
    RAISE EXCEPTION 'channel_not_writable' USING ERRCODE = '42501';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('image', 'audio', 'file') THEN
    RAISE EXCEPTION 'invalid_attachment_kind' USING ERRCODE = '22023';
  END IF;
  IF p_mime IS NULL
     OR NOT ((p_kind = 'image' AND p_mime IN ('image/webp', 'image/jpeg'))
          OR (p_kind = 'audio' AND p_mime IN ('audio/webm', 'audio/ogg', 'audio/mp4'))
          OR (p_kind = 'file'  AND p_mime = 'application/pdf')) THEN
    RAISE EXCEPTION 'invalid_attachment_mime' USING ERRCODE = '22023';
  END IF;
  v_max := CASE p_kind WHEN 'image' THEN c_max_image_bytes WHEN 'audio' THEN c_max_audio_bytes ELSE c_max_file_bytes END;
  IF p_size_bytes IS NULL OR p_size_bytes <= 0 THEN
    RAISE EXCEPTION 'invalid_attachment_size' USING ERRCODE = '22023';
  END IF;
  IF p_size_bytes > v_max THEN
    RAISE EXCEPTION 'attachment_too_large' USING ERRCODE = '22023';
  END IF;
  IF p_kind = 'audio' AND p_duration_ms IS NOT NULL AND (p_duration_ms <= 0 OR p_duration_ms > c_max_audio_ms) THEN
    RAISE EXCEPTION 'invalid_attachment_duration' USING ERRCODE = '22023';
  END IF;
  IF (p_width IS NOT NULL AND (p_width <= 0 OR p_width > 20000))
     OR (p_height IS NOT NULL AND (p_height <= 0 OR p_height > 20000)) THEN
    RAISE EXCEPTION 'invalid_attachment_dimensions' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_body) > 4000 THEN
    RAISE EXCEPTION 'invalid_body' USING ERRCODE = '22023';
  END IF;
  IF v_name IS NOT NULL AND char_length(v_name) > 120 THEN
    v_name := left(v_name, 120);
  END IF;

  v_prefix := v_clinic::text || '/' || p_channel_id::text || '/';
  IF p_storage_path IS NULL OR NOT starts_with(p_storage_path, v_prefix) THEN
    RAISE EXCEPTION 'invalid_attachment_path' USING ERRCODE = '22023';
  END IF;
  v_rest := substr(p_storage_path, char_length(v_prefix) + 1);
  IF v_rest = '' OR position('/' IN v_rest) > 0 OR char_length(v_rest) > 200 THEN
    RAISE EXCEPTION 'invalid_attachment_path' USING ERRCODE = '22023';
  END IF;

  SELECT a.message_id INTO v_existing
  FROM public.team_message_attachments a
  JOIN public.team_messages msg ON msg.id = a.message_id
  WHERE a.storage_path = p_storage_path
    AND a.clinic_id = v_clinic
    AND msg.sender_clinic_user_id = v_me;
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  SELECT o.metadata, o.owner_id INTO v_obj
  FROM storage.objects o
  WHERE o.bucket_id = 'team-chat' AND o.name = p_storage_path;
  IF NOT FOUND OR (v_obj.owner_id IS NOT NULL AND v_obj.owner_id <> auth.uid()::text) THEN
    RAISE EXCEPTION 'attachment_not_found' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(v_obj.metadata->>'size', '') ~ '^[0-9]+$' THEN
    v_size := (v_obj.metadata->>'size')::bigint;
    IF v_size <= 0 THEN
      RAISE EXCEPTION 'invalid_attachment_size' USING ERRCODE = '22023';
    END IF;
    IF v_size > v_max THEN
      RAISE EXCEPTION 'attachment_too_large' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_size := p_size_bytes;
  END IF;
  v_obj_mime := lower(btrim(split_part(COALESCE(v_obj.metadata->>'mimetype', ''), ';', 1)));
  IF v_obj_mime <> '' AND v_obj_mime <> p_mime THEN
    RAISE EXCEPTION 'invalid_attachment_mime' USING ERRCODE = '22023';
  END IF;

  IF p_reply_to IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.team_messages r WHERE r.id = p_reply_to AND r.channel_id = p_channel_id
     ) THEN
    RAISE EXCEPTION 'reply_not_found' USING ERRCODE = '22023';
  END IF;

  BEGIN
    INSERT INTO public.team_messages
      (channel_id, clinic_id, sender_clinic_user_id, body, reply_to_id, has_attachment)
    VALUES
      (p_channel_id, v_clinic, v_me, v_body, p_reply_to, true)
    RETURNING id INTO v_msg;

    INSERT INTO public.team_message_attachments
      (message_id, channel_id, clinic_id, kind, storage_path, mime, size_bytes,
       width, height, duration_ms, file_name, expires_at)
    VALUES
      (v_msg, p_channel_id, v_clinic, p_kind, p_storage_path, p_mime, v_size::integer,
       CASE WHEN p_kind = 'image' THEN p_width  END,
       CASE WHEN p_kind = 'image' THEN p_height END,
       CASE WHEN p_kind = 'audio' THEN p_duration_ms END,
       CASE WHEN p_kind = 'file'  THEN v_name END,
       now() + public.team_attachment_retention_days() * interval '1 day');
  EXCEPTION WHEN unique_violation THEN
    SELECT a.message_id INTO v_existing
    FROM public.team_message_attachments a
    JOIN public.team_messages msg ON msg.id = a.message_id
    WHERE a.storage_path = p_storage_path AND a.clinic_id = v_clinic AND msg.sender_clinic_user_id = v_me;
    IF v_existing IS NULL THEN
      RAISE EXCEPTION 'attachment_not_found' USING ERRCODE = '22023';
    END IF;
    RETURN v_existing;
  END;

  RETURN v_msg;
END;
$function$;

REVOKE ALL ON FUNCTION public.team_send_attachment_message(uuid, text, text, text, integer, integer, integer, integer, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_send_attachment_message(uuid, text, text, text, integer, integer, integer, integer, text, uuid, text) TO authenticated, service_role;
