# Catraca — PRD do MVP

A Catraca vende ingressos para eventos pequenos (shows em bar, workshops, meetups). Este documento divide o produto em sete features, declara o que cada uma provê e consome e define os critérios de aceite. O brief (enunciado) prevalece em caso de divergência.

## 1. Atores

- **Visitante:** sem login, vê a vitrine de eventos.
- **Participante:** cria a própria conta (nome, e-mail e senha), entra, sai, compra ingressos e vê os próprios ingressos.
- **Organizador:** não se cadastra pelo produto; a conta vem da seed. Cria e opera somente os próprios eventos.
- **Parceiro:** sistema externo que vende ingressos pela API de parceiros, autenticado por chave.

## 2. Regras

- **R01.** Evento tem nome, data e hora de início, local, lotação (inteiro, mínimo 1) e preço (em reais, maior que zero). O início precisa estar no futuro, ao criar e ao editar.
- **R02.** Todo evento nasce rascunho. Só evento publicado e não cancelado aparece na vitrine e na listagem da API e aceita compras.
- **R03.** A lotação nunca fica menor que as vagas ocupadas. Mudança de preço vale só para compras posteriores.
- **R04.** Cada evento tem página de gestão com URL própria, onde o organizador edita, publica, cancela, faz check-in e vê o painel.
- **R05.** Vagas ocupadas = pendentes + confirmados. Vagas disponíveis = lotação − ocupadas; em evento cancelado, zero.
- **R06.** Cada compra é de um ingresso, feita pelo participante na vitrine ou pelo parceiro na API. Nasce pendente, já ocupa vaga e é respondida sem esperar o gateway.
- **R07.** Sem vaga, a compra é recusada: a vitrine exibe `Ingressos esgotados` e a API responde `sold_out`. As ocupadas nunca passam da lotação, nem com compras simultâneas.
- **R08.** Aprovação confirma o ingresso; recusa o torna recusado e libera a vaga.
- **R09.** Cada ingresso tem código único, usado no check-in. Em "Meus ingressos", o participante vê evento, status e código de cada ingresso que comprou.
- **R10.** Na gestão, o organizador informa um código; a primeira situação verdadeira define a mensagem:
  1. código inexistente ou de outro evento: `Ingresso inválido para este evento`;
  2. evento cancelado: `Evento cancelado`;
  3. ingresso não confirmado: `Ingresso não confirmado`;
  4. ingresso já passou pelo check-in: `Ingresso já utilizado`;
  5. nenhuma das anteriores: `Entrada liberada`.

  Em evento cancelado, `Evento cancelado` pode aparecer no lugar do campo; se o campo continuar disponível, vale a lista.
- **R11.** O organizador pode cancelar um evento publicado, de forma irreversível: o evento sai da vitrine e da API, não vende, não pode ser editado nem republicado. Em até 10 segundos, confirmados viram estornados e pendentes viram cancelados. Resposta posterior do gateway não muda o status.
- **R12.** A gestão mostra o painel do evento, somando vitrine e API: **Confirmados** (inclusive com check-in), **Pendentes**, **Check-ins** (confirmados com check-in), **Vagas disponíveis** (R05), **Receita** (soma do valor pago pelos confirmados, ao preço de cada compra) e **Estornados**.
- **R13.** Cada organizador só vê e opera os próprios eventos, inclusive por acesso direto à URL. Participante e visitante não acessam a área de organizador.

## 3. Estados

### 3.1 Evento

- `draft` (rascunho) → `published` (publicado) → `cancelled` (cancelado).
- Rascunho não pode ser cancelado. Cancelado é final.

### 3.2 Ingresso

- **pendente** (`pending`): compra criada, aguardando o gateway.
- **confirmado** (`confirmed`): o gateway aprovou.
- **recusado** (`declined`): o gateway recusou.
- **cancelado** (`cancelled`): estava pendente quando o evento foi cancelado.
- **estornado** (`refunded`): estava confirmado quando o evento foi cancelado.

Transições permitidas: criação → `pending`; `pending` → `confirmed`, `declined` ou `cancelled`; `confirmed` → `refunded`. `declined`, `cancelled` e `refunded` são finais.

O check-in não é um status: é a informação separada `checkedIn`, inicialmente `false`, que só passa a `true` em ingresso confirmado.

## 4. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real: recarregar a página basta.
- Tratamento de fuso horário além de uma escolha única e consistente.

## 5. Obrigações sem ID próprio

Cada obrigação é verificada pelos critérios indicados.

### 5.1 Gateway de pagamento simulado

