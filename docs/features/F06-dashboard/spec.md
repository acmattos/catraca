# F06 — Painel integrado: spec

Fontes: `docs/PRD.md` (F06) e o enunciado. Convenções globais: `../F01-identity/spec.md`, seção 9.

## 1. Fronteiras

- Dentro: os seis indicadores na página de gestão, somando vitrine e API.
- Fora: atualização em tempo real, relatórios, exportação, cancelamento (F07).
- Arquivos próprios: `src/features/dashboard/` e testes. Sem migração.

## 2. Interfaces fornecidas

- **F06.P1** — `getDashboard(pool, eventId, ownerId)` em `src/features/dashboard/query.ts` e a seção `src/features/dashboard/section.ts`, exibida em `GET /organizer/events/{eventId}`. Cada valor em uma linha:

```html
<dl data-testid="dashboard">
<dt>Confirmados</dt><dd data-metric="confirmed">3</dd>
<dt>Pendentes</dt><dd data-metric="pending">0</dd>
<dt>Check-ins</dt><dd data-metric="checkins">0</dd>
<dt>Vagas disponíveis</dt><dd data-metric="available">0</dd>
<dt>Receita</dt><dd data-metric="revenue">R$ 350,00</dd>
<dt>Estornados</dt><dd data-metric="refunded">0</dd>
</dl>
```

## 3. Interfaces consumidas

#### Dependência F02 → F06
- Como encontra: stub `src/features/dashboard/section.ts`, `requireOwnedEvent`, evento (F02.P1, F02.P2).
- O que recebe: evento autorizado, lotação, estado e preço atual.
- Como verifica: item de X08.

#### Dependência F03 → F06
- Como encontra: tabela `tickets`, `availableSeats` (F03.P1, F03.P3).
- O que recebe: status e `price_cents` pago por ingresso.
- Como verifica: item de X09.

#### Dependência F04 → F06
- Como encontra: rotas `/api/partner/...` e linhas `channel='partner'` de `tickets` (F04.P1, F04.P2).
- O que recebe: vendas do canal de parceiros, na mesma tabela.
- Como verifica: itens de X10 e X17.

#### Dependência F05 → F06
- Como encontra: `POST /organizer/events/{id}/check-in` e `tickets.checked_in_at` (F05.P1, F05.P2).
- O que recebe: entradas registradas.
- Como verifica: itens de X11 e X17.

## 4. Persistência

Só leitura. Uma única instrução (`LEFT JOIN` de `events` e `tickets`, filtrada por `id` e `owner_id`, com agregações `FILTER`), o que dá um instantâneo consistente sem bloqueio.

| Indicador | Cálculo |
|---|---|
| Confirmados | `status='confirmed'` (inclui com check-in) |
| Pendentes | `status='pending'` |
| Check-ins | `status='confirmed'` e `checked_in_at` preenchido |
| Vagas disponíveis | `0` se `cancelled`; senão `lotação − (confirmados + pendentes)` |
| Receita | soma de `price_cents` dos `confirmed`, `0` se vazia |
| Estornados | `status='refunded'` |

## 5. Erros

Os da página de gestão (F02): `303`, `403`, `404`, sem nenhum indicador.

## 6. Invariantes

- Cada ingresso é contado uma vez, qualquer que seja o canal; o e-mail do comprador não influi.
- `recusado` e `cancelado` não entram em nenhum indicador.
- Receita usa o preço pago, nunca o preço atual.

## 7. Autorização

A consulta filtra por proprietário, além de `requireOwnedEvent`.

## 8. Decisões técnicas

- Calcular a cada carregamento, sem contadores armazenados: não há o que dessincronizar, e o volume é pequeno.
- Recarregar basta para ver valores novos (fora de escopo: tempo real).
- Valor monetário pelo formatador comum (F01, seção 9.5). A soma de `integer` no PostgreSQL é `bigint`, que o driver entrega como texto; a consulta a converte para número inteiro antes de formatar.

## 9. X17

No encerramento da W04 executa-se o trecho sem painel (compra pela API → confirmação → consulta `checkedIn=false` → check-in → consulta `checkedIn=true`), o que **não aprova** X17. O cenário completo, com o painel, é item do contrato desta feature.
