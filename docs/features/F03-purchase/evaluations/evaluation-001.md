# F03 — Avaliação independente 001

## Identificação

| Campo | Valor |
|---|---|
| Início da avaliação | 2026-12-23T15:01:41-03:00 |
| Execução dos itens | 2026-12-23T15:07:17-03:00 a 2026-12-23T15:11:19-03:00 |
| Relatório concluído | 2026-12-23T15:24:35-03:00 |
| SHA avaliado | `28bcfaffa01c6be0fa1607de2b4b41b98253d1e0` |
| Contrato | `docs/features/F03-purchase/contract.md`, na versão desse SHA |
| Ferramenta | Claude Code 2.1.357 (`claude --version`: `2.1.357 (Claude Code)`) |
| Modelo efetivo | Claude Opus 5.6, identificador `claude-opus-5-6`, conforme informado pelo ambiente da sessão |
| Itens executados | 16 de 16 |
| Veredito geral | **APROVADA** |

O avaliador não participou da implementação e não recebeu conclusões do implementador.

## Reprodução do ambiente

Antes de qualquer execução:

```text
$ git rev-parse HEAD
28bcfaffa01c6be0fa1607de2b4b41b98253d1e0
$ git status --porcelain
(saída vazia)
```

- **Host:** Linux 5.15.153.1 (WSL2, x86_64), bash 5.2.21, Node.js v26.14.0, Docker 29.5.3 e Docker Compose v5.1.4.
- **Variáveis:** `COMPOSE_PROJECT_NAME=catraca_eval_f03`, `APP_PORT=3103` e `BASE_URL=http://localhost:3103`. `NODE_ENV` e `GATEWAY_TEST_DELAY_SCALE` estavam ausentes do ambiente.
- **Banco:** não havia volume nem contêiner de `catraca_eval_f03` antes da subida, portanto o banco começou vazio. `down -v` não foi usado.
- **Execução:** a preparação e os dezesseis blocos foram extraídos literalmente do contrato para arquivos temporários fora do repositório. Um único processo bash os carregou com `source`, na ordem do contrato, com a saída gravada em um log por item.
- **Tempos do gateway:** nenhum atraso foi reduzido na aplicação avaliada.

Subida com `npm run up`, código `0`:

```text
GET http://127.0.0.1:3103/health -> 200 {"status":"ok"}
Catraca is ready at http://localhost:3103
```

Preparação dos dados: a verificação do relógio monotônico não imprimiu `FALHA`, e os dois logins responderam `303`. O sufixo da execução foi `RUN=1798049235-20080`.

```text
303
303
```

## Itens

Nos itens que publicam um evento, a primeira linha da saída (`303`) é a resposta da publicação. O contrato não a cita em todos os resultados esperados.

Nas saídas de V07, V10 e V11 foram retirados os códigos de cor, as linhas em branco, o progresso do build das imagens e as mensagens de contêiner do Compose. Os demais logs estão completos.

### F03-V01 — Só participante compra

- **Cobre:** F03-C01
- **Resultado esperado:** `303` com `location: /login`; `403`; `0` ingressos.
- **Resultado observado:** Publicação `303`; visitante recebeu `303` com `location: /login`; organizador recebeu `403`; `0` ingressos.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V01-$RUN" 3 10); publish "$E"
curl -s -o /dev/null -D - --data-urlencode "cardNumber=$(card 0001)" "$BASE_URL/events/$E/purchases" | grep -iE '^(HTTP|location)'
buy a "$E" 0001
count "$E"
```

Evidência:

```text
303
HTTP/1.1 303 See Other
location: /login
403
0
```

### F03-V02 — Cartão sem 16 dígitos não cria ingresso

- **Cobre:** F03-C02
- **Resultado esperado:** Cinco `422`; `0`; `200` e `0`.
- **Resultado observado:** Publicação `303`; cinco `422`; `0` ingressos; página `200` sem `Ingressos esgotados` (`0`), com lotação 1: nenhuma vaga foi ocupada.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V02-$RUN" 1 10); publish "$E"
for c in "" 123 400000000000001 40000000000000011 40000000000000a1; do web p "/events/$E/purchases" --data-urlencode "cardNumber=$c"; done
count "$E"; web p "/events/$E"; grep -c 'Ingressos esgotados' "$WORK/body.html"
```

Evidência:

```text
303
422
422
422
422
422
0
200
0
```

### F03-V03 — Resposta antes da conclusão do pagamento

- **Cobre:** F03-C03
- **Resultado esperado:** `303` em tempo muito menor que 30 s; ingresso `pending`; job sem processamento (`t`); `Ingressos esgotados` na página (contagem > 0).
- **Resultado observado:** Publicação `303`; compra `303` em 0,006924 s; ingresso `pending`; job não processado (`t`); página `200` com contagem `1`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V03-$RUN" 1 10); publish "$E"
curl -s -o /dev/null -w '%{http_code} %{time_total}\n' -b "$WORK/p.jar" --data-urlencode "cardNumber=$(card 0003)" "$BASE_URL/events/$E/purchases"
tickets "$E"; db "SELECT processed_at IS NULL FROM payment_jobs WHERE ticket_id='$(last "$E")'"; web p "/events/$E"; grep -c 'Ingressos esgotados' "$WORK/body.html"
```

Evidência:

```text
303
303 0.006924
pending|1000
t
200
1
```

### F03-V04 — Rascunho não aceita compra

- **Cobre:** F03-C04
- **Resultado esperado:** `404` e `0`.
- **Resultado observado:** `404` e `0`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V04-$RUN" 2 10); buy p "$E" 0001; count "$E"
```

