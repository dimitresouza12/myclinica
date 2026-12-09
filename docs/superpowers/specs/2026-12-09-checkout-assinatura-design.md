# Checkout de assinatura: método escolhido no checkout, só o admin assina

Data: 2026-12-09. Status: design aprovado pelo Dimitre; implementação pendente.

## Problema

O modal "Seu período de teste encerrou" (`src/components/layout/PaymentLateBanner.tsx`) é onde quase toda clínica cai ao fim do teste. Medido na tela (conta QA Cobranca Dia Pagamento):

- Desktop (1280px): o painel tem 680px e quatro botões dividem uma linha. Cada botão fica com 89px de altura e texto em três linhas; o principal ("Continuar com o plano Completo — R$ 129,90/mês") tem 189px de largura.
- Celular (375px): quatro botões empilhados, três com o mesmo peso visual; o principal quebra em duas linhas.
- O botão avulso "Prefiro pagar por Pix ou boleto" não faz sentido ao lado de "Continuar": a forma de pagamento deveria ser escolhida depois de continuar.
- O desconto de 50% na primeira mensalidade só aparece no formulário do cartão, não na tela de escolha do plano.
- O `WelcomeModal` do dashboard abre por cima do modal bloqueante.
- Qualquer papel (recepção, auxiliar, profissional) vê os planos e consegue assinar no cartão ou por Pix/boleto. As rotas de assinatura do Asaas não checam o papel, enquanto `billing-action` e as rotas de contrato já restringem a admin.
- Pix/boleto usa um modal estreito (`PixBoletoModal`, size `md`) com visual diferente do checkout do cartão (`TrialCardForm`, size `xl`, resumo à esquerda).

## Decisões

1. Só o admin da clínica (ou superadmin) assina, troca cartão ou cria contrato. Os outros papéis veem um aviso.
2. O método (cartão ou Pix/boleto) é escolhido dentro do checkout por um seletor, não em um passo próprio nem na tela do plano (abordagem A, escolhida entre A, B e C).
3. Cartão vem marcado por padrão, porque debita sozinho e reduz atraso.

## Design

### 1. Tela do plano (admin) — `PaymentLateBanner.tsx` + `.module.css`

- Texto: quando `elegivelPromoPrimeiraCobranca`, acrescenta "A primeira mensalidade, em {data}, sai com 50% de desconto." Sem promo, mantém "A primeira cobrança só acontece em {data}."
- Botão principal: "Continuar com o plano {Nome}" (sem o preço).
- Remove o botão "Prefiro pagar por Pix ou boleto".
- "Ver contratos de 3, 6 ou 12 meses com desconto" continua como secundário.
- "Falar com o suporte" vira link discreto (estilo ghost/link, 44px de alvo, `touch-action: manipulation`) abaixo dos botões.
- Desktop (min-width 900px): principal e secundário lado a lado, cada um `flex: 1`, 48px de altura mínima, texto em uma linha sempre que couber. Celular: empilhados em largura total, link abaixo.

### 2. Checkout único — novo `src/components/layout/CheckoutAssinatura.tsx`

- Modal `xl` (mesma casca do checkout de cartão de hoje). Título "Assinar o plano {Nome}".
- Coluna esquerda: o resumo de valores atual (Hoje / {data} com selo 50% off / Depois), igual para os dois métodos. Abaixo do resumo:
  - Cartão: `CardPreview` e o termo (como hoje no desktop).
  - Pix ou boleto: bloco "Como funciona" (a fatura chega por e-mail e WhatsApp com Pix e boleto; não há débito automático; acesso liberado até a primeira fatura) e o termo de Pix/boleto.
- Coluna direita, no topo: seletor `role="radiogroup"` com duas opções, "Cartão de crédito" e "Pix ou boleto", 44px de altura, largura total, sem emoji.
- Abaixo do seletor, os campos do método ativo:
  - Cartão: os campos atuais de `TrialCardForm`.
  - Pix ou boleto: nome do titular, CPF/CNPJ, e-mail, telefone (WhatsApp), extraídos de `PixBoletoModal` para um `PixBoletoForm`.
- Os dois formulários ficam montados e o inativo fica oculto (`hidden`), para o que foi digitado em cada um sobreviver à troca. Não há sincronização de campos entre eles.
- Botão final: "Assinar com cartão" ou "Assinar por Pix ou boleto". "Voltar" volta para a tela do plano.
- Sucesso: a tela de sucesso de cada método aparece dentro do mesmo modal; ao concluir, a sessão é atualizada (`setSession` com `plan`, `billingFirstDue`, `asaasSubscriptionId`) e o modal bloqueante some.
- Modo "atualizar" (trocar cartão de quem já assina): sem seletor, só cartão, como hoje.
- No celular: uma coluna, o seletor logo abaixo do resumo, campos em seguida.
- `PixBoletoModal` deixa de existir; `CheckoutCartaoModal` passa a abrir `CheckoutAssinatura` (com seletor em modo "nova", sem seletor em modo "atualizar").