É o modo padrão do produto e não usa chave real. A resposta depende do final do cartão:

| Final | Resultado | Prazo da resposta |
|---|---|---|
| `0001` | aprovado | 2 a 5 s |
| `0002` | recusado | 2 a 5 s |
| `0003` | aprovado | 30 a 40 s |
| `0004` | recusado | 30 a 40 s |
| outro | recusado | 2 a 5 s |

- O número do cartão tem 16 dígitos; fora disso, a compra é rejeitada antes de criar o ingresso (F03-C02, F04-C06).
- Tabela de resultados e prazos (F03-C05, F03-C06).
- Atraso reduzido só por configuração dos ambientes de teste; sem ela valem os prazos acima (F03-C07).

### 5.2 API de parceiros (contrato fixo)

Toda rota exige o cabeçalho `X-Api-Key` com a chave documentada no README. Sem chave ou com chave inválida: `401` `{"error":"unauthorized"}`. IDs são strings.

```
GET /api/partner/events
200 [{ "id": "evt_8f2k", "name": "Jazz no Porão", "startsAt": "2026-12-05T21:00:00-03:00",
       "priceCents": 10000, "availableSeats": 2 }]

POST /api/partner/events/{eventId}/purchases
Content-Type: application/json
{ "buyerEmail": "ana@example.com", "cardNumber": "4000000000000001" }
202 { "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "status": "pending" }

GET /api/partner/tickets/{ticketId}
200 { "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "eventId": "evt_8f2k",
      "status": "confirmed", "checkedIn": false }
404 { "error": "ticket_not_found" }
```

Erros da compra, verificados nesta ordem depois da chave:

1. `422` `{"error":"invalid_request"}`: campo faltando, e-mail mal formado ou cartão sem 16 dígitos;
2. `404` `{"error":"event_not_available"}`: evento inexistente, rascunho ou cancelado;
3. `409` `{"error":"sold_out"}`: sem vaga.

A consulta vale para ingresso de qualquer canal. Compras pela API não se vinculam a contas de participante, mas valem para lotação, painel, check-in e cancelamento como as da vitrine.

Verificação: F04-C01 a F04-C11, X14 e X17.

### 5.3 Perfis

- Visitante vê a vitrine sem login (F02-C05) e precisa entrar para comprar (F03-C01).
- Participante cria conta, entra e sai (F01-C01, F01-C03, F01-C04), compra (F03-C03) e vê os próprios ingressos (F03-C08, X02).
- Organizador vem da seed, sem cadastro público (F01-C05, F01-C06), e opera os próprios eventos (F02-C01, F02-C06).
- Parceiro se autentica por chave (F04-C01).

## 6. Features

Convenções dos critérios:

- **Responsável:** feature que implementa o comportamento e o prova no seu contrato. O veredito é de um avaliador independente do implementador.
- **Momento:** primeiro ponto em que o critério pode ser verificado por inteiro, usando só o que já existe quando a feature termina.
- **Regras:** `—` indica critério de obrigação sem ID próprio ou de decisão aprovada.

### F01 — Identidade, sessão, papéis e seed de usuários

**Objetivo:** identificar quem usa o produto, separar papéis e fornecer as contas iniciais. **Wave:** W01.

**Provides**

- F01.P1 — Identidade do usuário autenticado (ID, nome, e-mail).
- F01.P2 — Papel (organizador ou participante) e proteção de rotas por papel, incluindo a entrada da área de organizador.
- F01.P3 — Cadastro de participante, login, logout e sessão.
- F01.P4 — Seed com dois organizadores e um participante.

**Consumes:** nenhuma informação de outra feature.

| ID | Critério de aceite | Responsável | Momento | Regras |
|---|---|---|---|---|
| F01-C01 | Visitante cria conta com nome, e-mail e senha; a conta é de participante e consegue entrar. | F01 | Fim de F01 | — |
| F01-C02 | Cadastro com campo vazio, e-mail mal formado ou e-mail já usado é rejeitado sem criar conta. | F01 | Fim de F01 | — |
| F01-C03 | Login com credenciais corretas abre sessão; com credenciais erradas é rejeitado sem abrir sessão. | F01 | Fim de F01 | — |
| F01-C04 | Logout encerra a sessão; página que exige login deixa de ser acessível. | F01 | Fim de F01 | — |
| F01-C05 | Não há cadastro público de organizador; enviar um papel no cadastro não cria organizador. | F01 | Fim de F01 | R13 |
| F01-C06 | A seed cria organizador A, organizador B e um participante, roda de novo sem erro nem duplicata, e as três credenciais entram após derrubar e subir. | F01 | Fim de F01 | — |
| F01-C07 | Organizador acessa a entrada da área de organizador; participante e visitante não, inclusive por URL direta. | F01 | Fim de F01 | R13 |
| F01-C08 | Senhas não são persistidas em texto claro. | F01 | Fim de F01 | — |

