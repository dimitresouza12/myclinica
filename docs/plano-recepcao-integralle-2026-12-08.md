# Plano: pedidos da recepção da INTEGRALLE (2026-12-08)

Fonte: 5 áudios da recepção (07 e 08/12) e uma foto do painel de detalhe do agendamento.
Clínica: INTEGRALLE - Núcleo Médico (`d3f82e3a-e9f2-406a-b300-281f190abbe9`), 1 admin (Dr. Vinícius Chaves) e 2 recepcionistas.

## O que pediram

1. **Forma de pagamento na recepção.** Quando o Dr. Vinícius conclui o atendimento, a pergunta "Como o paciente pagou?" aparece para ele. Para a recepção não aparece nada. Querem registrar a forma de pagamento, poder mudar o valor e dividir o pagamento (parte em Pix, parte em dinheiro).
2. **Idade do paciente.** Hoje só aparece a data de nascimento. Querem a idade calculada no cadastro e na agenda, porque o laudo leva nome completo e idade.
3. **Observação no painel da agenda.** Querem ver a observação no detalhe do agendamento (ex.: paciente de plano, qual é o tipo de exame), no lugar da duração ou num espaço novo.

## Diagnóstico

### 1. Pagamento
- No último mês, **102 das 115 receitas** de atendimento da clínica ficaram **sem forma de pagamento** (8 Pix, 5 dinheiro).
- O caminho: o médico conclui na sala, vê `askPaymentForRevenue` (`src/lib/appointmentRevenue.ts:229`) e clica "Definir depois", porque quem recebe é a recepção. A receita é criada sem forma de pagamento.
- A recepção não tem acesso ao Financeiro. O painel "Receitas a lançar" (`src/components/agenda/ReceitasALancar.tsx`) só lista atendimento **sem receita**. Esses atendimentos já têm receita, só falta a forma de pagamento, então não aparecem lá. A recepção não tem onde registrar.
- Não existe pagamento dividido: `financial_records` tem uma `payment_method` por linha, e o índice único `financial_records_appointment_item_uniq` (consulta + item) impede duas linhas para o mesmo procedimento.

### 2. Idade
- 142 dos 154 pacientes têm data de nascimento. Dá para calcular para quase todos.
- Já existem dois cálculos: `ageInYears` (`src/lib/odontograma.ts:74`) e `idadeTexto` (`src/lib/medico/crescimento/oms`, usado no cabeçalho dos documentos médicos). Falta mostrar na tela.

### 3. Observação
- O campo existe e o painel já mostra "Observações" quando há texto (`agenda/page.tsx:430`), mas lá no fim da lista.
- O campo no formulário fica escondido em "Mais detalhes" (`agenda/page.tsx:3352`). Por isso só **10 de 153** agendamentos do mês têm observação. A recepção não achou o campo.
- Na foto também aparece um defeito: o X de fechar fica por cima do nome longo do paciente.

## Plano

Ordem: lotes A e B primeiro (rápidos, sem banco, sobem no mesmo dia), depois o lote C (tem migration).

### Lote A: observação visível (só tela)
1. Tirar "Observações" de "Mais detalhes" no formulário de agendamento e pôr logo abaixo do procedimento. Placeholder com o caso deles: "Ex.: paciente do plano, tipo de exame".
2. No painel de detalhe, mostrar a observação logo depois do procedimento, não no fim.
3. Observação vazia: botão "Adicionar observação" no próprio painel, que edita e grava sem abrir o formulário inteiro. Só para quem edita a agenda.
4. Card da grade: um indicador discreto de que tem observação, com o texto no hover.
5. Corrigir o X sobreposto ao nome: reservar o espaço do botão no cabeçalho e deixar o nome quebrar linha.

### Lote B: idade (só tela)
1. Um único helper `idadePaciente(birth)` em `src/lib`, reaproveitando `idadeTexto`: "42 anos" e, para bebês, "8 meses". Testes no vitest.
2. Mostrar em:
   - painel de detalhe da agenda, embaixo do nome: "42 anos · nasc. 03/05/1983" (incluir `birth_date` no select de pacientes da agenda);
   - resultado da busca de paciente no novo agendamento;
   - cadastro do paciente, ao lado do campo de nascimento, atualizando enquanto digita;
   - cabeçalho do prontuário e ficha do paciente.
