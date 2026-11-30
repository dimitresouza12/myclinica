-- Tipo de documento "laudo_vet" (Laudo / Relatório Veterinário) na tabela de papel timbrado.
-- Só amplia a lista aceita pela CHECK; nenhuma linha existente muda.
ALTER TABLE public.clinic_document_templates DROP CONSTRAINT IF EXISTS clinic_document_templates_type_check;
ALTER TABLE public.clinic_document_templates
  ADD CONSTRAINT clinic_document_templates_type_check
  CHECK (type IN (
    'receita_comum', 'receita_especial', 'declaracao_comparecimento', 'atestado', 'laudo',
    'tcle', 'termo_imagem', 'laudo_vet'
  ));
-- ROLLBACK (apague antes as linhas com type = 'laudo_vet'): recriar a CHECK sem 'laudo_vet'.