### F02 — Gestão por proprietário, eventos, publicação e vitrine

**Objetivo:** permitir ao organizador criar, editar e publicar os próprios eventos e exibir os publicados. **Wave:** W02.

**Provides**

- F02.P1 — Evento (ID, nome, início, local, lotação, preço em centavos, proprietário, estado `draft` ou `published`).
- F02.P2 — Página de gestão com URL própria e autorização já vinculada ao proprietário, extensível pelas features seguintes.
- F02.P3 — Vitrine pública dos eventos publicados.
- F02.P4 — Operações de criar, editar e publicar, com validações.

**Consumes**

- Identidade do organizador, para definir o proprietário — produtor F01 (F01.P1).
- Papel e proteção da área de organizador — produtor F01 (F01.P2).
- Sessão — produtor F01 (F01.P3).
- Contas de organizadores e participante para preparar cenários — produtor F01 (F01.P4).

| ID | Critério de aceite | Responsável | Momento | Regras |
|---|---|---|---|---|
| F02-C01 | Organizador cria evento com nome, início, local, lotação e preço; o evento nasce rascunho e aparece na lista dele. | F02 | Fim de F02 | R01, R02 |
| F02-C02 | Criação rejeita campo vazio, lotação não inteira ou menor que 1, preço menor ou igual a zero e início no passado. | F02 | Fim de F02 | R01 |
| F02-C03 | Edição válida persiste; edição com qualquer valor de F02-C02 é rejeitada sem alterar o evento. | F02 | Fim de F02 | R01, R04 |
| F02-C04 | O organizador publica o evento pela página de gestão, que tem URL própria. | F02 | Fim de F02 | R02, R04 |
| F02-C05 | Sem login, a vitrine mostra o evento publicado e não mostra o rascunho. | F02 | Fim de F02 | R02 |
| F02-C06 | A lista do organizador B não mostra eventos de A; a URL de gestão de A não exibe dados a B, participante ou visitante. | F02 | Fim de F02 | R04, R13 |
| F02-C07 | Requisições diretas de B, participante ou visitante para editar ou publicar evento de A são rejeitadas, e o evento não muda. | F02 | Fim de F02 | R13 |

### F03 — Compra web, reserva, preço histórico, pagamento e Meus ingressos

**Objetivo:** vender um ingresso pela vitrine sem exceder a lotação e resolver o pagamento de forma assíncrona. **Wave:** W03.

**Provides**

- F03.P1 — Ingresso (ID, código único, evento, comprador, preço pago em centavos, status, `checkedIn` inicialmente `false`), independente do canal.
- F03.P2 — Operação de compra com reserva atômica, reutilizável por outro canal.
- F03.P3 — Cálculo de vagas ocupadas e disponíveis.
- F03.P4 — Processamento assíncrono do pagamento simulado por worker persistente.
- F03.P5 — Página "Meus ingressos".

**Consumes**

- Identidade do participante, dono do ingresso — produtor F01 (F01.P1).
- Papel de participante — produtor F01 (F01.P2).
- Cadastro e sessão — produtor F01 (F01.P3).
- Estado, lotação e preço do evento — produtor F02 (F02.P1).
- Página de gestão e edição, onde se aplica o limite de lotação — produtor F02 (F02.P2, F02.P4).
- Vitrine, onde a compra é oferecida — produtor F02 (F02.P3).