3. Se o editor de laudos/documentos tiver variáveis de paciente, adicionar a variável de idade, para o laudo já sair com ela.

### Lote C: receber pagamento na recepção (banco + tela)
1. **Banco (migration nova):**
   - `financial_records.payment_parts jsonb`: lista `[{method, amount}]`. Pagamento simples continua só em `payment_method`. Dividido grava as partes e `payment_method = 'misto'`.
   - Função `receive_appointment_payment(p_appointment_id, p_total, p_parts)`, `SECURITY DEFINER`, mesmo padrão de `set_appointment_revenue_payment`: exige `agenda.can_edit` e a mesma clínica, confere que a soma das partes bate com o total e grava `received_by`. Consulta com vários procedimentos: o novo total e as partes são distribuídos proporcionalmente entre os itens.
   - Ampliar `list_appointments_pending_revenue` (ou criar `list_appointments_pending_payment`) para trazer também receita sem forma de pagamento.
2. **Agenda:**
   - O painel "Receitas a lançar" vira "Pagamentos a receber": mostra atendimento sem receita e receita sem forma de pagamento, com contador no topo da agenda.
   - Modal "Receber pagamento": valor editável (desconto ou ajuste), uma ou mais formas com "Adicionar forma", e a soma tem que fechar com o total antes de gravar.
   - Detalhe de atendimento concluído: "Pagamento pendente" com o botão "Receber pagamento". Depois de pago, mostra "Pix R$ 100,00 + Dinheiro R$ 50,00".
   - O aviso em tempo real de atendimento finalizado, que a recepção já recebe, ganha o atalho "Receber pagamento".
   - Na pergunta que aparece para o médico, trocar "Definir depois" por "A recepção recebe" (mesmo efeito, intenção mais clara).
3. **Financeiro:** relatórios e filtros por forma de pagamento passam a somar as partes do pagamento dividido. Mostrar "Misto (Pix + Dinheiro)". Arquivos: `financeiro/page.tsx`, `src/lib/print.ts`, `src/hooks/useClinicData.ts`, `src/types/index.ts`.
4. **Pendência antiga:** as 102 receitas sem forma de pagamento entram sozinhas em "Pagamentos a receber". Se a recepção não quiser ver o passado, limitar a lista a partir de uma data.

## Teste
- Conta QA (`QA Cobranca Dia Pagamento`). A conta da INTEGRALLE não é usada para teste.
- A: criar agendamento com observação, ver no detalhe e no card, adicionar observação pelo painel, nome longo sem sobrepor o X, celular e desktop.
- B: idade correta em aniversário de hoje, amanhã e bebê; paciente sem nascimento não mostra nada.
- C: médico conclui e escolhe "A recepção recebe"; a recepção recebe o aviso, abre o modal, divide entre Pix e dinheiro, muda o valor e grava. O Financeiro mostra o total e a soma por forma certos. A recepção não consegue gravar em outra clínica (RLS e função). Consulta com dois procedimentos.
- tsc, vitest e lint nos arquivos tocados.

## Fora deste plano
- As alterações da auditoria de 03/12 (LabelLinker, CSS, aria-label, plano) seguem sem commit no repositório.

## Resultado da execução (2026-12-08)
- Lotes A, B e C implementados no código local; migration `20261165_pagamento_recepcao.sql` aplicada em produção.
- Verificado no navegador (conta QA, desktop): painel "Pagamentos a receber", modal com divisão PIX 60 + Dinheiro 40, gravação `payment_method='misto'` com `payment_parts`, Financeiro > Geral exibindo "Misto (PIX + Dinheiro)".
- tsc limpo; vitest de pagamento e idade 10/10; eslint dos arquivos tocados sem problema novo (restam avisos e erros antigos de `agenda/page.tsx`).
- Verificado em 2026-12-09: login como recepção (desktop e celular 375x812), divisão PIX + dinheiro, valor editado e agendamento sem valor. Também verificado: idade e observação no celular; dois procedimentos pela função, em transação revertida. Commit 155bb57, sem deploy.
- Sem commit, push ou deploy.
