# F03 — Compra web, reserva, preço histórico, pagamento e Meus ingressos: spec

Fontes: `docs/PRD.md` (F03) e o enunciado. Convenções globais: `../F01-identity/spec.md`, seção 9.

## 1. Fronteiras

- Dentro: compra de um ingresso na vitrine, reserva, preço pago, gateway simulado, worker, "Meus ingressos", limite de lotação ocupada na edição.
- Fora: API de parceiros (F04), check-in (F05), painel (F06), cancelamento e estorno (F07).

## 2. Interfaces fornecidas

- **F03.P1** — tabela `tickets` e `src/db/tickets.ts`: `findTicketById`, `findTicketByCode`, `listByParticipant`. `checkedIn` é `checked_in_at IS NOT NULL`, inicialmente falso.
- **F03.P2** — `purchaseTicket(pool, { eventId, buyer, cardNumber })` em `src/services/purchase.ts`. `buyer` é `{ channel: 'web', participantId }` ou `{ channel: 'partner', email }`. Retorna `{ ok: true, ticket: { id, code, status: 'pending' } }` ou `{ ok: false, reason: 'event_not_available' | 'sold_out' }`.
- **F03.P3** — `occupiedSeats(client, eventId)` (pendentes + confirmados) em `src/db/tickets.ts` e a regra pura `availableSeats(event, occupied)` (`lotação − ocupadas`; `0` se `cancelled`) em `src/domain/tickets/occupancy.ts`.
- **F03.P4** — `src/domain/payments/gateway.ts` (`simulate(cardNumber)` → `{ outcome, delayMs }`), `src/services/payments.ts` com `applyPaymentResult(pool, ticketId)` (retorna `'applied'` ou `'ignored'`) e `processDueJobs(pool)` (um ciclo: aplica os jobs vencidos e retorna `{ ticketId, result }[]`), e `src/worker.ts`, que só chama `processDueJobs` em laço. `simulate` é pura e recebe o gerador aleatório.
- **F03.P5** — `GET /my-tickets` (participante), do mais novo ao mais antigo. Cada ingresso é uma linha com a tag de abertura em uma só linha e atributos nesta ordem: `<tr data-testid="ticket" data-event-id="evt_..." data-code="K7Q2M9XA" data-status="pending">`, com nome do evento, rótulo (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e código.

Rota de compra: `POST /events/{eventId}/purchases` (campo `cardNumber`), sucesso `303 /my-tickets`.

### Pontos de extensão para a W04
Criados e registrados em `src/app.ts` por F03, vazios, para que F04 e F05 não editem arquivos comuns: `src/features/partner-api/routes.ts` (plugin com prefixo `/api/partner`) e `src/features/checkin/routes.ts`. A seção `src/features/checkin/section.ts` já existe (F02).

## 3. Interfaces consumidas

#### Dependência F01 → F03
- Como encontra: `request.user`, `requireRole('participant')`, `GET/POST /signup` e `/login` (F01.P1, F01.P2, F01.P3).
- O que recebe: `id` do participante (`tickets.participant_id`), papel e sessão.
- Como verifica: item de X02 no contrato.

#### Dependência F02 → F03
- Como encontra: tabela `events`, `findEvent`, `updateEvent` (transação com `FOR UPDATE`), vitrine `GET /` e `GET /events/{id}`, gestão (F02.P1, F02.P2, F02.P3, F02.P4).
- O que recebe: estado, lotação, preço em centavos e proprietário.
- Como verifica: item de X03 no contrato.

## 4. Persistência

`db/migrations/003_tickets.sql` cria `tickets` e `payment_jobs` (F01, seção 9.6). Do cartão nada é guardado: só o resultado simulado e o vencimento.

## 5. Erros

Ordem da compra web: autenticação e papel, formato do cartão, disponibilidade.

| Caso | Resposta |
|---|---|
| visitante / organizador | `303 /login` / `403` |
| `cardNumber` fora de `^[0-9]{16}$` | `422` `Número de cartão inválido`; nada persistido |
| evento inexistente, rascunho ou cancelado | `404` |
| sem vaga | `409` com `Ingressos esgotados` |
| reduzir lotação abaixo das ocupadas | `409` `A lotação não pode ficar menor que as vagas ocupadas` |

`GET /` e `GET /events/{id}` exibem `Ingressos esgotados` no lugar da compra quando não há vaga. Com vaga, a página do evento mostra o formulário ao participante e um link para entrar ao visitante.

## 6. Invariantes

- `pending + confirmed <= capacity` em todo instante confirmado no banco.
- Uma compra cria exatamente um ingresso e um job, ou nada.
- `price_cents` do ingresso é o preço do evento no instante da compra e nunca muda.
- Só ingresso `pending` recebe resultado do gateway.
- Códigos: 8 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, aleatórios (`crypto`), únicos pela restrição `UNIQUE`, com nova tentativa em colisão (`ON CONFLICT (code) DO NOTHING`).

## 7. Autorização

Compra só para participante. "Meus ingressos" filtra por `participant_id = request.user.id`; não há rota que receba o ID de outro participante.

## 8. Decisões técnicas

### 8.1 R07: fundamentação (documentação primária do PostgreSQL, versão 19, consultada em 2026-12-21)

1. Transaction Isolation, 13.2.1 — https://www.postgresql.org/docs/19/transaction-iso.html
   - "Read Committed is the default isolation level in PostgreSQL."
   - "two successive SELECT commands can see different data, even though they are within a single transaction, if other transactions commit changes after the first SELECT starts and before the second SELECT starts."
   - Para `SELECT FOR UPDATE`: "it is the updated version of the row that is locked and returned to the client."
2. Explicit Locking, 13.3.2 e 13.3.4 — https://www.postgresql.org/docs/19/explicit-locking.html
   - "FOR UPDATE causes the rows retrieved by the SELECT statement to be locked as though for update. This prevents them from being locked, modified or deleted by other transactions until the current transaction ends."
   - "The best defense against deadlocks is generally to avoid them by being certain that all applications using a database acquire locks on multiple objects in a consistent order."
3. SELECT, "The Locking Clause" — https://www.postgresql.org/docs/19/sql-select.html
   - A cláusula é `FOR lock_strength [ OF from_reference ] [ NOWAIT | SKIP LOCKED ]`; `SKIP LOCKED` dá visão inconsistente e não serve a uso geral. Aqui não se usa nenhuma das duas opções: a compra deve **esperar**.

### 8.2 R07: estratégia

Transação em **Read Committed**, coordenada pelo caso de uso (`withTransaction`, `src/db/tx.ts`):

1. `SELECT capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE`;
2. se não existe ou `status <> 'published'`, `event_not_available`;
3. **novo comando**: `SELECT count(*) FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')`;
4. se `count >= capacity`, `sold_out`;
5. inserir `tickets` e `payment_jobs`; `COMMIT`.

- **Por que impede a venda acima da lotação:** duas compras do mesmo evento disputam a mesma linha. A segunda fica bloqueada no passo 1 até a primeira terminar; só então executa o passo 3, cujo instantâneo é novo e inclui o ingresso que a primeira confirmou. Logo nunca decidem sobre a mesma contagem.
- **Por que Read Committed basta:** a ordem entre as transações vem do bloqueio explícito, e cada comando posterior vê o que já foi confirmado.
- **Por que não Repeatable Read:** ver 8.2.1.

#### 8.2.1 Bloquear não é alterar: efeito do nível de isolamento

Trechos da mesma documentação (13.2.2 e 13.3.2), consultada em 2026-12-21:

- "a query in a repeatable read transaction sees a snapshot as of the start of the first non-transaction-control statement in the transaction, not as of the start of the current statement within the transaction."
- "But if the first updater commits (and actually updated or deleted the row, not just locked it) then the repeatable read transaction will be rolled back with the message ERROR: could not serialize access due to concurrent update"
- "Within a REPEATABLE READ or SERIALIZABLE transaction, however, an error will be thrown if a row to be locked has changed since the transaction started."

Consequências para este desenho (inferência a partir dos trechos):

- A compra só **bloqueia** a linha do evento, não a altera. Em Repeatable Read, a segunda compra esperaria e, liberado o bloqueio, **não** receberia erro por isso; mas seu instantâneo, tirado no primeiro comando (antes da espera), não incluiria o ingresso gravado pela primeira. A contagem ficaria desatualizada e poderia haver venda acima da lotação.
- Quando a transação concorrente **altera** a linha (edição ou cancelamento), quem esperava em Repeatable Read recebe o erro acima e teria de repetir.
- Serializable acrescenta detecção de anomalias e pode abortar transações com falha de serialização, o que exigiria repetição; não é necessário aqui.
- Em Read Committed, cada comando tem instantâneo novo: o `count(*)`, executado em comando posterior ao bloqueio, enxerga o que foi confirmado antes. Por isso o isolamento, o bloqueio e a contagem separada são mantidos juntos.

- **A ordem importa:** contar antes de bloquear, ou no mesmo comando do bloqueio, usaria um instantâneo anterior à espera.
- **Ordem de bloqueios (um único nível):** toda transação que altera evento, ingresso ou job bloqueia **primeiro a linha do evento** e só depois toca ingressos e jobs. Não há caminho na ordem inversa, portanto não há ciclo de espera. Eventos diferentes não se bloqueiam.
- **Alteração de lotação:** `updateEvent` já bloqueia a mesma linha; depois do bloqueio conta as ocupadas e rejeita `capacity < ocupadas`. Compra e redução se serializam em qualquer ordem.
- **Cancelamento (F07):** mesmo bloqueio. Compra que esperava o cancelamento relê a linha atualizada, vê `cancelled` e recusa; compra confirmada antes é vista pelos `UPDATE` do cancelamento.
- **Regra para código novo:** qualquer operação que aumente a ocupação ou mude estado ou lotação deve seguir este protocolo.

### 8.3 Comprovação

`tests/integration/purchase-concurrency.test.ts` (título `F03-C10`): PostgreSQL real, `Pool` com pelo menos 20 conexões independentes, 30 chamadas simultâneas de `purchaseTicket` em evento novo de lotação 5, repetidas em 10 rodadas; cada rodada exige 5 sucessos, 25 `sold_out` e 5 linhas ocupadas. Outro caso concorre compras com redução de lotação (`F03-C11`). A rajada HTTP do passo 15 pertence a F04.

### 8.4 Pagamento assíncrono

- Ingresso e job são criados na **mesma transação**; a resposta sai após o `COMMIT`, sem chamar o gateway.
- O **worker** é um processo separado (serviço `worker`), fora da transação de compra. A cada 200 ms busca `payment_jobs` com `processed_at IS NULL AND due_at <= clock_timestamp()`, por `due_at`, e aplica cada um em transação própria.
- **Vencimento independente por job:** ninguém dorme esperando um cartão lento; os rápidos vencem antes e são processados antes.
- `processDueJobs` aplica cada job com `applyPaymentResult`, que bloqueia o evento (`FOR UPDATE`); se o evento está `published`, executa `UPDATE tickets SET status = ... WHERE id = $1 AND status = 'pending'` (`approved` → `confirmed`, `declined` → `declined`); grava `processed_at = clock_timestamp()` na mesma transação. 
- **Idempotência:** resposta repetida ou tardia não encontra ingresso `pending` (ou o evento ativo) e só encerra o job. Falha no meio desfaz a transação e o job é tentado no ciclo seguinte.
- **Reinício:** jobs ficam no banco; ao voltar, o worker processa os vencidos. O volume não é apagado.
- **Cancelamento (F07):** passa pendentes a `cancelled` e encerra os jobs sob o mesmo bloqueio; o worker que esperava encontra o evento cancelado e nada altera.
- `due_at` usa `clock_timestamp()` (e não `now()`, que é o início da transação e anteciparia o prazo após espera por bloqueio).

### 8.5 Gateway e prazos

| Final | Resultado | Intervalo | Atraso sorteado |
|---|---|---|---|
| `0001` | aprovado | 2 a 5 s | 2,5 a 4 s |
| `0002` | recusado | 2 a 5 s | 2,5 a 4 s |
| `0003` | aprovado | 30 a 40 s | 30,5 a 39 s |
| `0004` | recusado | 30 a 40 s | 30,5 a 39 s |
| outro | recusado | 2 a 5 s | 2,5 a 4 s |

A folga cobre o ciclo do worker. Intervalos e sorteio são constantes em `gateway.ts`, verificadas por teste sem espera. `GATEWAY_TEST_DELAY_SCALE` (só com `NODE_ENV=test`, ausente na subida padrão) multiplica o atraso, preservando a ordem entre rápidos e lentos.