| ID | Critério de aceite | Responsável | Momento | Regras |
|---|---|---|---|---|
| F03-C01 | Só participante autenticado compra pela vitrine; visitante é levado a entrar e organizador não compra; nesses casos nenhum ingresso é criado. | F03 | Fim de F03 | R06 |
| F03-C02 | Cartão sem exatamente 16 dígitos é rejeitado sem criar ingresso nem ocupar vaga. | F03 | Fim de F03 | R06 |
| F03-C03 | Evento publicado aceita a compra de um ingresso, que nasce pendente, ocupa uma vaga imediatamente e é respondida antes da conclusão do pagamento, inclusive com o cartão `0003` (aprovação em 30 a 40 s), sem depender da resposta do gateway. | F03 | Fim de F03 | R02, R05, R06 |
| F03-C04 | Tentativa direta de compra de rascunho é rejeitada sem criar ingresso. | F03 | Fim de F03 | R02 |
| F03-C05 | Cartão `0001` confirma em 2 a 5 s e `0003` em 30 a 40 s; os ingressos mantêm a vaga ocupada. | F03 | Fim de F03 | R05, R08 |
| F03-C06 | Cartões `0002` e outros finais recusam em 2 a 5 s e `0004` em 30 a 40 s; a vaga é liberada. | F03 | Fim de F03 | R05, R08 |
| F03-C07 | (a) os gates verificam automaticamente a configuração dos intervalos do gateway (2 a 5 s e 30 a 40 s, conforme o final do cartão) e a lógica de agendamento da resposta; (b) atrasos reduzidos existem exclusivamente em testes automatizados, por configuração de teste ausente na subida padrão; (c) os tempos efetivamente observados no modo padrão, com os cartões `0001` e `0003` e sem redução, são comprovados na avaliação desta feature; (d) nenhuma chave real de pagamento é necessária. | F03 | Fim de F03 | — |
| F03-C08 | "Meus ingressos" mostra evento, status (rótulo em português) e código de cada ingresso do participante; códigos não se repetem. | F03 | Fim de F03 | R09 |
| F03-C09 | Sem vaga, a vitrine exibe `Ingressos esgotados`, no lugar da compra ou como resposta à tentativa. | F03 | Fim de F03 | R05, R07 |
| F03-C10 | Compras simultâneas pela operação de compra, em conexões independentes ao banco real, nunca ocupam mais que a lotação; repetido em várias rodadas. | F03 | Fim de F03 | R05, R07 |
| F03-C11 | Reduzir a lotação abaixo das ocupadas (pendentes + confirmados) é rejeitado, inclusive em concorrência com compra; igualar ou aumentar é aceito. | F03 | Fim de F03 | R03, R05 |
| F03-C12 | Após mudar o preço, o ingresso anterior mantém o valor pago e o novo registra o novo preço (conferido por consulta de leitura ao banco). | F03 | Fim de F03 | R03 |
| F03-C13 | Um pagamento rápido iniciado depois de um lento termina primeiro, sem ser bloqueado por ele. | F03 | Fim de F03 | R06, R08 |
| F03-C14 | Reprocessar ou repetir a resposta do gateway não altera ingresso que já saiu de pendente. | F03 | Fim de F03 | R08 |
| F03-C15 | Pagamento pendente sobrevive ao reinício dos serviços da aplicação, sem apagar o banco, e é resolvido depois. | F03 | Fim de F03 | R08 |

### F04 — API de parceiros e consulta multicanal

**Objetivo:** permitir ao parceiro listar, comprar e consultar pelo contrato fixo. **Wave:** W04, em paralelo com F05.

**Provides**

- F04.P1 — As três rotas da API de parceiros, autenticadas.
- F04.P2 — Ingressos vendidos pela API, com e-mail do comprador e sem vínculo com conta.
- F04.P3 — Script de teste que obtém o ID de um ingresso a partir do código (seção 10).

**Consumes**

- Eventos publicados, com ID, nome, início, preço e lotação — produtor F02 (F02.P1).
- Operações de criação, edição e publicação para preparar cenários — produtor F02 (F02.P4).
- Operação de compra com reserva atômica — produtor F03 (F03.P2).
- Vagas disponíveis — produtor F03 (F03.P3).
- Ingresso com código, status e `checkedIn` — produtor F03 (F03.P1).
- Processamento do pagamento — produtor F03 (F03.P4).
- "Meus ingressos", para obter o código de compra web e provar a ausência de vínculo — produtor F03 (F03.P5).