Evidência:

```text
404
0
```

### F03-V05 — Aprovação nos prazos padrão mantém a vaga

- **Cobre:** F03-C05, F03-C13
- **Resultado esperado:** Rápido `confirmed` com 2000 ≤ ms ≤ 5000 enquanto o lento, comprado antes, está `pending`; lento `confirmed` com 30000 ≤ ms ≤ 40000; vaga ainda ocupada (contagem > 0).
- **Resultado observado:** Final `0001`: `confirmed` em 3208,689 ms, com o lento ainda `pending`. Final `0003`: `confirmed` em 34342,234 ms. Página `200` com contagem `1`: com lotação 2 e os dois confirmados, as vagas seguem ocupadas. Sem `TIMEOUT`, `FALHA` ou `FORA DO PRAZO`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V05-$RUN" 2 10); publish "$E"
buy p "$E" 0003; SLOW=$(last "$E")
buy p "$E" 0001; FAST=$(last "$E")
settle "$FAST" 8 2000 5000
db "SELECT status FROM tickets WHERE id='$SLOW'"
settle "$SLOW" 45 30000 40000
web p "/events/$E"; grep -c 'Ingressos esgotados' "$WORK/body.html"
```

Evidência:

```text
303
303
303
confirmed|3208.689
pending
confirmed|34342.234
200
1
```

### F03-V06 — Recusa nos prazos padrão libera a vaga

- **Cobre:** F03-C06
- **Resultado esperado:** Três `declined`; `0002` e `0005` entre 2000 e 5000 ms; `0004` entre 30000 e 40000 ms; compra seguinte `303`.
- **Resultado observado:** `0002`: `declined` em 2802,725 ms. `0005`: `declined` em 4028,762 ms. `0004`: `declined` em 31363,546 ms. Nos três eventos, de lotação 1, a compra seguinte foi aceita (`303`).
- **Veredito:** **aprovado**

Comandos executados:

```bash
for c in "0002 2000 5000" "0005 2000 5000" "0004 30000 40000"; do
  set -- $c; f=$1; lo=$2; hi=$3
  E=$(new_event a "V06-$f-$RUN" 1 10); publish "$E"; buy p "$E" $f; T=$(last "$E")
  settle "$T" 45 $lo $hi
  buy p "$E" 0001
done
```

Evidência:

Em cada grupo de quatro linhas: publicação, compra, `settle`, nova compra (ordem `0002`, `0005`, `0004`).

```text
303
303
declined|2802.725
303
303
303
declined|4028.762
303
303
303
declined|31363.546
303
```

### F03-V07 — Intervalos, agendamento, atraso só em teste e sem chave real

- **Cobre:** F03-C07
- **Resultado esperado:** `confirmed` entre 2000 e 5000 ms (`0001`) e entre 30000 e 40000 ms (`0003`); teste e gates com `0`; variável ausente (código `1`) e `NODE_ENV` `production`; nenhuma variável de chave de pagamento; leitura do teste confirma intervalos, agendamento e recusa da variável fora de `test`.
- **Resultado observado:** `0001`: 3791,767 ms. `0003`: 35559,100 ms. `gateway.test.ts`: 10 testes aprovados, código `0`. Em `app` e `worker`, `GATEWAY_TEST_DELAY_SCALE` ausente (código `1`) e `NODE_ENV=production`. Nenhuma variável de chave de pagamento no `worker`. Gates: 215 testes Vitest e 7 Playwright aprovados, código `0`. A leitura do teste confirmou as três afirmações exigidas.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V07-$RUN" 2 10); publish "$E"
buy p "$E" 0001; settle "$(last "$E")" 8 2000 5000
buy p "$E" 0003; settle "$(last "$E")" 45 30000 40000
npm run test:file -- tests/unit/gateway.test.ts; echo $?
for s in app worker; do limit 30 docker compose exec -T $s printenv GATEWAY_TEST_DELAY_SCALE; echo "$s $?"; limit 30 docker compose exec -T $s printenv NODE_ENV; done
limit 30 docker compose exec -T worker sh -c 'env | cut -d= -f1 | sort'
npm run gates; echo $?
```

Evidência:

Prazos persistidos, teste do gateway e variáveis de ambiente:

