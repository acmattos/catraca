# F02 — Gestão por proprietário, eventos, publicação e vitrine: spec

Fontes: `docs/PRD.md` (F02) e o enunciado. Convenções globais: `../F01-identity/spec.md`, seção 9.

## 1. Fronteiras

- Dentro: criar, listar, editar e publicar os próprios eventos; vitrine e página pública; página de gestão e seus pontos de extensão.
- Fora: compra e ocupação (F03), API (F04), check-in (F05), painel (F06), cancelamento (F07), exclusão e despublicação de evento.

## 2. Interfaces fornecidas

- **F02.P1** — tabela `events` e `src/db/events.ts`: `findEvent(client, id)`, `findOwnedEvent(client, id, ownerId)`, `listPublished(client)`.
- **F02.P2** — página de gestão `GET /organizer/events/{eventId}`, com:
  - `requireOwnedEvent(request)` em `src/web/management/ownership.ts` (usar em toda rota sob essa URL);
  - `src/web/management/sections.ts`: lista ordenada de `ManagementSection = (ctx: { event, pool }) => Promise<string>` na ordem editar, publicar, check-in, painel, cancelar;
  - stubs que devolvem texto vazio em `src/features/checkin/section.ts`, `src/features/dashboard/section.ts` e `src/features/cancellation/section.ts`;
  - `renderManagementPage(ctx, { checkinResult? })` para as respostas das features.
- **F02.P3** — `GET /` (vitrine: um `<article data-event-id="...">` por evento publicado, com nome, início, local e preço, ligado a `/events/{id}`) e `GET /events/{eventId}` (só publicado; senão `404`).
- **F02.P4** — `src/services/events.ts` (`createEvent`, `updateEvent`, `publishEvent`), com a validação pura em `src/domain/events/validation.ts`, e as rotas:
  - `GET /organizer` (lista própria, links `/organizer/events/{id}`), `GET /organizer/events/new`;
  - `POST /organizer/events`: `303 /organizer/events/{id}`;
  - `POST /organizer/events/{eventId}` (editar) e `POST /organizer/events/{eventId}/publish`: `303` para a gestão.

Campos: `name`, `startsAt` (`AAAA-MM-DDTHH:MM`), `location`, `capacity`, `price` (reais, `100`, `100,00` ou `100.00`). Formulários da gestão: `data-testid="edit-form"` e `data-testid="publish-form"` (só em rascunho).

## 3. Interfaces consumidas

#### Dependência F01 → F02
- Como encontra: `request.user` e `requireRole('organizer')` (`src/web/guards.ts`), rota `GET /organizer`, seed (F01.P1, F01.P2, F01.P3, F01.P4).
- O que recebe: `id` do organizador (gravado em `events.owner_id`), nome, e-mail, papel e sessão.
- Como verifica: itens F02-V01 e F02-V08 do contrato (X01).

## 4. Persistência

`db/migrations/002_events.sql` cria `events` (esquema em F01, seção 9.6), com índice em `owner_id`.

## 5. Erros

| Caso | Resposta |
|---|---|
| campo vazio ou inválido, início não futuro | `422`, formulário com mensagem; nada muda |
| evento inexistente ou de outro organizador | `404`, sem dados do evento |
| publicar evento que não é rascunho | `409` |
| visitante / participante na área | `303 /login` / `403` |

## 6. Invariantes

- Evento nasce `draft`. `publishEvent`, em transação: `SELECT status FROM events WHERE id = $1 AND owner_id = $2 FOR UPDATE` (sem linha: `404`; diferente de `draft`: `409`) e então `UPDATE events SET status = 'published' WHERE id = $1 AND owner_id = $2 AND status = 'draft'`. Sucesso exige exatamente uma linha atualizada; zero linhas é rejeição com `ROLLBACK`, sem efeito.
- A edição grava com `UPDATE events SET ... WHERE id = $1 AND owner_id = $2`, também exigindo exatamente uma linha.
- Validação (criar e editar): nome e local não vazios após remover espaços das pontas; `capacity` casa `^[0-9]+$` e é um inteiro no mínimo 1; `price` casa `^[0-9]+([.,][0-9]{1,2})?$` (reais com até centavos) e é maior que zero; `startsAt` é data válida e, lida em `-03:00`, posterior ao instante atual.
- Limites apenas técnicos, da representação escolhida (`integer` do PostgreSQL): `capacity` até 2147483647 e preço até 2147483647 centavos (R$ 21.474.836,47). Valor acima disso é entrada inválida (`422`), nunca erro `500`. O produto não impõe outro máximo.
- `owner_id` nunca muda.
- `updateEvent` abre transação e lê o evento com `SELECT ... FOR UPDATE` antes de validar e gravar (ponto de extensão para F03 e F07).

## 7. Autorização

Toda leitura e escrita da área usa `id` e `owner_id` juntos, no servidor. Esconder botões não conta como proteção.

## 8. Decisões técnicas

- Preço convertido por manipulação de texto para centavos inteiros, sem ponto flutuante; o limite é conferido antes de gravar.
- Fuso único `-03:00`, permitido pelo enunciado; evita conversões.
- Seções de gestão e stubs criados aqui para que F05, F06 e F07 só editem as próprias pastas.
- `404` para evento alheio, para não revelar que existe (R13).