| ID | Critério de aceite | Responsável | Momento | Regras |
|---|---|---|---|---|
| F04-C01 | As três rotas respondem `401` `unauthorized` sem chave e com chave inválida, mesmo com corpo ou ID inválido; a chave do README é aceita. | F04 | Fim de F04 | — |
| F04-C02 | A listagem traz só eventos publicados, com `id` string, `name`, `startsAt` ISO 8601 com offset, `priceCents` e `availableSeats`. | F04 | Fim de F04 | R02, R05 |
| F04-C03 | Compra válida responde `202` com `ticketId`, `code` e `status` `pending`, sem esperar o gateway, e reduz `availableSeats` em um. | F04 | Fim de F04 | R02, R05, R06 |
| F04-C04 | O ingresso da API segue a tabela do gateway: aprovação leva a `confirmed`; recusa a `declined` e devolve a vaga. | F04 | Fim de F04 | R08 |
| F04-C05 | A consulta responde `200` com `ticketId`, `code`, `eventId`, `status` e `checkedIn` (`false` sem check-in); ID inexistente responde `404` `ticket_not_found`. | F04 | Fim de F04 | R09 |
| F04-C06 | JSON inválido, campo faltando, e-mail mal formado ou cartão sem 16 dígitos responde `422` `invalid_request` sem criar ingresso, mesmo com evento inexistente ou esgotado. | F04 | Fim de F04 | R06 |
| F04-C07 | Corpo válido para evento inexistente ou rascunho responde `404` `event_not_available`. | F04 | Fim de F04 | R02 |
| F04-C08 | Corpo válido para evento publicado sem vaga responde `409` `sold_out`. | F04 | Fim de F04 | R07 |
| F04-C09 | Reproduzindo o passo 15 do Fluxo do avaliador, em duas rodadas independentes, cada uma com um evento novo de lotação 5, 30 compras simultâneas pela API com o cartão `4000000000000001` resultam em exatamente 5 `202` e 25 `409`, e os 5 ingressos ficam `confirmed` em até 10 s. | F04 | Fim de F04 | R07, R08 |
| F04-C10 | Compra pela API com e-mail de participante existente não aparece em "Meus ingressos" dele. | F04 | Fim de F04 | R09 |
| F04-C11 | Ingressos da API contam na lotação: não é possível reduzi-la abaixo das ocupadas por eles; novo preço aparece na listagem e não altera o valor de compras anteriores. | F04 | Fim de F04 | R03, R05 |

### F05 — Check-in na gestão

**Objetivo:** permitir ao proprietário validar a entrada pelo código. **Wave:** W04, em paralelo com F04.

**Provides**

- F05.P1 — Operação de check-in na página de gestão, com as mensagens de R10 para eventos ativos.
- F05.P2 — Marcação `checkedIn` verdadeira em ingresso confirmado, sem mudar o status.

**Consumes**

- Página de gestão e autorização do proprietário — produtor F02 (F02.P2).
- Evento e seu estado — produtor F02 (F02.P1).
- Ingresso com código, evento, status e `checkedIn` — produtor F03 (F03.P1).
- Compra web e pagamento para gerar ingressos em cada status — produtor F03 (F03.P2, F03.P4).
- "Meus ingressos", para obter o código e conferir o status — produtor F03 (F03.P5).

F05 não depende de F04: seus critérios usam apenas ingressos da vitrine.

| ID | Critério de aceite | Responsável | Momento | Regras |
|---|---|---|---|---|
| F05-C01 | A página de gestão do proprietário tem o campo de check-in; código confirmado resulta em `Entrada liberada`. | F05 | Fim de F05 | R04, R09, R10 |
| F05-C02 | O mesmo código, informado de novo, resulta em `Ingresso já utilizado`. | F05 | Fim de F05 | R10 |
| F05-C03 | Código pendente ou recusado resulta em `Ingresso não confirmado` e não marca entrada. | F05 | Fim de F05 | R10 |
| F05-C04 | Código inexistente ou de outro evento (mesmo pendente ou já utilizado lá) resulta em `Ingresso inválido para este evento`. | F05 | Fim de F05 | R10 |
| F05-C05 | Tentativas simultâneas do mesmo código resultam em exatamente uma `Entrada liberada`; as demais em `Ingresso já utilizado`. | F05 | Fim de F05 | R10 |
| F05-C06 | B, participante e visitante não fazem check-in em evento de A, nem por requisição direta, e não recebem dado do ingresso. | F05 | Fim de F05 | R13 |

### F06 — Painel integrado

**Objetivo:** mostrar ao proprietário os seis indicadores do evento, somando os dois canais. **Wave:** W05.

**Provides**

- F06.P1 — Painel na página de gestão com Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados.

**Consumes**

- Página de gestão e autorização do proprietário — produtor F02 (F02.P2).
- Lotação e preço atual do evento — produtor F02 (F02.P1).
- Ingressos com status e preço pago — produtor F03 (F03.P1).
- Vagas disponíveis — produtor F03 (F03.P3).
- Vendas da API e suas rotas — produtor F04 (F04.P1, F04.P2).
- Entradas registradas pela operação de check-in — produtor F05 (F05.P1, F05.P2).

