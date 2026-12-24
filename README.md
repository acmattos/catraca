# catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups).

## Estágio atual

Infraestrutura pronta e F01 (identidade e acesso) implementada e **aprovada na avaliação independente 001** (SHA avaliado `7d8a5b710984967e6e3fc0372424fed632961f61`): cadastro de participante, login, logout, papéis e contas de demonstração. F02 (criação, edição e publicação de eventos, vitrine pública e página de gestão) está implementada e **aprovada na avaliação independente 001** (SHA avaliado `3f48e337e2490c64c71f4ee2229055b199e6c12e`). F03 (compra na vitrine, reserva, preço histórico, pagamento simulado assíncrono e "Meus ingressos") está implementada e **aprovada na avaliação independente 001** (SHA avaliado `28bcfaffa01c6be0fa1607de2b4b41b98253d1e0`). F04 (API de parceiros e consulta multicanal) está implementada e **aprovada na avaliação independente 001** (SHA avaliado `bf4cfa8d1ec3c44fbb5a40a53fecc38d97d98bcd`, 13 de 13 itens). F05 (check-in na gestão) está implementada e **aprovada na avaliação independente 001** (SHA avaliado `ec8d53a0c29da02daff93408a8baf5e2d4e1a61f`, 8 de 8 itens). F06 (painel integrado) está implementada e **aprovada na avaliação independente 001** (SHA avaliado `178454446dcddaebca3739a918275b3d4a28a5f4`, 11 de 11 itens). F07 (cancelamento, estornos e integração final) está implementada e **aprovada na avaliação independente 001** (SHA avaliado `ed6643fbe56cd11a11616e258234586a306c56b8`, 17 de 17 itens).

## Como rodar

Pré-requisitos: Linux ou macOS com Docker (com Compose), Git e Node.js LTS. Não é preciso `npm install` nem arquivo `.env`.

```bash
npm run up     # constrói, sobe, migra, executa a seed e espera o /health
npm run gates  # tipos, build, Vitest e Playwright, em contêineres
npm run down   # encerra, preservando os dados do banco
```

Repetir a seed com o projeto no ar: `docker compose exec -T app npm run seed`.

Um arquivo de teste: `npm run test:file -- tests/unit/config.test.ts`.

A primeira execução baixa as imagens (a do Playwright tem alguns gigabytes).

Outra porta: `APP_PORT=3200 npm run up`. Para manter duas cópias lado a lado, dê a cada uma um `COMPOSE_PROJECT_NAME` e uma porta.

## Endereços

| O quê | Endereço |
|---|---|
| Aplicação (`$WEB`) | http://localhost:3100 |
| Vitrine de eventos | http://localhost:3100/ |
| Meus ingressos (participante) | http://localhost:3100/my-tickets |
| Criar conta de participante | http://localhost:3100/signup |
| Entrar | http://localhost:3100/login |
| Minha conta | http://localhost:3100/account |
| Área do organizador | http://localhost:3100/organizer |
| Verificação de saúde | http://localhost:3100/health |
| API de parceiros (`$API`) | http://localhost:3100 (rotas `/api/partner/events`, `/api/partner/events/{eventId}/purchases` e `/api/partner/tickets/{ticketId}`) |

## Credenciais

- Chave de parceiro de demonstração: `catraca-demo-partner-key` (variável `PARTNER_API_KEY`).
- Contas criadas pela seed (não há cadastro público de organizador):

| Papel | E-mail | Senha |
|---|---|---|
| Organizador A | `organizer.a@catraca.test` | `organizer-a-password` |
| Organizador B | `organizer.b@catraca.test` | `organizer-b-password` |
| Participante | `participant@catraca.test` | `participant-password` |

## Pagamento simulado

Nenhuma chave de pagamento é necessária. A compra responde na hora, com o ingresso `pendente` e a vaga já reservada; o serviço `worker` aplica a resposta depois (recarregue "Meus ingressos"). O número do cartão tem 16 dígitos, e o final decide:

| Final | Resultado | Prazo |
|---|---|---|
| `0001` | aprovado | 2 a 5 s |
| `0002` | recusado | 2 a 5 s |
| `0003` | aprovado | 30 a 40 s |
| `0004` | recusado | 30 a 40 s |
| outro | recusado | 2 a 5 s |

