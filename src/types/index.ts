export type ClinicType = 'odonto' | 'medico' | 'estetica' | 'vet' | 'fisio' | 'psico' | 'nutri' | 'fono' | 'to'
export type UserRole = 'recepcao' | 'auxiliar' | 'dentista' | 'medico' | 'profissional' | 'admin' | 'superadmin'
// 'arrived' (paciente chegou, aguardando) e 'in_progress' (em atendimento) são o fluxo de atendimento (migration 20261119_atendimento_fluxo.sql)
export type AppointmentStatus = 'agendado' | 'confirmado' | 'arrived' | 'in_progress' | 'concluido' | 'cancelado' | 'faltou' | 'bloqueado'
export type PaymentMethod = 'dinheiro' | 'pix' | 'cartao_credito' | 'cartao_debito' | 'convenio' | 'outro'

export type ClinicStatus = 'active' | 'inactive' | 'suspended' | 'pending' | 'trial'
// 'avancado' | 'basico' | 'plus' são planos legados — nenhuma clínica nova
// nasce com esses valores (ver src/lib/planCatalog.ts), mas ficam no union
// pra não quebrar leitura de registros antigos.
export type ClinicPlan = 'essencial' | 'completo' | 'equipe' | 'ilimitado' | 'completo_plus' | 'avancado' | 'basico' | 'plus'

export interface Clinic {
  id: string
  name: string
  slug: string
  clinic_type: ClinicType
  logo_url: string | null
  address: string | null
  phone: string | null
  email: string | null
  primary_color: string | null
  plan: string | null
  max_patients: number | null
  max_users: number | null
  // Preço mensal congelado pra essa clínica específica (ex: cliente antigo
  // que mudou de plano mas não de preço) — sobrepõe PLAN_CATALOG[plan].priceValue
  // só na geração de cobrança; não muda limite nem recursos do plano.
  custom_monthly_price: number | null
  is_multi_specialty: boolean
  specialties: ClinicType[]
  is_active: boolean
  status: ClinicStatus
  created_at: string
  trial_ends_at: string | null
  gcal_connected: boolean
  billing_phone: string | null
  billing_due_day: number | null
  billing_paid: boolean
  billing_overdue_since: string | null
  next_billing_date: string | null
  // Primeira cobrança combinada (assinatura de cartão cadastrada no fim do teste) e o valor cheio
  // da mensalidade quando a 1ª teve desconto. Colunas novas: podem não existir ainda no banco.
  billing_first_due?: string | null
  billing_promo_full_value?: number | null
  // Assinatura no Asaas (cartão ou Pix/boleto). Ausente/null = clínica sem assinatura.
  asaas_subscription_id?: string | null
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  // conta de demonstração: o login deixa escolher a área (coluna pode não existir ainda)
  demo_mode?: boolean
}

export interface SystemAlert {
  id: string
  message: string
  severity: 'info' | 'warning' | 'critical'
  is_active: boolean
  starts_at: string
  ends_at: string | null
  created_by: string | null
  created_at: string
}

export interface ClinicUser {
  id: string
  clinic_id: string
  user_id: string
  role: UserRole
  specialty_type: ClinicType | null
  display_name: string
  username: string
  is_active: boolean
  is_superadmin: boolean
  email: string | null
  cpf: string | null
  created_at: string
  clinics?: Clinic
}