| ID | Critério de aceite | Responsável | Momento | Regras |
|---|---|---|---|---|
| F06-C01 | A gestão mostra os seis indicadores; evento sem vendas tem zeros, Receita R$ 0,00 e vagas iguais à lotação. | F06 | Fim de F06 | R04, R12 |
| F06-C02 | Confirmados inclui quem já fez check-in; Pendentes conta só pendentes; recusados não entram em nenhum contador nem na receita. | F06 | Fim de F06 | R05, R12 |
| F06-C03 | No cenário E1 (lotação 2 a R$ 100,00; uma venda web confirmada; uma da API recusada; uma da API confirmada; lotação 3 e preço R$ 150,00; mais uma da API), o painel mostra Confirmados 3, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 350,00, Estornados 0. | F06 | Fim de F06 | R03, R05, R12 |
| F06-C04 | Em E1, a entrada do ingresso web leva Check-ins a 1; repetir o código e tentar o código recusado da API (`Ingresso não confirmado`) não altera o painel. | F06 | Fim de F06 | R10, R12 |
| F06-C05 | Reproduzindo o passo 15 do Fluxo do avaliador, em duas rodadas independentes, cada uma com um evento novo de lotação 5 e 30 compras simultâneas pela API com o cartão `4000000000000001`, o painel de cada evento mostra Confirmados 5 e Vagas 0 em até 10 s. | F06 | Fim de F06 | R07, R12 |
| F06-C06 | B, participante e visitante não veem nenhum indicador do evento de A, inclusive por URL direta. | F06 | Fim de F06 | R13 |

### F07 — Cancelamento, estornos e integração final

**Objetivo:** cancelar um evento publicado de forma irreversível, com efeito em todos os canais e telas. **Wave:** W06.

**Provides**

- F07.P1 — Operação de cancelamento na gestão e estado `cancelled` do evento.
- F07.P2 — Transições `confirmed` → `refunded` e `pending` → `cancelled`.

**Consumes**

- Página de gestão, autorização, estado do evento, vitrine, edição e publicação — produtor F02 (F02.P1, F02.P2, F02.P3, F02.P4).
- Ingressos, compra, vagas, pagamento assíncrono e "Meus ingressos" — produtor F03 (F03.P1, F03.P2, F03.P3, F03.P4, F03.P5).
- Rotas e vendas da API — produtor F04 (F04.P1, F04.P2).
- Operação de check-in e marcações de entrada — produtor F05 (F05.P1, F05.P2).
- Painel — produtor F06 (F06.P1).

| ID | Critério de aceite | Responsável | Momento | Regras |
|---|---|---|---|---|
| F07-C01 | Só o proprietário cancela, pela página de gestão, e só evento publicado; rascunho e requisições de B, participante ou visitante são rejeitados. | F07 | Fim de F07 | R04, R11, R13 |
| F07-C02 | Evento cancelado sai da vitrine e da listagem da API, e compras diretas pelos dois canais são rejeitadas. | F07 | Fim de F07 | R02, R11 |
| F07-C03 | Evento cancelado não pode ser editado, republicado nem descancelado, na tela ou por requisição direta. | F07 | Fim de F07 | R11 |
| F07-C04 | Em até 10 s, nos dois canais, confirmados (inclusive com check-in) viram estornados e pendentes viram cancelados; recusados continuam recusados. | F07 | Fim de F07 | R11 |
| F07-C05 | Passados 45 s da compra lenta, respostas tardias de aprovação (`0003`) e de recusa (`0004`) não mudam o status. | F07 | Fim de F07 | R11 |
| F07-C06 | Após o cancelamento, nenhum código dá entrada: `Evento cancelado` aparece no lugar do campo ou como resposta; se o campo existir, código inexistente ou de outro evento continua `Ingresso inválido para este evento`. | F07 | Fim de F07 | R10, R11 |
| F07-C07 | Compra pela API de evento cancelado, mesmo antes esgotado, responde `404` `event_not_available`. | F07 | Fim de F07 | R02, R11 |
| F07-C08 | Painel do cancelado mostra Vagas 0, Confirmados 0, Pendentes 0, Check-ins 0, Receita R$ 0,00 e Estornados igual ao número de ingressos estornados. | F07 | Fim de F07 | R05, R12 |
| F07-C09 | Compras simultâneas ao cancelamento não deixam ingresso pendente nem confirmado após 10 s. | F07 | Fim de F07 | R07, R11 |
| F07-C10 | Os gates passam com as sete features, incluindo os testes automatizados dos critérios entre features. | F07 | Fim de F07 | — |

## 7. Grafo de dependências e waves

