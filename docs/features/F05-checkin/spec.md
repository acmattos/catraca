# F05 — Check-in na gestão: spec

Fontes: `docs/PRD.md` (F05) e o enunciado. Convenções globais: `../F01-identity/spec.md`, seção 9.

## 1. Fronteiras

- Dentro: campo de check-in na gestão, operação, mensagens de R10 e marcação de entrada.
- Fora: desfazer check-in, API (F04, da qual não depende), painel (F06), cancelamento (F07). O efeito do evento cancelado é comprovado só em F07.
- Arquivos próprios: `src/features/checkin/`, `src/domain/checkin/` e testes. Sem migração e sem editar arquivos comuns.

## 2. Interfaces fornecidas

- **F05.P1** — `checkIn(pool, { eventId, ownerId, code })` em `src/features/checkin/service.ts` e `POST /organizer/events/{eventId}/check-in` (campo `code`). Responde `200` com a página de gestão e uma única linha `<p data-testid="checkin-result">MENSAGEM</p>`. A seção mostra `<form data-testid="checkin-form">` em eventos publicados.
- **F05.P2** — `tickets.checked_in_at` preenchido em ingresso confirmado, sem mudar `status`.

## 3. Interfaces consumidas

#### Dependência F02 → F05
- Como encontra: `requireRole`, `requireOwnedEvent`, `renderManagementPage`, stub `src/features/checkin/section.ts` (F02.P2), evento (F02.P1).
- O que recebe: evento autorizado com `id`, `owner_id` e `status`.
- Como verifica: item de X06.

#### Dependência F03 → F05
- Como encontra: tabela `tickets` (F03.P1), stub `src/features/checkin/routes.ts`; compra web e worker para gerar os status (F03.P2, F03.P4); `GET /my-tickets` para obter o código (F03.P5).
- O que recebe: código, evento, status e `checked_in_at`.
- Como verifica: item de X07.

## 4. Persistência

Só atualiza `tickets.checked_in_at`.

## 5. Mensagens e erros

O código recebido tem os espaços das pontas removidos e é convertido para maiúsculas. Vale a primeira situação verdadeira:

1. não existe ingresso com esse código **neste evento**: `Ingresso inválido para este evento`;
2. evento `cancelled`: `Evento cancelado`;
3. status diferente de `confirmed`: `Ingresso não confirmado`;
4. `checked_in_at` preenchido: `Ingresso já utilizado`;
5. caso contrário: `Entrada liberada`.

Acesso indevido: visitante `303 /login`, participante `403`, outro organizador `404`, sem resultado de check-in.

## 6. Invariantes

- Cada ingresso dá no máximo uma `Entrada liberada`.
- Só ingresso `confirmed` recebe `checked_in_at`.
- A resposta nunca traz dados de ingresso de outro evento.

## 7. Autorização

Rota com `requireRole('organizer')` e propriedade do evento verificada no servidor, dentro da mesma transação.

## 8. Decisões técnicas

- Transação Read Committed: `SELECT ... FROM events WHERE id=$1 AND owner_id=$2 FOR UPDATE`; depois busca por `code` **e** `event_id`; decide e grava. Segue o protocolo de bloqueio de F03 (evento, depois ingressos), o que serializa tentativas simultâneas e o futuro cancelamento.
- A decisão é uma função pura `resolveCheckInMessage(event, ticket)` em `src/domain/checkin/message.ts`, com as cinco regras, testada sem HTTP nem banco; a transação fica em `service.ts`.
- Consultar por código e evento juntos torna "outro evento" indistinguível de "inexistente".