### 3. Outras entradas

- `AssinarEscolha.tsx`: remove o botão "Prefiro pagar por Pix ou boleto" e a prop `onPixBoleto`. No plano mensal, o botão principal vira "Continuar" e abre o checkout; contratos de 3, 6 ou 12 meses seguem em `ContratoFluxo` sem mudança.
- `src/app/trial-expirado/page.tsx`: remove o botão avulso; fica só "Escolher prazo e assinar". Clínica com preço combinado (`customMonthlyPrice`) vai direto ao checkout, agora com o seletor.
- `PlanoTab.tsx`, seção "Forma de pagamento" sem assinatura: remove "Pagar por Pix ou boleto"; fica "Escolher prazo e assinar". A troca de método de quem já assina (cartão para Pix/boleto e o inverso) continua como está.

### 4. Usuário que não é admin

- Função pura nova em `src/lib/clinicStatus.ts`: `bloqueioDeTeste(clinic, agora)` = teste vencido, nunca pagou, sem primeira cobrança combinada (a mesma condição usada hoje em `PaymentLateBanner`). `PaymentLateBanner` passa a usá-la.
- Teste encerrado, papel diferente de admin: modal bloqueante de aviso, sem planos. Título "O teste da clínica acabou". Texto: "Seus dados estão salvos. Para continuar usando o MyClinica, o administrador da clínica precisa escolher um plano." Ações: "Falar com o suporte" e "Sair" (logout, para o admin entrar no mesmo aparelho).
- Pagamento em atraso, papel diferente de admin: a faixa mostra "Pagamento em atraso. Avise o administrador da clínica." sem o botão "Pagar agora".
- `/trial-expirado` para quem não é admin: mesmo texto de aviso, sem botões de assinar.
- Servidor: responder 403 "Somente o administrador da clínica pode fazer isto." quando `session.role !== 'admin' && !session.isSuperadmin`, nas rotas:
  - `src/app/api/asaas/assinatura-cartao/route.ts`
  - `src/app/api/asaas/assinatura-cartao/atualizar/route.ts`
  - `src/app/api/asaas/assinatura-pix-boleto/route.ts`
  - `src/app/api/asaas/checkout/route.ts`
  Mesmo padrão de `billing-action` (checagem explícita), porque essas rotas aceitam `clinicId` do superadmin agindo sobre outra clínica. As rotas `src/app/api/contrato-clinica/*` já exigem admin via `requireClinicAdminSession` e não mudam. Leitura (`GET /api/asaas/assinatura`) não muda: a aba Plano já é só do admin.

### 5. Modais sobrepostos

- `src/app/(app)/dashboard/page.tsx`: não renderiza `WelcomeModal` nem `OnboardingModal` enquanto `bloqueioDeTeste` for verdadeiro. O "visto" do boas-vindas só é gravado ao clicar "Entendi", então ele aparece normalmente depois que a clínica assinar.

## Fora do escopo

- Contratos de 3, 6 ou 12 meses (`ContratoFluxo`) continuam com o fluxo próprio.
- Troca de método de quem já assina (aba Plano) não muda.
- Sem mudança de preço, campanha ou datas.

## Erros e casos de borda

- Valor do plano mudou entre a tela e o envio: os dois formulários já tratam e mostram "O valor do seu plano mudou. Revise e confirme novamente."; o resumo da esquerda passa a mostrar o valor devolvido pelo servidor.
- Clínica que já tem assinatura e cai no checkout "nova": as rotas já respondem "Já existe uma assinatura cadastrada"; mantém.
- Usuário perde o papel de admin com o modal aberto: o servidor responde 403 e o formulário mostra a mensagem.

## Verificação

- Unitários: `bloqueioDeTeste`; rotas listadas na seção 4 respondem 403 para recepção e seguem funcionando para admin e superadmin; texto da promoção na tela do plano (função pura).
- `npx tsc --noEmit`, `npx vitest run`, eslint nos arquivos tocados.
- Na tela, conta QA (clínica "QA Cobranca Dia Pagamento", teste vencido), desktop 1280px e 375px:
  - admin: tela do plano (alturas dos botões, sem quebra em três linhas), abrir o checkout, alternar Cartão e Pix ou boleto mantendo o que foi digitado, Voltar;
  - recepção: aviso no lugar dos planos, Sair funciona, sem boas-vindas por cima.
- Nada é enviado ao Asaas real (produção). Commit e push só depois dos testes, sem deploy.
