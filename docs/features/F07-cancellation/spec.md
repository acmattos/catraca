# F07 — Cancelamento, estornos e integração final: spec

Fontes: `docs/PRD.md` (F07) e o enunciado. Convenções globais: `../F01-identity/spec.md`, seção 9. Protocolo de bloqueio: `../F03-purchase/spec.md`, seção 8.

## 1. Fronteiras

- Dentro: cancelar evento publicado, transições dos ingressos, efeitos em vitrine, API, compra, edição, publicação, check-in, painel e "Meus ingressos".
- Fora: descancelar, excluir, cancelamento pelo participante, estorno financeiro real, notificações.
- Sem migração: `cancelled` e `refunded` já existem no esquema.

## 2. Interfaces fornecidas

- **F07.P1** — `cancelEvent(pool, eventId, ownerId)` em `src/features/cancellation/service.ts`, `POST /organizer/events/{eventId}/cancel` (`303` para a gestão) e a seção com `<form data-testid="cancel-form">` só em eventos publicados.
- **F07.P2** — transições `confirmed` → `refunded` e `pending` → `cancelled`.

Em evento cancelado, a gestão mostra o nome, o estado, o painel e, no lugar do campo de check-in, `<p data-testid="checkin-result">Evento cancelado</p>`; não mostra formulários de edição, publicação ou cancelamento.

## 3. Interfaces consumidas

#### Dependência F02 → F07
- Como encontra: `requireOwnedEvent`, stub `src/features/cancellation/section.ts`, `updateEvent`, `publishEvent`, `listPublished`, `GET /` (F02.P1, F02.P2, F02.P3, F02.P4).
- O que recebe: evento autorizado e seu estado.
- Como verifica: item de X12.

#### Dependência F03 → F07
- Como encontra: `tickets`, `payment_jobs`, `purchaseTicket`, `availableSeats`, `applyPaymentResult`, `GET /my-tickets` (F03.P1, F03.P2, F03.P3, F03.P4, F03.P5).
- O que recebe: ingressos pendentes e confirmados e os jobs abertos.
- Como verifica: item de X13.

#### Dependência F04 → F07
- Como encontra: as três rotas `/api/partner/...` (F04.P1, F04.P2).
- O que recebe: listagem, erros de compra e consulta de status.
- Como verifica: item de X14.

#### Dependência F05 → F07
- Como encontra: `checkIn`, `resolveCheckInMessage`, `src/features/checkin/section.ts` (F05.P1, F05.P2).
- O que recebe: a regra 2 de R10 já implementada e as marcações de entrada.
- Como verifica: item de X15.

#### Dependência F06 → F07
- Como encontra: seção do painel (F06.P1).
- O que recebe: os seis indicadores.
- Como verifica: item de X16.

## 4. Persistência

Uma única transação Read Committed:

1. `SELECT status FROM events WHERE id = $1 AND owner_id = $2 FOR UPDATE`;
2. se não existe, `404`; se `status <> 'published'`, `409`;
3. `UPDATE events SET status = 'cancelled' WHERE id = $1 AND owner_id = $2 AND status = 'published'`. Sucesso exige **exatamente uma** linha atualizada; zero linhas (ou outra quantidade) é rejeição com `ROLLBACK`, sem efeito, e os passos seguintes não rodam;
4. `UPDATE tickets SET status = 'refunded' WHERE event_id = $1 AND status = 'confirmed'`;
5. `UPDATE tickets SET status = 'cancelled' WHERE event_id = $1 AND status = 'pending'`;
6. `UPDATE payment_jobs SET processed_at = clock_timestamp() WHERE processed_at IS NULL AND ticket_id IN (SELECT id FROM tickets WHERE event_id = $1)`; `COMMIT`.

Nenhuma mudança de estado de evento é feita sem filtrar o identificador: o mesmo rigor vale para a publicação e a edição (F02).

As transições são síncronas: ocorrem no próprio pedido, dentro do limite de 10 s.

## 5. Erros

| Caso | Resposta |
|---|---|
| visitante / participante / outro organizador | `303` / `403` / `404` |
| cancelar rascunho ou cancelado | `409` |
| editar cancelado | `409` `Evento cancelado` (verificação adicionada a `updateEvent` sob o bloqueio) |
| publicar cancelado | `409` (já exige `draft`) |
| comprar pela vitrine / API | `404` / `404` `event_not_available` |

## 6. Invariantes

- `cancelled` é final.
- Cancelar um evento não altera outro evento, seus ingressos, vendas, pagamentos ou indicadores, seja do mesmo organizador ou de outro.
- Evento cancelado não tem ingresso `pending` nem `confirmed`; vagas disponíveis `0`.
- `declined` permanece `declined`.
- Resposta tardia do gateway não altera ingresso.

## 7. Autorização

Somente o proprietário, verificado no servidor na própria transação.

## 8. Decisões técnicas e concorrência

- O mesmo bloqueio da linha do evento usado por compra, pagamento, check-in e edição serializa todos com o cancelamento. Compra que espera relê o estado e recusa; compra anterior é alcançada pelos `UPDATE`; worker que espera encontra o evento cancelado.
- A ordem é evento, depois ingressos, depois jobs: sem ciclo de espera.
- `checked_in_at` é mantido no ingresso estornado; o painel só conta check-ins de confirmados.
- Na gestão, a mensagem substitui o campo (permitido por R10); uma requisição direta de check-in segue a lista: código de outro evento ou inexistente → `Ingresso inválido para este evento`; do próprio evento → `Evento cancelado`.

## 9. Teste determinístico de respostas tardias

O cancelamento encerra os jobs, portanto esperar 45 s não faz o gateway tardio ser processado. `tests/integration/late-gateway.test.ts` (título `X13 F07-C05 late gateway results`) força esse processamento com o banco PostgreSQL real e os casos de uso reais (`purchaseTicket`, `applyPaymentResult`, `cancelEvent`, `processDueJobs`, `getDashboard`), no banco `catraca_test`, sem worker concorrente e sem endpoint público:

1. cria evento com um ingresso levado a `confirmed` por `applyPaymentResult` e outro `pending`; cancela (ficam `refunded` e `cancelled`);
2. para cada resultado tardio (`approved` e `declined`), reabre os jobs dos dois ingressos: `UPDATE payment_jobs SET outcome = $2, processed_at = NULL, due_at = clock_timestamp() - interval '1 second' WHERE ticket_id = $1`;
3. chama `processDueJobs`, a mesma função do worker;
4. prova que houve processamento: os dois IDs retornam com `ignored` e `processed_at` volta a ser preenchido;
5. prova que nada mudou: `refunded` e `cancelled`; vagas disponíveis `0`; receita `R$ 0,00`; Confirmados, Pendentes e Check-ins `0`; Estornados `1`;
6. controle: a mesma reabertura em ingresso `pending` de evento ativo retorna `applied` e muda o status, mostrando que o mecanismo exercita de fato a aplicação.

O contrato repete a reabertura no ambiente de avaliação, processada pelo worker real.

## 10. Integração final

`npm run gates` cobre as sete features, com um teste automatizado por critério X01 a X17, identificado no título. F07 cria `tests/integration/cancellation.test.ts` para X12 a X16.