export interface Patient {
  id: string
  clinic_id: string
  name: string
  phone: string | null
  email: string | null
  cpf: string | null
  rg: string | null
  birth_date: string | null
  gender: string | null
  address: string | null
  occupation: string | null
  emergency_contact: string | null
  referred_by: string | null
  registration_status: 'pending' | 'approved' | 'rejected' | null
  self_registered: boolean | null
  // Convênio/plano de saúde (texto livre + número da carteirinha). Serve de valor padrão ao lançar receita com
  // forma de pagamento = convênio e alimenta as guias TISS impressas e a produção (Financeiro > Convênios).
  convenio: string | null
  convenio_carteirinha: string | null
  // Colunas da migration 20261116_convenios.sql (ausentes até ela ser aplicada)
  insurance_plan_id?: string | null
  convenio_validade?: string | null
  convenio_titular?: string | null
  payer_name?: string | null
  payer_cpf?: string | null
  // Colunas da migration 20261120_patients_responsavel_legal.sql (ausentes até ela ser aplicada)
  guardian_name?: string | null
  guardian_cpf?: string | null
  guardian_relationship?: string | null
  guardian_phone?: string | null
  // vet fields
  pet_name: string | null
  pet_species: string | null
  pet_breed: string | null
  pet_weight: number | null
  pet_age: string | null
  pet_coat: string | null
  pet_neutered: boolean | null
  // Colunas da migration 20261111_vet_pet_fields_professional_rqe.sql (ausentes até ela ser aplicada)
  pet_sex?: 'macho' | 'femea' | null
  pet_birth_date?: string | null
  pet_microchip?: string | null
  // Coluna da migration 20261135_vet_internacao_exames.sql (ausente até ela ser aplicada): cadastro principal do tutor; vazio no próprio principal
  tutor_id?: string | null
  notes: string | null
  avatar_url: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Procedure {
  id: string
  clinic_id: string
  name: string
  price: number
  is_free: boolean
  category: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Appointment {
  id: string
  clinic_id: string
  patient_id: string | null
  professional_id: string | null
  procedure_name: string | null
  procedure_id: string | null
  procedure_price: number | null
  status: AppointmentStatus
  scheduled_at: string
  duration_minutes: number
  notes: string | null
  created_at: string
  gcal_event_id: string | null
  // motivo do encaixe fora da escala do profissional (coluna criada pela migration 20261104_agenda_escala.sql)
  extra_slot_reason?: string | null
  // quando o paciente chegou à clínica (coluna criada pela migration 20261104_agenda_escala.sql)
  arrived_at?: string | null
  // fluxo de atendimento (migration 20261119_atendimento_fluxo.sql; ausentes até ela ser aplicada). Nunca vão para o portal do paciente.
  called_at?: string | null
  started_at?: string | null
  finished_at?: string | null
  started_by?: string | null
  finished_by?: string | null
  // série recorrente e pacote de sessões (colunas da migration 20261113_agenda_series_pacotes.sql; ausentes até ela ser aplicada)
  series_id?: string | null
  series_index?: number | null
  package_id?: string | null
  // link da teleconsulta (migration 20261120_appointments_meeting_url.sql; ausente até ela ser aplicada)
  meeting_url?: string | null
  // marcado pelo paciente no link público /agendar/<slug> (migration 20261128_agendamento_online.sql; ausente até ela ser aplicada)
  booked_online?: boolean
  patients?: Pick<Patient, 'id' | 'name' | 'phone'> & { pet_name?: string | null; birth_date?: string | null }
  clinic_users?: Pick<ClinicUser, 'id' | 'display_name'>
  professionals?: Pick<Professional, 'id' | 'name'>
  procedures?: Pick<Procedure, 'id' | 'name' | 'price'>
}

export interface TreatmentPlanItem {
  id: string
  description: string
  value: number | null
  /** aprovação do paciente, item a item (orçamento odontológico); ausente = pendente */
  approval?: 'pendente' | 'aprovado' | 'recusado'
}

export interface OdontogramHistoryEntry { at: string; tooth: number; face?: string; status: string; by: string; planned?: boolean }

export interface MedicalRecord {
  id: string
  clinic_id: string
  patient_id: string
  // Namespaced por área (Bloco B) — ex: {"odonto": {"a-queixa": "..."}}.
  // Cada profissional lê/escreve só o namespace da própria área; ver
  // TabFicha.tsx e a migration 20260806_medical_records_namespace_by_area.
  // Partial porque só as áreas que já atenderam esse paciente têm namespace.
  anamnesis: Partial<Record<ClinicType, Record<string, string>>>
  clinical_exam: Partial<Record<ClinicType, Record<string, string>>>
  treatment_plan: string | null
  // Itens do orçamento (serviço + valor) — o texto livre de treatment_plan
  // continua existindo como observação geral, ver TabFicha.tsx.
  treatment_plan_items: TreatmentPlanItem[]
  contract_text: string | null
  // dentes pelo número FDI, mais `_history` com as mudanças salvas (data, dente, face, condição, profissional)
  odontogram: Record<string, string | { status: string; surfaces?: Record<string, string>; note?: string; planned?: Record<string, boolean>; endo?: number[]; pin?: number[]; bracket?: boolean } | OdontogramHistoryEntry[]>
  vaccinations: unknown[]
  aesthetic_protocols: unknown[]
  body_protocols: unknown[]
  photos: string[]
  created_at: string
  updated_at: string
}

export interface RecordEntry {
  id: string
  clinic_id: string
  patient_id: string
  record_id: string
  author_name: string | null
  // FK opcional pro profissional que escreveu (Bloco B) — author_name
  // continua sendo o nome gravado no momento (imutabilidade CFM), este
  // campo é só pra filtro "minhas evoluções" e não deve alterar o texto.
  professional_id: string | null
  entry_text: string
  entry_type: string
  photo_url: string | null
  photo_urls: string[]
  // Sigilo de psicologia (Res. CFP 001/2009): nota sigilosa só o autor lê.
  // Contrato em docs/psico-sigilo-record-entries.md. Opcionais até o banco
  // ser confirmado; author_user_id é preenchido pelo gatilho, nunca enviado.
  is_confidential?: boolean
  author_user_id?: string | null
  created_at: string
}

export interface FinancialRecord {
  id: string
  clinic_id: string
  patient_id: string | null
  appointment_id: string | null
  procedure_id: string | null
  // Bloco C do plano de acesso por profissional — quem gerou a receita.
  professional_id: string | null
  // Quem recebeu o pagamento (clinic_users.id). null = não informado (baixas automáticas de
  // consulta e pacotes lançados pela agenda não preenchem; a recepção define depois no
  // Financeiro; pacote lançado pelo formulário do Financeiro grava). A coluna só existe
  // depois da migration que adiciona financial_records.received_by.
  received_by: string | null
  total_amount: number | null
  discount_percent: number | null
  payment_method: string | null
  // Pagamento dividido ([{method, amount}]); só preenchido quando payment_method = 'misto'.
  payment_parts?: { method: string; amount: number }[] | null
  // Nome do convênio faturado — só relevante quando payment_method = 'convenio'.
  convenio: string | null
  installments: unknown[] | null
  notes: string | null
  created_at: string
  type: 'receita' | 'despesa'
  category: string | null
  patients?: Pick<Patient, 'id' | 'name'> | null
  appointments?: Pick<Appointment, 'id' | 'scheduled_at' | 'procedure_name'> | null
}

// Ledger de crédito pré-pago do paciente (pacote fechado). Soma de `amount`
// pra um patient_id = saldo disponível. 'credito' = pagamento adiantado
// (amount positivo), 'consumo' = atendimento descontado do saldo (amount
// negativo), 'estorno' = ajuste manual (qualquer sinal).
export interface PatientCredit {
  id: string
  clinic_id: string
  patient_id: string
  amount: number
  type: 'credito' | 'consumo' | 'estorno'
  financial_record_id: string | null
  appointment_id: string | null
  notes: string | null
  created_at: string
}

export interface Professional {
  id: string
  clinic_id: string | null
  name: string
  specialty: string | null
  specialty_type: ClinicType | null
  google_calendar_id: string | null
  clinic_user_id: string | null
  // null = herda a duração padrão da área (specialty_type) — Bloco D.
  default_duration_minutes: number | null
  // Intervalo da grade de horários da agenda deste profissional (5, 10, 15, 20, 30 ou 60). Ausente/null = 30.
  slot_minutes?: number | null
  // Registro profissional (CRO, CRM, CRMV, CRP...) — texto livre, formato
  // varia por conselho. Preenche automaticamente documentos como a Receita
  // de Controle Especial (ver TabDocumentos.tsx).
  registration_number: string | null
  // RQE (Registro de Qualificação de Especialista, médicos) — texto livre. A coluna só existe
  // depois da migration 20261111_vet_pet_fields_professional_rqe.sql.
  rqe?: string | null
  // true = só atende nos dias e janelas da escala; ausente/false = atende em qualquer horário (como antes).
  // A coluna só existe depois da migration 20261104_agenda_escala.sql.
  schedule_enabled?: boolean
  created_at: string
}

export interface CommissionRecipient {
  id: string
  clinic_id: string
  name: string
  role_label: string | null
  professional_id: string | null
  clinic_user_id: string | null
  is_active: boolean
  created_at: string
}

export interface CommissionRule {
  id: string
  clinic_id: string
  recipient_id: string
  procedure_id: string | null
  percent: number
  // true = só gera comissão quando o atendimento foi feito pelo profissional ligado ao beneficiário
  only_when_attended: boolean
  is_active: boolean
  created_at: string
  commission_recipients?: Pick<CommissionRecipient, 'id' | 'name' | 'role_label'>
  procedures?: Pick<Procedure, 'id' | 'name'>
}

export interface CommissionEntry {
  id: string
  clinic_id: string
  financial_record_id: string
  recipient_id: string
  recipient_name: string
  percent: number
  amount: number
  created_at: string
  // true = valor ajustado à mão por um admin (a receita deixa de ser recalculada em lote).
  is_manual: boolean
  adjusted_by: string | null
  adjusted_at: string | null
}

// Retorno de recalc_recipient_commissions (simulação ou aplicação)
export interface CommissionRecalcResult {
  records: number
  changed: number
  old_total: number
  new_total: number
  skipped_manual: number
  dry_run: boolean
  applied_from: string
}

export type CommissionRuleChangeKind = 'rule' | 'recalc' | 'manual_entry'

// Linha de commission_rule_changes (histórico de mudanças de regra, recálculo e ajuste manual)
export interface CommissionRuleChange {
  id: string
  clinic_id: string
  recipient_id: string | null
  rule_id: string | null
  procedure_id: string | null
  old_percent: number | null
  new_percent: number | null
  old_only_when_attended: boolean | null
  new_only_when_attended: boolean | null
  applied_from: string | null
  recalculated_count: number | null
  old_total: number | null
  new_total: number | null
  changed_by: string | null
  kind: CommissionRuleChangeKind
  entry_id: string | null
  financial_record_id: string | null
  note: string | null
  created_at: string
}

export interface AuditLog {
  id: string
  clinic_id: string | null
  user_id: string | null
  action: string
  module: string
  details: Record<string, unknown>
  ip_address: string | null
  created_at: string
}

// N8N types (read-only)
export interface N8nChat {
  phone: string
  conversation_id: string
  contexto: string | null
  memoria_contexto: string | null
  nome: string | null
  procedimento: string | null
  status: string | null
  data_agendamento: string | null
  created_at: string | null
  ai_service: string | null
  prontuario: string | null
}

export interface N8nChatMessage {
  id: number
  created_at: string | null
  phone: string | null
  conversation_id: string | null
  bot_message: string | null
  user_message: string | null
  active: boolean | null
}

export interface N8nChatHistory {
  id: number
  session_id: string
  message: {
    type: 'human' | 'ai'
    data: { content: string }
  }
}

export interface StockItem {
  id: string
  clinic_id: string
  name: string
  category: string | null
  unit: string
  quantity: number
  min_quantity: number
  cost_price: number | null
  supplier: string | null
  notes: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface StockMovement {
  id: string
  clinic_id: string
  item_id: string
  type: 'entrada' | 'saida' | 'ajuste'
  quantity: number
  reason: string | null
  user_name: string | null
  created_at: string
  stock_items?: Pick<StockItem, 'id' | 'name' | 'unit'>
  // só existem depois de supabase/migrations/20261114_estoque_lotes.sql
  lot_id?: string | null
  patient_id?: string | null
  appointment_id?: string | null
}

// 'tcle' e 'termo_imagem' (estética) só podem ser gravados em clinic_document_templates depois da
// migration 20261112_document_types_estetica.sql (a CHECK do tipo aceita só os 5 primeiros hoje).
export type DocumentTemplateType = 'receita_comum' | 'receita_especial' | 'declaracao_comparecimento' | 'atestado' | 'laudo' | 'tcle' | 'termo_imagem' | 'laudo_vet'

// Posição calibrada de um campo sobre o papel timbrado do próprio cliente —
// coordenadas em % da imagem (não px), pra continuar batendo com o campo
// depois de subir/descer de tamanho de tela (mesmo princípio de Annotation.x/y
// no Corpograma/Faceograma). kind 'body' é a área de texto livre (multi-linha,
// onde o profissional digita o conteúdo); 'text' é um valor curto de uma linha.
export interface FieldPosition {
  key: string
  label: string
  kind: 'text' | 'body'
  xPct: number
  yPct: number
  widthPct: number
  // Só usado em kind:'body' — altura mínima em % da imagem, pra dar noção
  // de espaço disponível no calibrador (o campo cresce além disso sozinho
  // se o texto digitado for maior, ver TemplateFieldCanvas.tsx).
  heightPct?: number
  // Tamanho de fonte em PONTOS (pt), não px — pt é a única unidade que não
  // muda de significado entre tela (jpeg 692px, PDF 1600px, celular 360px)
  // e página impressa (A4 sempre 595.28pt de largura). Ver ptToPx() em
  // templateCanvasSize.ts, que escala pt→px a partir da largura RENDERIZADA
  // da imagem — assim posição e fonte crescem/encolhem juntas, sempre na
  // mesma proporção do papel do cliente, na tela e no PDF/impressão.
  fontPt: number
  // Legado: campos salvos antes da migração pt guardavam px direto. Só
  // lido como fallback (fontPt ?? converte fontSize) — nunca mais escrito.
  fontSize?: number
  align: 'left' | 'center' | 'right'
  bold: boolean
}

export interface ClinicDocumentTemplate {
  id: string
  clinic_id: string
  type: DocumentTemplateType
  pdf_url: string
  field_positions: FieldPosition[]
  created_at: string
  updated_at: string
}

// Auth store types
export interface AuthClinic {
  id: string
  name: string
  type: ClinicType
  logo: string
  address: string
  phone: string
  color: string
  slug: string
  plan: ClinicPlan
  maxUsers: number | null
  founderIsProfessional: boolean | null
  founderHasTeam: boolean | null
  isMultiSpecialty: boolean
  specialties: ClinicType[]
  status: ClinicStatus
  trialEndsAt: string | null
  gcalConnected: boolean
  billingPaid: boolean
  asaasCustomerId: string | null
  asaasSubscriptionId: string | null
  billingOverdueSince: string | null
  nextBillingDate: string | null
  // clinics.billing_first_due: dia (AAAA-MM-DD) da primeira cobrança combinada no cartão. Ausente/null = nenhuma.
  // A coluna pode não existir ainda no banco.
  billingFirstDue?: string | null
  // clinics.custom_monthly_price: preço mensal congelado da clínica (vale só para o plano atual). Ausente/null = preço da tabela.
  customMonthlyPrice?: number | null
  // Dados de apoio ao formulário de cartão do modal de fim de teste (preenchimento e elegibilidade à promoção).
  createdAt?: string | null
  billingPhone?: string | null
  monthlyRevenueGoal: number | null
  onboardingDismissed: string[]
  onboardingModalSeen: boolean
  // true só na conta de demonstração (clinics.demo_mode): ao entrar, a pessoa escolhe a área
  // e a sessão passa a se comportar como aquela área (ver store/auth.ts, setActiveSpecialty).
  // false ou ausente = clínica normal. A coluna pode não existir ainda no banco.
  demoMode?: boolean
  // clinics.professional_scoped_access: com true, profissional que não é admin/recepção só vê
  // pacientes da própria área (RLS). Carregado em (app)/layout.tsx; ausente = false.
  professionalScopedAccess?: boolean
}

export interface AuthUser {
  id: string
  // PK de clinic_users (não confundir com `id`, que é o auth.users.id) —
  // usado pra achar o `professionals` vinculado a este login (Bloco B/F:
  // resolver a ficha e a sub-área do profissional logado).
  clinicUserId: string | null
  role: UserRole
  specialtyType: ClinicType | null
  displayName: string
  isSuperAdmin: boolean
  // PK de `professionals` vinculado a este login (professionals.clinic_user_id
  // = clinicUserId) — null se este login não tem profissional vinculado
  // (recepção/admin puro). Usado pelo modelo de acesso por profissional:
  // agenda/financeiro/pacientes ficam restritos a esta identidade quando a
  // clínica tem professional_scoped_access = true.
  professionalId: string | null
  // Foto de perfil leve (data URL webp, clinic_users.avatar_data). Ausente/null = iniciais; a coluna pode não existir ainda.
  avatarData?: string | null
}