```text
303
303
confirmed|3791.767
303
confirmed|35559.100
> catraca@0.1.0 test:file
> node scripts/test-file.mjs tests/unit/gateway.test.ts
==> build test image
==> start database
==> recreate test database
test database recreated: catraca_test
==> tests/unit/gateway.test.ts
> catraca@0.1.0 test
> vitest run --reporter=verbose tests/unit/gateway.test.ts
 RUN  v5.1.2 /app
 Vitest  fsModuleCache is enabled, but its directory "/app/node_modules/.vitest-cache" could not be created (EACCES: permission denied, mkdir '/app/node_modules/.vitest-cache'). Continuing without caching modules on disk. Set `fsModuleCache: false` to disable the cache and this warning.
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 the promised intervals are 2 to 5 s and 30 to 40 s 4ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0001 is approved, due within 2000 to 5000 ms, at any draw 1ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0002 is declined, due within 2000 to 5000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0003 is approved, due within 30000 to 40000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0004 is declined, due within 30000 to 40000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0005 is declined, due within 2000 to 5000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0000 is declined, due within 2000 to 5000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 9999 is declined, due within 2000 to 5000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 the answer is scheduled for the drawn delay, scaled only by the factor 1ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 the reduced delay is refused outside NODE_ENV=test and absent by default 1ms
 Test Files  1 passed (1)
      Tests  10 passed (10)
   Start at  18:09:18
   Duration  266ms (transform 57%, import 21%, tests 14%, worker 8%)
==> remove test containers
No stopped containers
0
app 1
production
worker 1
production
DATABASE_URL
HOME
HOSTNAME
NODE_ENV
NODE_VERSION
NPM_CONFIG_AUDIT
NPM_CONFIG_FUND
NPM_CONFIG_UPDATE_NOTIFIER
PATH
PWD
SHLVL
```

Gates (trecho: etapas, testes da F03, X02/X03, totais e código final):

```text
> catraca@0.1.0 gates
> node scripts/gates.mjs
==> build images
==> start database
==> recreate test databases
test database recreated: catraca_test
test database recreated: catraca_e2e
==> type check
> catraca@0.1.0 typecheck
> tsc -p tsconfig.json --noEmit
==> build
> catraca@0.1.0 build
> tsc -p tsconfig.build.json
==> unit and integration tests (Vitest)
> catraca@0.1.0 test
> vitest run --reporter=verbose
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C01 a visitor is sent to log in and an organizer is refused 38ms
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C02 a card without 16 digits is rejected before anything is persisted 29ms
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C03 the purchase answers at once with a pending ticket that holds the seat 22ms
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C04 a draft or unknown event cannot be bought 36ms
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C09 without seats the storefront says so, instead of the purchase or in answer 25ms
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C12 a new price only applies to later purchases 33ms
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C08 my tickets lists event, label and code, newest first 39ms
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C08 a code collision draws another code 23ms
 ✓ tests/integration/purchase.test.ts > web purchase > X02 F03-C08 a new account sees its own ticket and nobody else does 209ms
 ✓ tests/integration/purchase.test.ts > web purchase > F03-C02 F03-C03 no card number reaches the database or the log 17ms
 ✓ tests/integration/payments.test.ts > asynchronous payments > F03-C07 the job is scheduled within the interval of the card, after the purchase 27ms
 ✓ tests/integration/payments.test.ts > asynchronous payments > F03-C05 approvals confirm and keep the seat 713ms
 ✓ tests/integration/payments.test.ts > asynchronous payments > F03-C06 refusals decline and free the seat 710ms
 ✓ tests/integration/payments.test.ts > asynchronous payments > F03-C13 a fast payment started after a slow one finishes first 716ms
 ✓ tests/integration/payments.test.ts > asynchronous payments > F03-C14 a repeated or reprocessed answer changes nothing 102ms
 ✓ tests/integration/payments.test.ts > asynchronous payments > F03-C14 two workers on the same job apply it exactly once 39ms
 ✓ tests/integration/payments.test.ts > asynchronous payments > F03-C14 an answer for an event that is no longer published changes no ticket 33ms
 ✓ tests/integration/payments.test.ts > asynchronous payments > F03-C15 a job that fell due while nothing was running is resolved afterwards 197ms
 ✓ tests/integration/capacity.test.ts > capacity against occupied seats > F03-C11 pending and confirmed seats limit the capacity; declined do not 50ms
 ✓ tests/integration/capacity.test.ts > capacity against occupied seats > F03-C11 the edit counts the seats after the event lock 32ms
outcomes of the racing reduction: below_occupied, updated
 ✓ tests/integration/capacity.test.ts > capacity against occupied seats > F03-C11 purchases racing a reduction never leave more seats than the capacity 445ms
 ✓ tests/integration/capacity.test.ts > capacity against occupied seats > X03 publication opens the sale, seats limit the edit and price changes look forward 60ms
round 1: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 2: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 3: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 4: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 5: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 6: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 7: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 8: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 9: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 10: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
 ✓ tests/integration/purchase-concurrency.test.ts > concurrent purchases > F03-C10 30 simultaneous purchases of 5 seats, 10 rounds 982ms
 ✓ tests/integration/purchase-concurrency.test.ts > concurrent purchases > F03-C10 the seats are counted after the event lock, not before waiting 14ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 the promised intervals are 2 to 5 s and 30 to 40 s 3ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0001 is approved, due within 2000 to 5000 ms, at any draw 1ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0002 is declined, due within 2000 to 5000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0003 is approved, due within 30000 to 40000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0004 is declined, due within 30000 to 40000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0005 is declined, due within 2000 to 5000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 0000 is declined, due within 2000 to 5000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 final 9999 is declined, due within 2000 to 5000 ms, at any draw 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 the answer is scheduled for the drawn delay, scaled only by the factor 0ms
 ✓ tests/unit/gateway.test.ts > simulated gateway > F03-C07 the reduced delay is refused outside NODE_ENV=test and absent by default 1ms
 ✓ tests/unit/ticket-rules.test.ts > ticket rules > F03-C02 a card number is exactly 16 digits 6ms
 ✓ tests/unit/ticket-rules.test.ts > ticket rules > F03-C08 codes have 8 unambiguous characters 23ms
 ✓ tests/unit/ticket-rules.test.ts > ticket rules > F03-C09 available seats never go below zero and are zero when cancelled 1ms
 ✓ tests/unit/test-databases.test.ts > only test databases can be recreated 4ms
 Test Files  20 passed (20)
      Tests  215 passed (215)
   Duration  13.41s (tests 79%, import 16%, transform 4%, worker 1%)
==> start test application and worker
==> browser tests (Playwright)
Running 7 tests using 1 worker
  ✓  1 [chromium] › tests/e2e/events.spec.ts:10:1 › X01 F02-C01 F02-C04 F02-C05 an organizer creates, edits and publishes (1.3s)
  ✓  2 [chromium] › tests/e2e/health.spec.ts:3:1 › the running application answers /health in a real browser (64ms)
  ✓  3 [chromium] › tests/e2e/identity.spec.ts:11:1 › F01-C01 F01-C04 a visitor signs up, logs in and logs out (468ms)
  ✓  4 [chromium] › tests/e2e/identity.spec.ts:30:1 › F01-C03 wrong credentials show the message and open no session (170ms)
  ✓  5 [chromium] › tests/e2e/identity.spec.ts:36:1 › F01-C06 F01-C07 an organizer reaches the organizer area (389ms)
  ✓  6 [chromium] › tests/e2e/identity.spec.ts:44:1 › F01-C07 participant and visitor are kept out, even by direct URL (264ms)
  ✓  7 [chromium] › tests/e2e/purchase.spec.ts:52:1 › X02 X03 F03-C03 F03-C05 F03-C06 F03-C09 a new account buys and follows its ticket (2.6s)
  7 passed (6.1s)
==> remove test containers
gates: OK
0
```