As setas vão do fornecedor ao consumidor. A dependência inclui comportamento exercitado nos testes de integração, mesmo sem chamada direta entre módulos.

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F02 --> F04
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F04 --> F06
  F05 --> F06
  F02 --> F07
  F03 --> F07
  F04 --> F07
  F05 --> F07
  F06 --> F07
```

São 16 dependências. Toda seta vai de uma wave anterior para uma posterior, portanto não há ciclo.

| Wave | Features | Consome diretamente | Execução |
|---|---|---|---|
| W01 | F01 | — | sequencial |
| W02 | F02 | F01 | sequencial |
| W03 | F03 | F01, F02 | sequencial |
| W04 | F04 e F05 | F02, F03 | **paralela**, em branches separadas |
| W05 | F06 | F02, F03, F04, F05 | sequencial |
| W06 | F07 | F02, F03, F04, F05, F06 | sequencial |

Uma wave só começa depois que a anterior estiver aprovada e integrada.

## 8. Critérios cross-feature

A feature consumidora mapeia cada X no seu contrato.

| ID | Relação | Resultado verificável | Consumidora (responsável) | Momento | Regras |
|---|---|---|---|---|---|
| X01 | F01 → F02 | A gerencia E1. B, participante e visitante não obtêm dados pela gestão direta. | F02 | Fim de F02 | R04, R13 |
| X02 | F01 → F03 | Conta nova compra e vê o próprio código em "Meus ingressos". Outra conta não vê o ingresso. | F03 | Fim de F03 | R09 |
| X03 | F02 → F03 | Publicação libera a venda. A ocupação limita a edição de lotação, e novo preço só afeta novas compras. | F03 | Fim de F03 | R02, R03, R05 |
| X04 | F02 → F04 | Rascunho ausente da API; publicado listado com preço em centavos e vagas corretas. | F04 | Fim de F04 | R02, R05 |
| X05 | F03 → F04 | Vitrine e API disputam a mesma última vaga e só uma compra vence. A API consulta um ingresso comprado na vitrine, com o ID obtido pelo mecanismo da seção 10. | F04 | Fim de F04 | R06, R07, R08, R09 |
| X06 | F02 → F05 | Só o dono opera a entrada, e código de outro evento é inválido. | F05 | Fim de F05 | R04, R10, R13 |
| X07 | F03 → F05 | Ingresso pendente não entra; confirmado entra uma vez e mantém o status confirmado. | F05 | Fim de F05 | R08, R09, R10 |
| X08 | F02 → F06 | A gestão mostra apenas os indicadores do evento autorizado e reflete a nova lotação. | F06 | Fim de F06 | R03, R12, R13 |
| X09 | F03 → F06 | Recusa libera a vaga no painel. A receita preserva os valores históricos e exclui pendentes. | F06 | Fim de F06 | R03, R05, R12 |
| X10 | F04 → F06 | Venda da API soma com as da vitrine uma única vez, mesmo com e-mail de conta existente. | F06 | Fim de F06 | R12 |
| X11 | F05 → F06 | Entrada incrementa Check-ins sem reduzir Confirmados ou Receita. | F06 | Fim de F06 | R12 |
| X12 | F02 → F07 | Cancelar remove o evento da vitrine e bloqueia edição e republicação. | F07 | Fim de F07 | R02, R11 |
| X13 | F03 → F07 | Confirmado vira estornado, pendente vira cancelado e resposta tardia não altera o resultado. | F07 | Fim de F07 | R11 |
| X14 | F04 → F07 | O evento sai da API, compra válida retorna `404` e os ingressos da API refletem o cancelamento. | F07 | Fim de F07 | R11 |
| X15 | F05 → F07 | Evento cancelado impede a entrada e mostra `Evento cancelado`. | F07 | Fim de F07 | R10, R11 |
| X16 | F06 → F07 | Após o cancelamento, E3 (um confirmado e um pendente antes) tem Estornados 1 e os demais indicadores zerados. | F07 | Fim de F07 | R05, R12 |
| X17 | F04 + F05 → F06 | Compra pela API → confirmação → consulta com `checkedIn=false` → check-in na gestão → consulta com `checkedIn=true` e status `confirmed` → painel com Check-ins acrescido de um, sem alterar Confirmados nem Receita. | F06 | Fim de F06 | R06, R08, R10, R12 |

X17 não cria dependência nova: exercita F04 → F06 e F05 → F06 em conjunto. No encerramento da W04, com F04 e F05 integradas, executa-se o trecho até a segunda consulta. Essa execução parcial não aprova X17, que só pode ser aprovado por inteiro no contrato de F06.

## 9. Rastreabilidade

### 9.1 Regras → critérios

| Regra | Critérios |
|---|---|
| R01 | F02-C01, F02-C02, F02-C03 |
| R02 | F02-C01, F02-C04, F02-C05, F03-C03, F03-C04, F04-C02, F04-C03, F04-C07, F07-C02, F07-C07, X03, X04, X12 |
| R03 | F03-C11, F03-C12, F04-C11, F06-C03, X03, X08, X09 |
| R04 | F02-C03, F02-C04, F02-C06, F05-C01, F06-C01, F07-C01, X01, X06 |
| R05 | F03-C03, F03-C05, F03-C06, F03-C09, F03-C10, F03-C11, F04-C02, F04-C03, F04-C11, F06-C02, F06-C03, F07-C08, X03, X04, X09, X16 |
| R06 | F03-C01, F03-C02, F03-C03, F03-C13, F04-C03, F04-C06, X05, X17 |
| R07 | F03-C09, F03-C10, F04-C08, F04-C09, F06-C05, F07-C09, X05 |
| R08 | F03-C05, F03-C06, F03-C13, F03-C14, F03-C15, F04-C04, F04-C09, X05, X07, X17 |
| R09 | F03-C08, F04-C05, F04-C10, F05-C01, X02, X05, X07 |
| R10 | F05-C01, F05-C02, F05-C03, F05-C04, F05-C05, F06-C04, F07-C06, X06, X07, X15, X17 |
| R11 | F07-C01, F07-C02, F07-C03, F07-C04, F07-C05, F07-C06, F07-C07, F07-C09, X12, X13, X14, X15 |
| R12 | F06-C01, F06-C02, F06-C03, F06-C04, F06-C05, F07-C08, X08, X09, X10, X11, X16, X17 |
| R13 | F01-C05, F01-C07, F02-C06, F02-C07, F05-C06, F06-C06, F07-C01, X01, X06, X08 |

Trechos de regras distribuídos entre features:

- **R02:** rascunho, publicação e vitrine em F02; compra web em F03; listagem e compra pela API em F04; cancelado em F07.
- **R03:** limite de lotação e preço por compra em F03 (receita no painel em F06).
- **R04:** URL, edição e publicação em F02; check-in em F05; painel em F06; cancelamento em F07.

### 9.2 Dependências → critérios cross-feature

| # | Dependência | O que atravessa | Critérios |
|---|---|---|---|
| 1 | F01 → F02 | identidade, papel e sessão do proprietário | X01 |
| 2 | F01 → F03 | conta e sessão do participante | X02 |
| 3 | F02 → F03 | estado, lotação e preço do evento; vitrine e edição | X03 |
| 4 | F02 → F04 | eventos publicados | X04 |
| 5 | F03 → F04 | reserva, ingresso e pagamento | X05 |
| 6 | F02 → F05 | gestão autorizada e evento | X06 |
| 7 | F03 → F05 | código, status e `checkedIn` | X07 |
| 8 | F02 → F06 | gestão autorizada e lotação | X08 |
| 9 | F03 → F06 | status, vagas e preço pago | X09 |
| 10 | F04 → F06 | vendas da API | X10, X17 |
| 11 | F05 → F06 | entradas registradas | X11, X17 |
| 12 | F02 → F07 | evento, vitrine, edição e publicação | X12 |
| 13 | F03 → F07 | ingressos e pagamento assíncrono | X13 |
| 14 | F04 → F07 | rotas e ingressos da API | X14 |
| 15 | F05 → F07 | operação de check-in | X15 |
| 16 | F06 → F07 | painel | X16 |

## 10. Mecanismo determinístico do X05

A vitrine mostra o código do ingresso, e a consulta da API exige o ID. A ligação é feita por um script de teste, entregue por F04 e documentado no contrato de F04:

1. O avaliador compra na vitrine e copia o código exibido em "Meus ingressos".
2. Executa o script com esse código como único argumento.
3. O script valida o formato do código e o passa como parâmetro (sem concatenar no SQL) a uma consulta **somente leitura** ao PostgreSQL, via `docker compose exec`.
4. Como o código é único, há um único resultado: o script imprime só o ID e sai com código 0. Sem resultado, com formato inválido ou com falha de consulta, escreve o erro em stderr e sai com código diferente de 0.
5. O avaliador usa o ID em `GET /api/partner/tickets/{ticketId}` e compara `code`.

Nenhum endpoint público é criado para essa finalidade.
