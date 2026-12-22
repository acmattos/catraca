# F04 — API de parceiros e consulta multicanal: spec

Fontes: `docs/PRD.md` (F04, seções 5.2 e 10) e o enunciado. Convenções globais: `../F01-identity/spec.md`, seção 9. Protocolo de reserva: `../F03-purchase/spec.md`, seção 8.

## 1. Fronteiras

- Dentro: três rotas de parceiro, autenticação por chave, venda sem conta, consulta de qualquer canal e script código → ID.
- Fora: check-in (F05; F04 só lê `checked_in_at`), painel (F06), cancelamento (F07), outras rotas. Não depende de F05.
- Arquivos próprios: `src/features/partner-api/`, `scripts/ticket-id-by-code.sh` e testes. Sem migração e sem editar arquivos comuns.

## 2. Interfaces fornecidas

### F04.P1 — Rotas (contrato fixo)

Todas exigem `X-Api-Key` igual a `PARTNER_API_KEY`; senão `401` `{"error":"unauthorized"}`.

`GET /api/partner/events` → `200`, lista dos eventos `published`, por início:
`[{"id":"evt_...","name":"...","startsAt":"2030-12-01T20:00:00-03:00","priceCents":10000,"availableSeats":2}]`

`POST /api/partner/events/{eventId}/purchases`, corpo `{"buyerEmail":"ana@example.com","cardNumber":"<16 dígitos>"}` → `202` `{"ticketId":"tkt_...","code":"...","status":"pending"}`.

`GET /api/partner/tickets/{ticketId}` → `200` `{"ticketId","code","eventId","status","checkedIn"}`; inexistente → `404` `{"error":"ticket_not_found"}`.

- **F04.P2** — ingressos com `channel='partner'`, `buyer_email` e `participant_id` nulo.
- **F04.P3** — `scripts/ticket-id-by-code.sh <código>` (seção 9).

## 3. Interfaces consumidas

#### Dependência F02 → F04
- Como encontra: `listPublished` e `events` (F02.P1); rotas de criar, editar e publicar para preparar cenários (F02.P4).
- O que recebe: `id`, `name`, `starts_at`, `price_cents`, `capacity`, `status`.
- Como verifica: item de X04.

#### Dependência F03 → F04
- Como encontra: `purchaseTicket` (F03.P2), `occupiedSeats`/`availableSeats` (F03.P3), `findTicketById` (F03.P1), worker (F03.P4), `GET /my-tickets` (F03.P5); plugin vazio `src/features/partner-api/routes.ts`.
- O que recebe: resultado da compra, vagas, ingresso com código, status e `checkedIn`; processamento do pagamento sem código novo.
- Como verifica: item de X05.

## 4. Persistência

Somente as tabelas existentes. A listagem usa uma única consulta que agrega ocupadas por evento. A consulta de ingresso mapeia `checked_in_at IS NOT NULL` para `checkedIn`, independentemente de quem grava a coluna.

## 5. Erros e precedência

1. **Chave** (hook `onRequest`, antes de ler o corpo; seção 7.1): `401` `{"error":"unauthorized"}`.
2. **Corpo** (`422` `invalid_request`): JSON inválido ou não objeto, `Content-Type` diferente de JSON, corpo vazio ou grande demais, `buyerEmail` ausente, não texto, maior que 254 ou fora de `^[^\s@]+@[^\s@]+\.[^\s@]+$`, `cardNumber` ausente, não texto ou fora de `^[0-9]{16}$`. O tratador de erros do plugin converte os erros de leitura do Fastify (400, 413, 415) para esta resposta.
3. **Evento** (`404` `event_not_available`): inexistente, rascunho ou cancelado.
4. **Vaga** (`409` `sold_out`).

Os passos 3 e 4 vêm de `purchaseTicket`, que verifica o estado antes da ocupação sob o mesmo bloqueio. O plugin aceita parâmetros de até 500 caracteres para que IDs longos também recebam os corpos acima. Falha inesperada: `500` `internal_error`.

## 6. Invariantes

- Toda venda passa por `purchaseTicket`; não há segundo caminho de reserva.
- `availableSeats = capacity − (pending + confirmed)`, nunca negativo.
- Compra pela API não se vincula a conta, mesmo que o e-mail exista.
- Valores de `status`: `pending`, `confirmed`, `declined`, `cancelled`, `refunded`.

## 7. Autorização

Só a chave de parceiro; cookies de sessão não dão acesso. A chave não vai para log.

### 7.1 Comparação da chave

`timingSafeEqual` exige entradas do mesmo tamanho e lança erro caso contrário. Por isso:

1. cabeçalho ausente, não textual ou vazio: `401` imediato;
2. senão, calcula SHA-256 da chave recebida e da configurada (32 bytes cada) e compara os **resumos** com `timingSafeEqual`.

Assim chaves menores, maiores ou de mesmo tamanho seguem o mesmo caminho, sem exceção `500` e sem revelar o tamanho da chave. O processo recusa iniciar com `PARTNER_API_KEY` definida como vazia.

## 8. Decisões técnicas

- Validação manual (sem coerção de tipos do validador do Fastify), para manter o contrato de erros exato.
- `startsAt` formatado sempre com offset `-03:00` e segundos.
- A resposta `202` sai após o `COMMIT` da reserva; nunca espera o gateway.

## 9. Script do X05 (F04.P3)

`scripts/ticket-id-by-code.sh`, POSIX sh, executado na raiz do repositório:

1. exige um único argumento que case `^[A-HJ-NP-Z2-9]{8}$`; senão erro em stderr e saída `2`;
2. envia por stdin a `docker compose exec -T db psql -U catraca -d catraca -At -q -v ON_ERROR_STOP=1 -v code=<código> -f -` os comandos `SET default_transaction_read_only = on;` e `SELECT id FROM tickets WHERE code = :'code';` (parâmetro do psql, sem concatenar no SQL);
3. um resultado: imprime só o ID, saída `0`; nenhum ou falha: mensagem em stderr, saída diferente de `0`.

Nenhum endpoint público é criado para isso.