Trecho lido de `tests/unit/gateway.test.ts` (linhas 14 a 67):

```ts
const TABLE = [
  ['0001', 'approved', 2_000, 5_000],
  ['0002', 'declined', 2_000, 5_000],
  ['0003', 'approved', 30_000, 40_000],
  ['0004', 'declined', 30_000, 40_000],
  ['0005', 'declined', 2_000, 5_000],
  ['0000', 'declined', 2_000, 5_000],
  ['9999', 'declined', 2_000, 5_000],
] as const;

describe('simulated gateway', () => {
  test('F03-C07 the promised intervals are 2 to 5 s and 30 to 40 s', () => {
    expect(FAST_DELAY).toEqual({ promised: [2_000, 5_000], drawn: [2_500, 4_000] });
    expect(SLOW_DELAY).toEqual({ promised: [30_000, 40_000], drawn: [30_500, 39_000] });
  });

  test.each(TABLE)(
    'F03-C07 final %s is %s, due within %i to %i ms, at any draw',
    (ending, outcome, min, max) => {
      for (const random of [lowest, () => 0.5, highest]) {
        const answer = simulate(card(ending), random);
        expect(answer.outcome).toBe(outcome);
        const due = scheduledDelayMs(answer.delayMs, 1);
        expect(due).toBeGreaterThanOrEqual(min);
        expect(due).toBeLessThanOrEqual(max);
      }
    },
  );

  test('F03-C07 the answer is scheduled for the drawn delay, scaled only by the factor', () => {
    expect(simulate(card('0001'), lowest).delayMs).toBe(2_500);
    expect(simulate(card('0001'), highest).delayMs).toBe(4_000);
    expect(simulate(card('0003'), lowest).delayMs).toBe(30_500);
    expect(simulate(card('0003'), highest).delayMs).toBe(39_000);
    expect(scheduledDelayMs(30_500, 1)).toBe(30_500);
    expect(scheduledDelayMs(30_500, 0.1)).toBe(3_050);
  });

  test('F03-C07 the reduced delay is refused outside NODE_ENV=test and absent by default', () => {
    const base = { DATABASE_URL: 'postgres://db/catraca' };
    expect(loadConfig(base).gatewayDelayScale).toBe(1);
    for (const NODE_ENV of [undefined, 'production', 'development']) {
      expect(() => loadConfig({ ...base, NODE_ENV, GATEWAY_TEST_DELAY_SCALE: '0.1' })).toThrow(
        ConfigError,
      );
    }
  });
});

```

### F03-V08 — Meus ingressos e códigos únicos

