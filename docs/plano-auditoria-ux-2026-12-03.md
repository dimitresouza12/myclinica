# Auditoria ponta a ponta e plano — 2026-12-03

Base: medição ao vivo (conta de QA, celular 390 px e desktop) das 16 telas internas, abertura de 6 modais de cadastro, leitura dos componentes compartilhados e cruzamento com as análises competitivas já feitas ([[Análise Competitiva e Roadmap]] de 13/10 e [[Comparativo Completo por Especialidade (nov-2026)]] de 15/11, que cobrem ~60 produtos; não refeitas, só atualizadas no fim).

## 1. O que está bom (medido)

- Nenhuma tela com rolagem lateral no celular; nenhuma com emoji; nenhum botão sem nome acessível nas telas internas.
- Todas as telas têm título de página (`h1`/`h2`).
- Modal central: `role="dialog"`, `aria-modal`, foco entra no painel, Esc fecha, Tab preso dentro, devolve o foco a quem abriu, trava a rolagem da página.
- Pílulas de filtro (38 px visíveis) e "Mais ações" (32 px visíveis) já têm área de toque de 44 px por `::after` (era o P0 da auditoria de 04/11; resolvido).
- Validação de formulário mostra o aviso no campo e leva o foco até ele.
- Campanhas, Chat da equipe, Metas e Mensagens sem nenhum alvo pequeno.

## 2. Achados novos

| # | Achado | Onde | Impacto | Esforço |
|---|---|---|---|---|
| A1 | **Rótulos de campo não ligados ao campo** (`<label>` sem `for`/`id`). Em todos os modais de cadastro (Novo paciente: 18 campos, 6 sem nome para leitor de tela; Estoque 6 de 6; Equipe 3 de 4; Procedimentos; Agendamento; Minha conta: 3 senhas; Configurações). Tocar no rótulo não foca o campo e leitor de tela não anuncia o nome | Sistema todo | Médio: acessibilidade e toque | Baixo (1 ponto central). **Feito: `LabelLinker`** |
| A2 | Pacientes (celular): botão com o nome do paciente tem 23 px de altura, sem área de toque estendida, ao lado do "Mais ações" | Pacientes | Médio: toque errado perto de ação destrutiva | Baixo. **Feito: nome 43 px** |
| A3 | Pacientes: campo de busca com 37 px de caixa e `input` interno de 19 px; tocar na margem da caixa não foca o campo | Pacientes | Baixo | Baixo. **Feito: caixa 44 px** |
| A4 | Menu lateral do celular: rodapé espremido de 65 px para 25 px (nome cortado e colado no "Suporte") e página de trás rolando junto | Menu | Alto | **Feito em `65f0135`** |
| A5 | Som dos avisos sem como desligar | Equipe em tempo real | Médio | **Feito em `65f0135`** |
| A6 | 404 de `automacao_notificacoes` em toda tela: migration `20261139_automacao_canal.sql` ainda não aplicada em produção. O código trata (lista vazia, sem repetir), então só polui o console | Banco | Baixo | Aplicar no painel quando a automação do n8n for ligada |
| A7 | Contratos: nenhuma ação "Novo contrato" na tela (só filtros) | Contratos | A confirmar com o Dimitre (talvez o contrato nasce na ficha do paciente) | — |

## 3. Comparação com os concorrentes (resumo atualizado)

Ver as duas notas acima; em 15/11 a nota geral era 7,0 (média das 9 áreas) e 8,2 para clínica multiárea, sem concorrente direto. Desde então foram entregues o chat da equipe, o agendamento online (`/agendar/[slug]`), a página de verificação de documento (`/verificar`), o portal do paciente (`/p/[token]`), a página offline, e agora os avisos da equipe em tempo real e a correção de permissões sem novo login. O que continua sendo a lacuna de venda frente a iClinic, Clinicorp e Simples Dental:

1. Assinatura digital ICP-Brasil e prescrição eletrônica (integração, não construção própria).
2. Cobrança ao paciente (Pix/cartão) fechando orçamento → pagamento; NFS-e.
3. IA no atendimento (transcrição para a evolução) nas áreas além das 9 já cobertas pelo escriba.
4. TISS, só se o público passar a ser clínica médica conveniada.

Esses itens são grandes e dependem de decisão e contrato com terceiros: ficam no roadmap, não neste lote.

## 4. Plano de execução

| Lote | Itens | Como | Risco |
|---|---|---|---|
| 1 | A1 | Componente `LabelLinker` no layout `(app)`: liga cada `<label>` solto ao campo vizinho (`for`/`id`), em páginas e modais, inclusive os montados depois | Baixo: só adiciona atributos onde faltam |
| 2 | A2, A3 | CSS: área de toque do nome do paciente no celular; clique na caixa de busca foca o campo | Baixo |
| 3 | Verificação | tsc, eslint, vitest; medir de novo no navegador (celular e desktop, claro e escuro) | — |
| 4 | Registro | Log de Sessões e esta nota no vault | — |

Fora deste lote, por exigir o Dimitre: A6 (aplicar migration), A7 (decidir), itens da seção 3.

## 5. Resultado da execução (2026-12-03)

- A1: `LabelLinker` no layout `(app)`. Medido no navegador: 0 campos sem nome em Novo paciente, Produto, Profissional, Procedimento, Minha conta, Configurações e Novo agendamento (a busca de paciente da Agenda também ganhou `aria-label`).
- A2/A3: no celular, o botão do nome passou a 43 px e a caixa de busca a 44 px, sem rolagem lateral.
- Verificação: `tsc` limpo; eslint nos arquivos alterados só aponta problemas que já existiam (linhas 14–1359 da Agenda); vitest 3457 passam e 3 falham em `src/lib/automacao/inbound.test.ts`, falha anterior a este lote.
- Console: só o 404 de `automacao_notificacoes` (A6).
- Pendente com o Dimitre: A6 (aplicar migration `20261139`), A7 (Contratos sem "Novo contrato"), itens da seção 3.