## API de parceiros

Todas as rotas exigem o cabeçalho `X-Api-Key` com a chave de parceiro (a de demonstração está em [Credenciais](#credenciais)). Sessão de navegador não dá acesso.

```bash
API=http://localhost:3100
KEY=catraca-demo-partner-key

# Eventos publicados, por início
curl -H "X-Api-Key: $KEY" "$API/api/partner/events"

# Compra sem conta (troque evt_... pelo id da listagem); o final do cartão decide o pagamento
CARD=$(printf '400000000000%s' 0001)
curl -X POST "$API/api/partner/events/evt_.../purchases" \
  -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' \
  -d "{\"buyerEmail\":\"ana@example.com\",\"cardNumber\":\"$CARD\"}"

# Consulta de um ingresso de qualquer canal (troque tkt_... pelo ticketId)
curl -H "X-Api-Key: $KEY" "$API/api/partner/tickets/tkt_..."
```

| Rota | Sucesso |
|---|---|
| `GET /api/partner/events` | `200` `[{"id":"evt_...","name":"...","startsAt":"2030-12-01T20:00:00-03:00","priceCents":10000,"availableSeats":2}]` |
| `POST /api/partner/events/{eventId}/purchases`, corpo `{"buyerEmail":"...","cardNumber":"<16 dígitos>"}` | `202` `{"ticketId":"tkt_...","code":"...","status":"pending"}` |
| `GET /api/partner/tickets/{ticketId}` | `200` `{"ticketId":"tkt_6t140rsyhwdr","code":"4CMBXQB9","eventId":"evt_ifadlhp0lh34","status":"confirmed","checkedIn":false}` |

A compra responde `202` com o ingresso pendente e a vaga reservada, sem esperar o pagamento. Ela não se vincula a nenhuma conta, mesmo que o e-mail exista.

| Resposta de erro | Quando |
|---|---|
| `401` `{"error":"unauthorized"}` | chave ausente ou errada |
| `422` `{"error":"invalid_request"}` | corpo da compra inválido |
| `404` `{"error":"event_not_available"}` | compra em evento inexistente, rascunho ou cancelado |
| `409` `{"error":"sold_out"}` | evento sem vaga |
| `404` `{"error":"ticket_not_found"}` | ingresso inexistente |

### ID do ingresso a partir do código

"Meus ingressos" mostra o código, e a consulta da API pede o ID. Na raiz do repositório, com o projeto no ar:

```bash
# Substitua pelo código exibido em Meus ingressos
scripts/ticket-id-by-code.sh ABCD2345
```

O código tem 8 caracteres (letras maiúsculas sem `I` e `O`, e dígitos de `2` a `9`). O script só lê o banco e sai com:

| Saída | Significado |
|---|---|
| `0` | encontrado; imprime apenas o ID |
| `1` | nenhum ingresso com o código, ou a consulta falhou |
| `2` | uso incorreto (é preciso exatamente um código válido) |

## Check-in

O organizador dono do evento abre a página de gestão (`/organizer/events/<id>`), preenche o campo "Código do ingresso" e usa o botão "Fazer check-in". O campo aparece em eventos publicados. A página responde com uma destas mensagens:

| Mensagem | Quando |
|---|---|
| `Entrada liberada` | ingresso confirmado deste evento, ainda sem entrada |
| `Ingresso já utilizado` | a entrada já foi registrada |
| `Ingresso não confirmado` | ingresso deste evento que não está confirmado |
| `Ingresso inválido para este evento` | código inexistente ou de outro evento |

Visitantes, participantes e outros organizadores não fazem check-in. Depois de uma `Entrada liberada`, `GET /api/partner/tickets/{ticketId}` devolve `checkedIn=true`.

## Painel do evento

Entre como o organizador dono do evento, abra a [área do organizador](http://localhost:3100/organizer) e a página de gestão do evento (`/organizer/events/<id>`). O painel está nessa página e soma as vendas da vitrine e da API. Para ver valores novos, recarregue a página. Só o proprietário do evento vê o painel.

| Indicador | O que conta |
|---|---|
| Confirmados | ingressos confirmados, inclusive os que já fizeram check-in |
| Pendentes | ingressos aguardando o pagamento |
| Check-ins | ingressos confirmados com entrada registrada |
| Vagas disponíveis | lotação menos confirmados e pendentes (zero em evento cancelado) |
| Receita | soma do valor pago pelos confirmados, ao preço de cada compra |
| Estornados | ingressos estornados |

A F06 foi desenvolvida na `main`, nestes commits:

| SHA | Horário | Mensagem |
|---|---|---|
| `78a64c3a3df466f92bda430504ed950f4ff82215` | 2026-12-23T20:04:43-03:00 | feat: add event dashboard aggregate query |
| `6f7428edc1bea1cf14319c305d0d548c2d645999` | 2026-12-23T20:05:19-03:00 | feat: show the dashboard on the event management page |
| `178454446dcddaebca3739a918275b3d4a28a5f4` | 2026-12-23T20:05:40-03:00 | test: cover scenario E1, purchase bursts and X17 on the dashboard |

## Cancelamento e estornos

O organizador dono do evento abre a página de gestão (`/organizer/events/<id>`) de um evento publicado e usa o botão "Cancelar evento". O cancelamento não pode ser desfeito. No mesmo pedido:

- os ingressos confirmados passam a estornados e os pendentes, a cancelados; uma resposta tardia do pagamento não altera ingresso;
- o evento sai da vitrine e da listagem da API, a compra é recusada nos dois canais, e não é mais possível editar nem publicar;
- a gestão mostra `Evento cancelado` no lugar do check-in, e o painel conta os estornados, com zero vagas disponíveis.

O estorno é simulado: não há movimentação financeira real.

A [avaliação 001 da F07](docs/features/F07-cancellation/evaluations/evaluation-001.md) aprovou 17 de 17 itens no SHA `ed6643f` e comprovou os critérios X12 a X16. O X17 foi aprovado na avaliação da F06.

A F07 foi desenvolvida na `main`, nestes commits:

| SHA | Horário | Mensagem |
|---|---|---|
| `aae671419d17f5d249cf8ee92c7f2fd90fd63208` | 2026-12-24T13:28:43-03:00 | feat: add transactional event cancellation and ticket refunds |
| `fa561c76ee3d8e372df59227939fb50839227261` | 2026-12-24T13:28:48-03:00 | feat: integrate cancellation into event management |
| `ed6643fbe56cd11a11616e258234586a306c56b8` | 2026-12-24T13:28:52-03:00 | test: cover cancellation concurrency and cross-channel scenarios |

## Decisões

### Stack

| Escolha | Por quê |
|---|---|
| Monólito modular em TypeScript e Node.js | Venda, pagamento e cancelamento mudam os mesmos dados e cabem em transações de um só banco. O host exige apenas Docker, Git e Node.js. As camadas são separadas em `src/domain/`, casos de uso e HTTP, e [um teste](tests/unit/architecture.test.ts) faz as fronteiras valerem. |
| Fastify com HTML renderizado no servidor | As telas são formulários e listas, recarregar a página basta e a qualidade visual está fora de escopo. Não há aplicação de cliente para construir, e a autorização é toda verificada no servidor. |
| PostgreSQL com SQL explícito via `pg` | A lotação depende de bloqueio de linha e da ordem dos comandos na transação, que ficam visíveis no código. |
| Worker persistente | A compra responde sem esperar o gateway, e o pagamento pendente sobrevive ao reinício dos serviços. |
| Docker Compose | Um comando sobe banco, aplicação e worker a partir de um clone limpo, e outro derruba tudo. |
| Vitest e Playwright | Vitest cobre as regras puras e a integração com um PostgreSQL real, necessária para provar concorrência; Playwright cobre os fluxos no navegador e por HTTP. |

### R07: nunca vender além da lotação

Os dois canais vendem só por `purchaseTicket` ([src/services/purchase.ts](src/services/purchase.ts)), em uma transação Read Committed ([src/db/tx.ts](src/db/tx.ts)):

1. `SELECT ... FOR UPDATE` bloqueia a linha do evento ([src/db/events.ts](src/db/events.ts));
2. um comando **posterior** conta os ingressos pendentes e confirmados, e por isso vê o que foi confirmado no banco durante a espera;
3. havendo vaga, o ingresso e o job de pagamento são gravados antes do `COMMIT`.

Compras do mesmo evento entram em fila nesse bloqueio; eventos diferentes não se bloqueiam. Edição de lotação, resposta do pagamento, check-in e cancelamento bloqueiam a mesma linha primeiro. Assim, reduzir a lotação durante uma venda não deixa o evento acima do limite.

| Prova | Teste |
|---|---|
| 30 compras simultâneas para 5 vagas, em 10 rodadas, e contagem feita depois do bloqueio | [purchase-concurrency.test.ts](tests/integration/purchase-concurrency.test.ts) (F03-C10) |
| Redução de lotação disputando com compras | [capacity.test.ts](tests/integration/capacity.test.ts) (F03-C11) |
| Vitrine e API disputando a última vaga | [multichannel.test.ts](tests/integration/multichannel.test.ts) (X05) |
| Duas rajadas de 30 compras por HTTP: 5 `202` e 25 `409` | [partner-burst.spec.ts](tests/e2e/partner-burst.spec.ts) (F04-C09) |

### Resposta assíncrona do gateway

- A compra grava o ingresso `pending`, com a vaga já reservada, e um registro em `payment_jobs` ([migração 003](db/migrations/003_tickets.sql)) na mesma transação. A resposta sai na hora: `202` na API e, na vitrine, redirecionamento para "Meus ingressos".
- O gateway simulado ([src/domain/payments/gateway.ts](src/domain/payments/gateway.ts)) decide na compra o resultado e a data em que a resposta vence, pelo final do cartão ([tabela](#pagamento-simulado)). O sorteio usa 2,5 a 4 s e 30,5 a 39 s, dentro dos prazos prometidos, com folga para o ciclo do worker. O número do cartão não é gravado.
- O worker ([src/worker.ts](src/worker.ts)) procura jobs vencidos a cada 200 ms e aplica cada um ([src/services/payments.ts](src/services/payments.ts)) com o evento bloqueado. Só muda um ingresso `pending` de evento publicado, com job aberto: repetir a resposta não tem efeito.
- O cancelamento encerra os jobs do evento na mesma transação em que estorna e cancela os ingressos. Uma resposta tardia não altera nada ([late-gateway.test.ts](tests/integration/late-gateway.test.ts)).
- Só os testes reduzem o atraso, com `GATEWAY_TEST_DELAY_SCALE`. Fora de `NODE_ENV=test`, a variável impede a subida ([src/config.ts](src/config.ts)).

### Isolamento da avaliação

Quem implementou não avaliou. As regras estão em [AGENTS.md](AGENTS.md#avaliação-independente) e os registros, em cada relatório:

- avaliação em outra sessão, de contexto vazio, que recebe o SHA completo, o contrato e o `AGENTS.md`, sem a conclusão do implementador; o avaliador lê os artefatos do repositório, mas não corrige a implementação;
- checkout limpo do SHA exato, com `COMPOSE_PROJECT_NAME` e porta próprios e banco vazio no início;
- contrato executável: itens com comandos e resultado esperado, e veredito por item com a saída observada;
- ferramenta e modelo registrados em cada relatório (Claude Code, Opus 5.6);
- um relatório por arquivo, escrito pelo avaliador e commitado sem edição, em um único commit (`git log -- <caminho>`). Os SHA-256 estão no [mapa](#mapa-dos-artefatos).

Condições de execução conferidas na máquina de desenvolvimento, cujos registros não são versionados: cada avaliação rodou em um clone próprio, em uma sessão nova, com a memória automática do Claude Code desativada. A orquestração foi feita por uma sessão separada das que executaram o trabalho.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD | [docs/PRD.md](docs/PRD.md) |
| Estado do projeto | [docs/project-state.json](docs/project-state.json) |
| Instruções para agentes | [AGENTS.md](AGENTS.md) |
| Spec, plano, contrato e avaliações das sete features | [docs/features/](docs/features/), uma pasta por feature (tabela abaixo) |
| Pull Requests da wave paralela | [PR #1 (F04)](https://github.com/acmattos/catraca/pull/1) e [PR #2 (F05)](https://github.com/acmattos/catraca/pull/2), detalhados em [Desenvolvimento paralelo da W04](#desenvolvimento-paralelo-da-w04) |

Cada pasta de feature contém a spec, o plano, o contrato e as avaliações (`evaluations/`).

| Pasta da feature | Spec, plano e contrato | Relatório (aprovado) |
|---|---|---|
| [F01: Identidade, sessão, papéis e seed de usuários](docs/features/F01-identity/) | [spec](docs/features/F01-identity/spec.md), [plano](docs/features/F01-identity/plan.md), [contrato](docs/features/F01-identity/contract.md) | [avaliação 001](docs/features/F01-identity/evaluations/evaluation-001.md) |
| [F02: Gestão por proprietário, eventos, publicação e vitrine](docs/features/F02-events/) | [spec](docs/features/F02-events/spec.md), [plano](docs/features/F02-events/plan.md), [contrato](docs/features/F02-events/contract.md) | [avaliação 001](docs/features/F02-events/evaluations/evaluation-001.md) |
| [F03: Compra web, reserva, preço histórico, pagamento e Meus ingressos](docs/features/F03-purchase/) | [spec](docs/features/F03-purchase/spec.md), [plano](docs/features/F03-purchase/plan.md), [contrato](docs/features/F03-purchase/contract.md) | [avaliação 001](docs/features/F03-purchase/evaluations/evaluation-001.md) |
| [F04: API de parceiros e consulta multicanal](docs/features/F04-partner-api/) | [spec](docs/features/F04-partner-api/spec.md), [plano](docs/features/F04-partner-api/plan.md), [contrato](docs/features/F04-partner-api/contract.md) | [avaliação 001](docs/features/F04-partner-api/evaluations/evaluation-001.md) |
| [F05: Check-in na gestão](docs/features/F05-checkin/) | [spec](docs/features/F05-checkin/spec.md), [plano](docs/features/F05-checkin/plan.md), [contrato](docs/features/F05-checkin/contract.md) | [avaliação 001](docs/features/F05-checkin/evaluations/evaluation-001.md) |
| [F06: Painel integrado](docs/features/F06-dashboard/) | [spec](docs/features/F06-dashboard/spec.md), [plano](docs/features/F06-dashboard/plan.md), [contrato](docs/features/F06-dashboard/contract.md) | [avaliação 001](docs/features/F06-dashboard/evaluations/evaluation-001.md) |
| [F07: Cancelamento, estornos e integração final](docs/features/F07-cancellation/) | [spec](docs/features/F07-cancellation/spec.md), [plano](docs/features/F07-cancellation/plan.md), [contrato](docs/features/F07-cancellation/contract.md) | [avaliação 001](docs/features/F07-cancellation/evaluations/evaluation-001.md) |

SHA-256 dos relatórios:

```text
d04d042b804432254a62cd6b0ec8b0cc854750590d993ba6ba03324b631b1849  F01
bcb29b7b8930441f8ffebabbf4be0d02d94755baabdc9bd48e9aea09f5cdb451  F02
65fc72e891bf51788d30e0dd5041d9249694bdcbce58ec8a4f4c37bd15fb20a7  F03
dd59cc0b505589f40820f700b551b5d82d8b756afa7b33c81e6357de54fac118  F04
b1a71278d1bd50445d482b6d56fe6f182308802e8479ac62cad9966da19683ea  F05
b9f6bd7232add62430aa4e02cd1176d8c2e6a13c0f81583336798ba6c7b52cc8  F06
7b5e1c2a0f4520f2a2706b7c2bb6b6433b6f191321722f1227d3fb454a3395f1  F07
```

## Desenvolvimento paralelo da W04

F04 e F05 foram desenvolvidas em paralelo, a partir da base comum `58732f2fbb47b3daec5d852838432cad97e04e59`, cada uma com branch, worktree, `COMPOSE_PROJECT_NAME` e `APP_PORT` próprios.

| Feature | Pull Request | Branch | Worktree | `COMPOSE_PROJECT_NAME` | `APP_PORT` |
|---|---|---|---|---|---|
| F04 | [PR #1](https://github.com/acmattos/catraca/pull/1) | `feature/partner-api` | `catraca-f04` | `catraca_w04_f04` | `3204` |
| F05 | [PR #2](https://github.com/acmattos/catraca/pull/2) | `feature/check-in` | `catraca-f05` | `catraca_w04_f05` | `3205` |

### Commits das duas branches

| Feature | SHA | Horário | Mensagem |
|---|---|---|---|
| F04 | `fe4702f4f127131ea1648e9beeb5e4bff75b9c31` | 2026-12-23T16:12:13-03:00 | feat: add partner API key authentication and error handling |
| F04 | `8769aab45dd6e10d611eb1c2de8b6c81c1db9ddc` | 2026-12-23T17:26:27-03:00 | feat: add partner API event listing and ticket lookup |
| F04 | `cb87a455e44312790fc1f764783bf0ec8b2b0a73` | 2026-12-23T17:26:32-03:00 | fix: skip web session lookup on partner API routes |
| F04 | `17db5e71fdfcdb692c93378b519b871796827883` | 2026-12-23T18:03:12-03:00 | feat: add partner API ticket purchase |
| F04 | `bf4cfa8d1ec3c44fbb5a40a53fecc38d97d98bcd` | 2026-12-23T18:28:26-03:00 | feat: add ticket lookup by code script and multichannel tests |
| F04 | `2bcfcc39c57b8d15ffb13d25ada416426578bf69` | 2026-12-23T18:57:42-03:00 | docs: add F04 evaluation report 001 (approved) |
| F05 | `0714386ede3b7e427cc8f6f1cb5012aac1ed3190` | 2026-12-23T16:12:16-03:00 | feat: add check-in message rules |
| F05 | `250e95ef016018dddd8d44d783bed281128df8ea` | 2026-12-23T16:58:24-03:00 | feat: add transactional ticket check-in |
| F05 | `ec8d53a0c29da02daff93408a8baf5e2d4e1a61f` | 2026-12-23T18:03:15-03:00 | feat: add check-in to the event management page |
| F05 | `dab99f63939a21d64018843470308575ab64d9b5` | 2026-12-23T18:47:16-03:00 | docs: add F05 evaluation report 001 (approved) |

O trabalho se sobrepôs no tempo. O F04 foi do primeiro commit às 16:12:13 ao último às 18:57:42; o F05, das 16:12:16 às 18:47:16 (2026-12-23, -03:00). Os commits das duas branches se intercalam, e o intervalo do F05 fica inteiro dentro do intervalo do F04. As duas branches não têm nenhum arquivo alterado em comum.

### Integração na `main`

Os dois Pull Requests foram integrados com merge commit.

| Pull Request | Merge commit | Pais | Horário |
|---|---|---|---|
| [PR #1](https://github.com/acmattos/catraca/pull/1) | `3be3e527de5f67f738c356b461b040c0d4b7fc0e` | `58732f2` e `2bcfcc3` | 2026-12-23T19:12:31-03:00 |
| [PR #2](https://github.com/acmattos/catraca/pull/2) | `c90263f3137d0056052594e16fe87b1fd699a7c3` | `3be3e52` e `dab99f6` | 2026-12-23T19:17:17-03:00 |

## Resultados da integração

Validação sobre a `main` integrada, em `c90263f3137d0056052594e16fe87b1fd699a7c3`:

- **Gates:** 28 arquivos e 389 testes Vitest, mais 9 testes Playwright, sem regressão de F01 a F05.
- **Contratos:** F04 (V01 a V13) e F05 (V01 a V08) executados integralmente, sem falhas.
- **X17, parcial:** comprovados a compra pela API, a confirmação com atraso real de cerca de 4 s, `checkedIn=false`, o check-in pela gestão, `checkedIn=true` com o ingresso ainda `confirmed` e a segunda entrada recusada.

**O X17 completo, que inclui o painel, foi comprovado e aprovado no item F06-V11 da [avaliação 001 da F06](docs/features/F06-dashboard/evaluations/evaluation-001.md):** compra pela API, confirmação, `checkedIn=false`, painel, check-in pela gestão, `checkedIn=true` e painel.