- **Cobre:** F03-C08
- **Resultado esperado:** Duas linhas com códigos distintos de 8 caracteres e status `confirmed` e `declined`; nome do evento e rótulos `confirmado` e `recusado` visíveis; `0` códigos repetidos.
- **Resultado observado:** Duas linhas, com os códigos distintos `L2BC7NPV` (`declined`) e `8QFAUW59` (`confirmed`), ambos de 8 caracteres; nome do evento em 2 linhas; rótulos visíveis; `0` códigos repetidos em toda a tabela.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V08-$RUN" 2 10); publish "$E"; buy p "$E" 0001; T1=$(last "$E"); buy p "$E" 0002; T2=$(last "$E"); settle "$T1" 10; settle "$T2" 10
web p /my-tickets; grep -o "<tr data-testid=\"ticket\" data-event-id=\"$E\"[^>]*>" "$WORK/body.html"
grep -c -e "V08-$RUN" "$WORK/body.html"; grep -o -e confirmado -e recusado "$WORK/body.html" | sort | uniq -c
db "SELECT count(*) - count(DISTINCT code) FROM tickets"
```

Evidência:

Saída do procedimento:

```text
303
303
303
confirmed|3373.130
declined|3008.272
200
<tr data-testid="ticket" data-event-id="evt_rf0hfx15g7rp" data-code="L2BC7NPV" data-status="declined">
<tr data-testid="ticket" data-event-id="evt_rf0hfx15g7rp" data-code="8QFAUW59" data-status="confirmed">
2
      9 confirmado
      4 recusado
0
```

As contagens 9 e 4 dos rótulos abrangem a página inteira, com ingressos de itens anteriores do mesmo participante.

**Evidência complementar:** as duas linhas `<tr>` completas do evento criado neste item, extraídas do mesmo `body.html`, seguidas da consulta ao banco. O evento, o rótulo e o código aparecem associados na mesma linha, e o par código/status coincide com o banco (`T1` = final `0001`, `T2` = final `0002`).

```html
--- complementar V08: linhas <tr> completas do evento
<tr data-testid="ticket" data-event-id="evt_rf0hfx15g7rp" data-code="L2BC7NPV" data-status="declined">
<td>V08-1798049235-20080</td>
<td>recusado</td>
<td>L2BC7NPV</td>
</tr>
<tr data-testid="ticket" data-event-id="evt_rf0hfx15g7rp" data-code="8QFAUW59" data-status="confirmed">
<td>V08-1798049235-20080</td>
<td>confirmado</td>
<td>8QFAUW59</td>
</tr>
T1=tkt_nzibptm8upsz T2=tkt_vevnlafb5ne5 E=evt_rf0hfx15g7rp
tkt_nzibptm8upsz|8QFAUW59|confirmed
tkt_vevnlafb5ne5|L2BC7NPV|declined
```

### F03-V09 — Esgotado na vitrine

- **Cobre:** F03-C09
- **Resultado esperado:** `200` e contagens > 0; `409` com a mensagem; `1` ingresso.
- **Resultado observado:** Publicação e compra `303`; página do evento `200` com `1` ocorrência; vitrine `200` com `7`; nova compra `409` com `1` ocorrência da mensagem; `1` ingresso.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V09-$RUN" 1 10); publish "$E"; buy p "$E" 0001
web anon "/events/$E"; grep -c 'Ingressos esgotados' "$WORK/body.html"
web anon /; grep -c 'Ingressos esgotados' "$WORK/body.html"
buy p "$E" 0001; grep -c 'Ingressos esgotados' "$WORK/body.html"; count "$E"
```

Evidência:

```text
303
303
200
1
200
7
409
1
1
```

### F03-V10 — Concorrência com conexões independentes

- **Cobre:** F03-C10
- **Resultado esperado:** Três códigos `0`; cada rodada com 5 sucessos, 25 `sold_out` e 5 vagas ocupadas.
- **Resultado observado:** Três execuções com código `0`. Nas 30 rodadas (3 × 10): 5 vendas, 25 `sold_out`, 5 vagas ocupadas e 30 conexões.
- **Veredito:** **aprovado**

Comandos executados:

```bash
for i in 1 2 3; do npm run test:file -- tests/integration/purchase-concurrency.test.ts; echo $?; done
```

Evidência:

Saída completa de cada rodada (omitidos só o build das imagens, as mensagens de contêiner e os cabeçalhos `stdout |` do Vitest):

```text
--- execução 1
> vitest run --reporter=verbose tests/integration/purchase-concurrency.test.ts
round 1: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 2: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 3: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 4: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 5: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 6: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 7: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 8: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 9: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 10: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
 ✓ tests/integration/purchase-concurrency.test.ts > concurrent purchases > F03-C10 30 simultaneous purchases of 5 seats, 10 rounds 772ms
 ✓ tests/integration/purchase-concurrency.test.ts > concurrent purchases > F03-C10 the seats are counted after the event lock, not before waiting 13ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  1.22s (tests 85%, transform 11%, import 4%)
0
--- execução 2
> vitest run --reporter=verbose tests/integration/purchase-concurrency.test.ts
round 1: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 2: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 3: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 4: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 5: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 6: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 7: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 8: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 9: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 10: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
 ✓ tests/integration/purchase-concurrency.test.ts > concurrent purchases > F03-C10 30 simultaneous purchases of 5 seats, 10 rounds 784ms
 ✓ tests/integration/purchase-concurrency.test.ts > concurrent purchases > F03-C10 the seats are counted after the event lock, not before waiting 14ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  1.29s (tests 83%, transform 11%, import 5%)
0
--- execução 3
> vitest run --reporter=verbose tests/integration/purchase-concurrency.test.ts
round 1: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 2: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 3: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 4: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 5: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 6: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 7: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 8: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 9: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
round 10: {"sold":5,"soldOut":25,"occupied":5,"connections":30}
 ✓ tests/integration/purchase-concurrency.test.ts > concurrent purchases > F03-C10 30 simultaneous purchases of 5 seats, 10 rounds 857ms
 ✓ tests/integration/purchase-concurrency.test.ts > concurrent purchases > F03-C10 the seats are counted after the event lock, not before waiting 12ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  1.41s (tests 84%, transform 12%, import 4%)
0
```

Leitura do teste:

- **Banco real:** usa `pg.Pool` com `testDatabaseUrl()`, o PostgreSQL do Compose (`catraca_test`), sem mock.
- **Conexões:** o pool tem `max: 30`, e o teste exige ao menos 20 `pg_backend_pid()` distintos.
- **Simultaneidade:** 30 chamadas de `purchaseTicket` disparadas em um único `Promise.all`, sem fila ou bloqueio no teste.
- **Dimensão:** lotação 5 e 10 rodadas, cada uma com evento novo.

```ts
const CONNECTIONS = 30;
const PURCHASES = 30;
const CAPACITY = 5;
const ROUNDS = 10;
// ...
  test(`F03-C10 ${PURCHASES} simultaneous purchases of ${CAPACITY} seats, ${ROUNDS} rounds`, async () => {
    const clients = await Promise.all(Array.from({ length: CONNECTIONS }, () => pool.connect()));
    const backends = await Promise.all(
      clients.map(async (client) => (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid),
    );
    clients.forEach((client) => client.release());
    expect(new Set(backends).size).toBeGreaterThanOrEqual(20);

    for (let round = 1; round <= ROUNDS; round += 1) {
      const eventId = await publishedEventOf(pool, organizer, { capacity: String(CAPACITY) });
      // All started in the same tick: nothing serializes them but the database.
      const results = await Promise.all(Array.from({ length: PURCHASES }, () => purchase(eventId)));
      const seats = await occupied(pool, eventId);
      console.log(
        `round ${round}: ${JSON.stringify({ ...tally(results), occupied: seats, connections: pool.totalCount })}`,
      );
      expect(tally(results)).toEqual({ sold: CAPACITY, soldOut: PURCHASES - CAPACITY });
      expect(seats).toBe(CAPACITY);
    }
    expect(pool.totalCount).toBeGreaterThanOrEqual(20);
  });
```

### F03-V11 — Lotação não fica abaixo das ocupadas

- **Cobre:** F03-C11
- **Resultado esperado:** `409`, lotação `3`; `303` (igualar às ocupadas); `303`; teste de concorrência com `0`.
- **Resultado observado:** Publicação e duas compras `303`; redução para 1: `409`, com a lotação mantida em `3`; igualar a 2: `303`; aumentar para 4: `303`; `capacity.test.ts` com 4 testes aprovados, código `0`. Na corrida entre compra e redução ocorreram os dois desfechos (`below_occupied` e `updated`).
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V11-$RUN" 3 10); publish "$E"; buy p "$E" 0001; buy p "$E" 0003
edit "$E" "V11-$RUN" 1 10
db "SELECT capacity FROM events WHERE id='$E'"
edit "$E" "V11-$RUN" 2 10
edit "$E" "V11-$RUN" 4 10
npm run test:file -- tests/integration/capacity.test.ts; echo $?
```

Evidência:

```text
303
303
303
409
3
303
303
> catraca@0.1.0 test:file
> node scripts/test-file.mjs tests/integration/capacity.test.ts
==> build test image
==> start database
==> recreate test database
test database recreated: catraca_test
==> tests/integration/capacity.test.ts
> catraca@0.1.0 test
> vitest run --reporter=verbose tests/integration/capacity.test.ts
 RUN  v5.1.2 /app
 Vitest  fsModuleCache is enabled, but its directory "/app/node_modules/.vitest-cache" could not be created (EACCES: permission denied, mkdir '/app/node_modules/.vitest-cache'). Continuing without caching modules on disk. Set `fsModuleCache: false` to disable the cache and this warning.
 ✓ tests/integration/capacity.test.ts > capacity against occupied seats > F03-C11 pending and confirmed seats limit the capacity; declined do not 71ms
 ✓ tests/integration/capacity.test.ts > capacity against occupied seats > F03-C11 the edit counts the seats after the event lock 25ms
stdout | tests/integration/capacity.test.ts > capacity against occupied seats > F03-C11 purchases racing a reduction never leave more seats than the capacity
outcomes of the racing reduction: below_occupied, updated
 ✓ tests/integration/capacity.test.ts > capacity against occupied seats > F03-C11 purchases racing a reduction never leave more seats than the capacity 461ms
 ✓ tests/integration/capacity.test.ts > capacity against occupied seats > X03 publication opens the sale, seats limit the edit and price changes look forward 39ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  18:10:32
   Duration  1.57s (tests 63%, transform 21%, import 16%)
==> remove test containers
No stopped containers
0
```

### F03-V12 — Preço histórico

- **Cobre:** F03-C12
- **Resultado esperado:** Primeiro ingresso `10000`, segundo `15000`.
- **Resultado observado:** Primeiro ingresso `10000`; após a edição para 150,00, o segundo ficou com `15000` e o primeiro não mudou.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V12-$RUN" 3 "100,00"); publish "$E"; buy p "$E" 0001
edit "$E" "V12-$RUN" 3 "150,00"; buy p "$E" 0001; tickets "$E"
```

Evidência:

Ordem: publicação, compra, edição do preço, compra, consulta.

```text
303
303
303
303
pending|10000
pending|15000
```

### F03-V13 — Resposta repetida não altera

- **Cobre:** F03-C14
- **Resultado esperado:** `confirmed` antes; `ok` no reprocessamento; status continua `confirmed`.
- **Resultado observado:** `confirmed` em 3094,530 ms; o job foi reaberto com resultado `declined` e reprocessado (`ok` em 206 ms, limite de 5000 ms); o status continuou `confirmed`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V13-$RUN" 1 10); publish "$E"; buy p "$E" 0001; T=$(last "$E"); settle "$T" 10
db "UPDATE payment_jobs SET outcome='declined', processed_at=NULL WHERE ticket_id='$T'"
poll "SELECT count(*) FROM payment_jobs WHERE ticket_id='$T' AND processed_at IS NOT NULL" 1 5
db "SELECT status FROM tickets WHERE id='$T'"
```

Evidência:

```text
303
303
confirmed|3094.530
UPDATE 1
ok: 1 em 206ms (limite 5000ms)
confirmed
```

O log do `worker` confirma que o mesmo job foi aplicado uma vez e ignorado na segunda:

```text
worker-1  | payment job tkt_kfdnzjcjxua9: applied
worker-1  | payment job tkt_kfdnzjcjxua9: ignored
```

### F03-V14 — Pendente sobrevive ao reinício

- **Cobre:** F03-C15
- **Resultado esperado:** `pending` logo após o reinício; depois `confirmed`.
- **Resultado observado:** `app` e `worker` reiniciados; ingresso `pending` logo depois; `confirmed` em 38621,820 ms, dentro do limite de espera de 60 s.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V14-$RUN" 1 10); publish "$E"; buy p "$E" 0003; T=$(last "$E")
docker compose restart app worker; tickets "$E"; settle "$T" 60
```

Evidência:

```text
303
303
 Container catraca_eval_f03-worker-1 Restarting 
 Container catraca_eval_f03-app-1 Restarting 
 Container catraca_eval_f03-worker-1 Started 
 Container catraca_eval_f03-app-1 Started 
pending|1000
confirmed|38621.820
```

Log do `worker` em torno do reinício (as duas últimas linhas incluem o ingresso final `0003` do V11, também pendente naquele momento):

```text
worker-1  | payment worker stopped
worker-1  | payment worker started
worker-1  | payment job tkt_389k7w2v527m: applied
worker-1  | payment job tkt_lm0nd4sd4rfg: applied
```

### F03-V15 — Conta nova compra e só ela vê o código

- **Cobre:** X02
- **Resultado esperado:** Cadastros e logins `303`; compra `303`; n1 vê o código (contagem > 0); n2 recebe `200` com `0`.
- **Resultado observado:** Publicação, dois cadastros, dois logins e compra: seis `303`. n1: `200` com `2` linhas que contêm o código. n2: `200` com `0` ocorrências do código e do nome do evento.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "X02-$RUN" 2 10); publish "$E"
for u in n1 n2; do curl -s -o /dev/null -w '%{http_code}\n' --data-urlencode "name=$u" --data-urlencode "email=$u-$RUN@example.com" --data-urlencode "password=pw-$RUN" "$BASE_URL/signup"; login $u "$u-$RUN@example.com" "pw-$RUN"; done
buy n1 "$E" 0001
CODE=$(db "SELECT code FROM tickets WHERE event_id='$E'")
web n1 /my-tickets; grep -c "$CODE" "$WORK/body.html"
web n2 /my-tickets; grep -c -e "$CODE" -e "X02-$RUN" "$WORK/body.html"
```

Evidência:

```text
303
303
303
303
303
303
200
2
200
0
```

### F03-V16 — Publicação, ocupação e preço atravessam de F02

- **Cobre:** X03
- **Resultado esperado:** `404` antes de publicar; `303`, `303`, `303`; redução `409`; `303`, `303`; preços `10000`, `10000`, `15000`.
- **Resultado observado:** `404`; publicação e duas compras `303`; redução para 1: `409`; edição para lotação 3 e preço 150,00: `303`; compra `303`; preços `10000`, `10000`, `15000`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "X03-$RUN" 2 "100,00"); buy p "$E" 0001
publish "$E"; buy p "$E" 0001; buy p "$E" 0001
edit "$E" "X03-$RUN" 1 "100,00"
edit "$E" "X03-$RUN" 3 "150,00"; buy p "$E" 0001; tickets "$E"
```

Evidência:

```text
404
303
303
303
409
303
303
pending|10000
pending|10000
pending|15000
```

## Quadros de evidência

### Tempos de pagamento persistidos

Valores `processed_at - created_at` impressos por `settle`.

| Item | Final | Status | ms | Faixa exigida pelo item |
|---|---|---|---|---|
| V05 | `0001` | `confirmed` | 3208,689 | 2000 a 5000 |
| V05 | `0003` | `confirmed` | 34342,234 | 30000 a 40000 |
| V06 | `0002` | `declined` | 2802,725 | 2000 a 5000 |
| V06 | `0005` | `declined` | 4028,762 | 2000 a 5000 |
| V06 | `0004` | `declined` | 31363,546 | 30000 a 40000 |
| V07 | `0001` | `confirmed` | 3791,767 | 2000 a 5000 |
| V07 | `0003` | `confirmed` | 35559,100 | 30000 a 40000 |
| V08 | `0001` | `confirmed` | 3373,130 | só espera |
| V08 | `0002` | `declined` | 3008,272 | só espera |
| V13 | `0001` | `confirmed` | 3094,530 | só espera |
| V14 | `0003` | `confirmed` | 38621,820 | só espera |

### Demais evidências pedidas

| Tema | Itens | Resultado |
|---|---|---|
| Concorrência | V10, V11 | 30 rodadas com 5 vendas e 25 recusas; corrida com redução de lotação sem excesso |
| Ocupação | V03, V05, V06, V09, V11, V16 | pendente e confirmado ocupam; recusado libera; redução abaixo das ocupadas recusada |
| Preço histórico | V12, V16 | `10000` e `15000`; `10000`, `10000` e `15000` |
| Idempotência | V13 | job reprocessado como `ignored`; status inalterado |
| Recuperação após reinício | V14 | `pending` depois do reinício e `confirmed` em seguida |

## Limitações e observações

Nenhuma delas alterou o veredito de um item.

**Sobre o contrato e a cobertura**

1. **V14 não exercita um vencimento durante a parada.** O reinício durou poucos segundos, e o pagamento venceu depois da volta do `worker`. O caso de job vencido com tudo parado só é coberto pelo teste de integração `F03-C15`, aprovado nos gates.
2. **V14 reinicia `app` e `worker`, não o banco.** Isso corresponde ao texto do critério.
3. **V10 mede a operação de compra, não a rota HTTP.** A spec (seção 8.3) atribui a rajada HTTP à F04.
4. **V08 conta rótulos na página inteira.** Isoladas, as contagens não ligam evento, rótulo e código; as linhas completas da evidência complementar suprem isso.
5. **V07 lista as variáveis só do `worker`.** A verificação de chave de pagamento não abrange o `app`; no `docker-compose.yml`, ele recebe apenas `DATABASE_URL`, `PARTNER_API_KEY` (chave de parceiro) e `NODE_ENV`.
6. **V13 altera o banco diretamente.** O `UPDATE` é o procedimento do contrato para simular a repetição. Por isso o job desse ingresso termina com `outcome=declined` e o ingresso com `confirmed`.

**Sobre o ambiente**

7. **Aviso do Vitest.** O cache `fsModuleCache` não pôde ser criado em `/app/node_modules/.vitest-cache` (`EACCES`). O Vitest seguiu sem cache e os testes passaram.
8. **Plataforma única.** A avaliação ocorreu só em Linux (WSL2); o macOS não foi testado.
9. **Atraso reduzido nos testes de navegador.** Os serviços `app-test` e `worker-test` usam `GATEWAY_TEST_DELAY_SCALE=0.1` com `NODE_ENV=test`, por configuração do projeto. Os prazos deste relatório vêm só da subida padrão.

**Verificação adicional**

10. **Cartão nos logs.** Uma busca pelo prefixo de cartão de teste seguido de quatro dígitos nos logs de `db`, `app` e `worker`, ao fim dos itens, encontrou `0` linhas.

## Encerramento do ambiente

`docker compose down` no projeto `catraca_eval_f03`, sem `-v`, código `0`. O volume `catraca_eval_f03_dbdata` foi preservado, e nenhum recurso de outro projeto foi removido.

```text
 Container catraca_eval_f03-worker-1 Stopping 
 Container catraca_eval_f03-worker-1 Stopped 
 Container catraca_eval_f03-worker-1 Removing 
 Container catraca_eval_f03-worker-1 Removed 
 Container catraca_eval_f03-app-1 Stopping 
 Container catraca_eval_f03-app-1 Stopped 
 Container catraca_eval_f03-app-1 Removing 
 Container catraca_eval_f03-app-1 Removed 
 Container catraca_eval_f03-db-1 Stopping 
 Container catraca_eval_f03-db-1 Stopped 
 Container catraca_eval_f03-db-1 Removing 
 Container catraca_eval_f03-db-1 Removed 
 Network catraca_eval_f03_default Removing 
 Network catraca_eval_f03_default Removed
```

## Resumo

- **Aprovados (16):** F03-V01, F03-V02, F03-V03, F03-V04, F03-V05, F03-V06, F03-V07, F03-V08, F03-V09, F03-V10, F03-V11, F03-V12, F03-V13, F03-V14, F03-V15 (X02) e F03-V16 (X03).
- **Reprovados (0):** nenhum.
- **Não executados (0):** nenhum.

**Veredito geral da F03: APROVADA**, no SHA `28bcfaffa01c6be0fa1607de2b4b41b98253d1e0`.
