# F07 — Avaliação independente 001

## Identificação

| Campo | Valor |
|---|---|
| Início da avaliação | 2026-12-24 13:32:15 -0300 |
| Execução dos itens | 2026-12-24 13:50:24 a 13:56:03 -0300 (V01 a V17); sondagem complementar de 14:04:37 a 14:04:49 -0300 |
| Conclusão (relatório gerado) | 2026-12-24 14:06:04 -0300 |
| SHA avaliado (`git rev-parse HEAD`) | `ed6643fbe56cd11a11616e258234586a306c56b8` (HEAD destacado) |
| `git status --porcelain` | vazio no início e depois da execução dos itens |
| Ferramenta | Claude Code 2.1.358 (`claude --version`) |
| Modelo efetivo | Opus 5.6, ID `claude-opus-5-6` (conforme informado pelo ambiente da sessão) |
| Contrato | `docs/features/F07-cancellation/contract.md` |
| `RUN` | `1798131022-71407` |

O avaliador não implementou nada e não recebeu conclusões do implementador. Antes de executar os itens, leu `AGENTS.md`, o contrato, a spec e o plano da F07, o diff da feature e o teste citado no V17. Os vereditos se baseiam no comportamento observado.

## Reprodução do ambiente

- Linux (WSL2), bash 5.2.21, Node.js v26.14.0, Docker 29.5.3, Docker Compose v5.1.4.
- `export COMPOSE_PROJECT_NAME=catraca_eval_f07 APP_PORT=3107 BASE_URL=http://localhost:3107`, com `GATEWAY_TEST_DELAY_SCALE` e `NODE_ENV` removidas do ambiente.
- Porta 3107 livre e nenhum contêiner ou volume `catraca_eval_f07` antes da subida: banco vazio, sem necessidade de `down -v`, que não foi usado.
- Dentro dos contêineres `app` e `worker`: `NODE_ENV=production` e nenhuma variável `GATEWAY*`. Os atrasos do gateway são os reais.
- A subida, a preparação e os dezessete itens rodaram em sequência, uma única vez, em um só processo bash. Os blocos foram extraídos do contrato sem alteração e carregados com `source` por um script fora do repositório, que só acrescentou marcas de horário e leituras complementares, nas linhas iniciadas por `[avaliador]` e nas saídas que as seguem. Nenhuma execução foi perdida.

```text
### UP 2026-12-24 13:50:13.690 -0300
[avaliador] npm run up rc=0
 Container catraca_eval_f07-db-1 Healthy 

GET http://127.0.0.1:3107/health -> 200 {"status":"ok"}
Catraca is ready at http://localhost:3107
### UP-FIM 2026-12-24 13:50:22.459 -0300
[avaliador] app: NODE_ENV=production 
[avaliador] worker: NODE_ENV=production 
### PREPARACAO 2026-12-24 13:50:22.724 -0300
303
303
303
[avaliador] RUN=1798131022-71407 WORK=/tmp/tmp.AlHSYKFJNO
```

Os três `303` são os logins. Não houve `FALHA` do relógio monotônico.

Nas evidências, códigos de cor do terminal foram removidos; o resto é a saída real. O primeiro `303` de cada item é, em geral, a publicação do evento. `panel` imprime `confirmed`, `pending`, `checkins`, `available`, `revenue` e `refunded`.

## Itens

### F07-V01 — Só o dono cancela, e só publicado

- **Cobre:** F07-C01
- **Início / fim:** 2026-12-24 13:50:24.052 -0300 / 2026-12-24 13:50:24.344 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
D=$(new_event "V01d-$RUN" 2 10); cancel "$D"
E=$(new_event "V01-$RUN" 2 10); publish "$E"
for who in b p anon; do web $who "/organizer/events/$E/cancel" -X POST; done
db "SELECT id, status FROM events WHERE id IN ('$D','$E')"
web a "/organizer/events/$E"; grep -c 'data-testid="cancel-form"' "$WORK/body.html"
cancel "$E"; cancel "$E"
```

- **Resultado esperado:** `409`; `404`, `403`, `303`; `draft` e `published`; `200`, `1`; `303`; `409`.
- **Prazo:** não se aplica
- **Resultado observado:** igual ao esperado: rascunho `409`; organizador B `404`, participante `403`, visitante `303` (redirecionado), sem mudar o estado dos eventos; formulário presente para o dono; primeiro cancelamento `303`, segundo `409`. A leitura final mostra o rascunho ainda `draft`.
- **Evidência (saída real):**

```text
409
303
404
403
303
evt_s2aa6i2ura5s|draft
evt_gwreqldbwh87|published
200
1
303
409
```

Leituras complementares do avaliador, feitas depois do bloco do contrato:

```text
[avaliador] estado final e ingressos
evt_s2aa6i2ura5s|draft
evt_gwreqldbwh87|cancelled
```

- **Veredito: APROVADO**

### F07-V02 — Fora dos dois canais

- **Cobre:** F07-C02
- **Início / fim:** 2026-12-24 13:50:24.496 -0300 / 2026-12-24 13:50:24.865 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V02-$RUN" 3 10); publish "$E"; cancel "$E"
web anon /; grep -c "V02-$RUN" "$WORK/body.html"; web anon "/events/$E"
list | grep -c "$E"
buy "$E" 0001; api_buy "$E" "a-$RUN@example.com" 0001
db "SELECT count(*) FROM tickets WHERE event_id='$E'"
```

- **Resultado esperado:** `200`, `0`; `404`; `0`; `404`; `404` `event_not_available`; `0`.
- **Prazo:** não se aplica
- **Resultado observado:** igual ao esperado: fora da vitrine (`0`), página pública `404`, fora da listagem da API (`0`), compra pela vitrine `404`, compra pela API `404` com `event_not_available`, nenhum ingresso criado.
- **Evidência (saída real):**

```text
303
303
200
0
404
0
404
{"error":"event_not_available"}
404
0
```

- **Veredito: APROVADO**

### F07-V03 — Sem edição, republicação ou retorno

- **Cobre:** F07-C03
- **Início / fim:** 2026-12-24 13:50:24.866 -0300 / 2026-12-24 13:50:25.276 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V03-$RUN" 3 10); publish "$E"; cancel "$E"
before=$(db "SELECT * FROM events WHERE id='$E'")
web a "/organizer/events/$E"; grep -c -e 'data-testid="edit-form"' -e 'data-testid="publish-form"' -e 'data-testid="cancel-form"' "$WORK/body.html"
edit "$E"; publish "$E"
test "$before" = "$(db "SELECT * FROM events WHERE id='$E'")" && echo unchanged
```

- **Resultado esperado:** `200`, `0`; `409`, `409`; `unchanged` (estado `cancelled`).
- **Prazo:** não se aplica
- **Resultado observado:** igual ao esperado: página de gestão `200` sem nenhum dos três formulários; edição e publicação `409`; linha do evento idêntica (`unchanged`), em `cancelled`.
- **Evidência (saída real):**

```text
303
303
200
0
409
409
unchanged
```

Leituras complementares do avaliador, feitas depois do bloco do contrato:

```text
[avaliador] estado: cancelled
```

- **Veredito: APROVADO**

### F07-V04 — Transições nos dois canais

- **Cobre:** F07-C04
- **Início / fim:** 2026-12-24 13:50:25.434 -0300 / 2026-12-24 13:50:30.086 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V04-$RUN" 8 10); publish "$E"
buy "$E" 0001; C=$(code_of "$E"); api_buy "$E" "a-$RUN@example.com" 0001
buy "$E" 0002; api_buy "$E" "b-$RUN@example.com" 0002
poll "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('confirmed','declined')" 4 10
checkin "$E" "$C"
buy "$E" 0003; api_buy "$E" "c-$RUN@example.com" 0003
cancel_timed "$E"; poll_since "$CANCEL_T0" "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')" 0 10; states "$E"
web p /my-tickets; grep -o "<tr data-testid=\"ticket\" data-event-id=\"$E\"[^>]*>" "$WORK/body.html"
```

- **Resultado esperado:** `ok: 4`; `Entrada liberada`; `ok: 0` em no máximo 10000 ms desde o início do cancelamento; para `partner` e `web`: `refunded|1`, `declined|1`, `cancelled|1`; "Meus ingressos" com `refunded`, `declined`, `cancelled`. Qualquer `TIMEOUT` reprova o item.
- **Prazo:** até 10 s
- **Resultado observado:** igual ao esperado: `ok: 4`, `Entrada liberada`; nenhum ingresso `pending` ou `confirmed` em **228 ms** desde o início do cancelamento (limite 10000 ms). Em cada canal, um `refunded`, um `declined` e um `cancelled`; "Meus ingressos" mostra os três status da compra web.
- **Evidência (saída real):**

```text
303
303
{"ticketId":"tkt_r5jtlft8fb14","code":"HJBLZPLY","status":"pending"}
202
303
{"ticketId":"tkt_0tz20bh4v2qx","code":"B9KMVM7T","status":"pending"}
202
ok: 4 em 4120ms (limite 10000ms)
Entrada liberada
303
{"ticketId":"tkt_h8o977yd99e2","code":"TMF29EGD","status":"pending"}
202
303
cancelamento respondeu em 31ms
ok: 0 em 228ms (limite 10000ms)
partner|cancelled|1
partner|declined|1
partner|refunded|1
web|cancelled|1
web|declined|1
web|refunded|1
200
<tr data-testid="ticket" data-event-id="evt_1m6p71l0u2q1" data-code="JPUUC7HE" data-status="cancelled">
<tr data-testid="ticket" data-event-id="evt_1m6p71l0u2q1" data-code="2VV2DRRD" data-status="declined">
<tr data-testid="ticket" data-event-id="evt_1m6p71l0u2q1" data-code="TSZJYUA4" data-status="refunded">
```

- **Veredito: APROVADO**

### F07-V05 — Respostas tardias

- **Cobre:** F07-C05
- **Início / fim:** 2026-12-24 13:50:30.086 -0300 / 2026-12-24 13:51:15.914 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V05-$RUN" 4 10); publish "$E"
api_buy "$E" "a-$RUN@example.com" 0003; api_buy "$E" "b-$RUN@example.com" 0004; buy "$E" 0003; buy "$E" 0004
cancel "$E"; db "SELECT ceil(extract(epoch FROM clock_timestamp() - min(created_at))*1000), clock_timestamp() - min(created_at) < interval '30 s' FROM tickets WHERE event_id='$E'"; states "$E"
sleep 45; db "SELECT floor(extract(epoch FROM clock_timestamp() - max(created_at))*1000), clock_timestamp() - max(created_at) >= interval '45 s' FROM tickets WHERE event_id='$E'"; states "$E"
```

- **Resultado esperado:** `303`; `<ms>|t` (cancelado antes de qualquer resposta lenta); `cancelled|2` em cada canal; `<ms>|t` (45 s decorridos); `cancelled|2` em cada canal, sem `confirmed` ou `declined`. O processamento efetivo de resposta tardia é provado em F07-V17.
- **Prazo:** cancelar antes de 30 s; conferir após 45 s da compra lenta
- **Resultado observado:** igual ao esperado: cancelado 180 ms depois da primeira compra (menos de 30 s) e relido 45487 ms depois da última; `cancelled|2` em cada canal nas duas leituras, sem `confirmed` nem `declined`.
- **Evidência (saída real):**

```text
303
{"ticketId":"tkt_f4b0s2siqy3a","code":"WTZ25M4S","status":"pending"}
202
{"ticketId":"tkt_ff3ayjqf5xmm","code":"R6MDYGHY","status":"pending"}
202
303
303
303
180|t
partner|cancelled|2
web|cancelled|2
45487|t
partner|cancelled|2
web|cancelled|2
```

- **Veredito: APROVADO**

### F07-V06 — Nenhuma entrada após cancelar

- **Cobre:** F07-C06
- **Início / fim:** 2026-12-24 13:51:15.914 -0300 / 2026-12-24 13:51:20.362 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V06-$RUN" 4 10); publish "$E"; O=$(new_event "V06o-$RUN" 2 10); publish "$O"
buy "$E" 0001; C=$(code_of "$E"); buy "$O" 0001; CO=$(code_of "$O"); buy "$E" 0001; U=$(code_of "$E")
wait_code "$C" confirmed 10; wait_code "$CO" confirmed 10; wait_code "$U" confirmed 10; checkin "$E" "$U"; cancel "$E"
web a "/organizer/events/$E"; grep -c 'data-testid="checkin-form"' "$WORK/body.html"; grep -c 'Evento cancelado' "$WORK/body.html"
checkin "$E" "$C"; checkin "$E" "$U"; checkin "$E" "$CO"; checkin "$E" ZZZZZZZZ
```

- **Resultado esperado:** `Entrada liberada` antes; depois `200`, `0`, contagem maior que zero; `Evento cancelado`, `Evento cancelado`, `Ingresso inválido para este evento`, `Ingresso inválido para este evento`.
- **Prazo:** não se aplica (preparação com espera limitada)
- **Resultado observado:** igual ao esperado: `Entrada liberada` antes do cancelamento; depois, página `200` sem campo de check-in e com `Evento cancelado`. Código do evento, usado ou não, responde `Evento cancelado`; código de outro evento e código inexistente respondem `Ingresso inválido para este evento`.
- **Evidência (saída real):**

```text
303
303
303
303
303
ok: confirmed em 3797ms (limite 10000ms)
ok: confirmed em 193ms (limite 10000ms)
ok: confirmed em 205ms (limite 10000ms)
Entrada liberada
303
200
0
1
Evento cancelado
Evento cancelado
Ingresso inválido para este evento
Ingresso inválido para este evento
```

- **Veredito: APROVADO**

### F07-V07 — API responde indisponível mesmo se esgotado

- **Cobre:** F07-C07
- **Início / fim:** 2026-12-24 13:51:20.363 -0300 / 2026-12-24 13:51:20.420 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V07-$RUN" 1 10); publish "$E"
api_buy "$E" "a-$RUN@example.com" 0001; api_buy "$E" "b-$RUN@example.com" 0001
cancel "$E"; api_buy "$E" "c-$RUN@example.com" 0001
```

- **Resultado esperado:** `202`; `409`; `404` `event_not_available`.
- **Prazo:** não se aplica
- **Resultado observado:** igual ao esperado: `202`; esgotado `409` (`sold_out`); depois de cancelar, `404` com `event_not_available`, e não `sold_out`.
- **Evidência (saída real):**

```text
303
{"ticketId":"tkt_kf5j23wtxa4m","code":"4LX3KS3S","status":"pending"}
202
{"error":"sold_out"}
409
303
{"error":"event_not_available"}
404
```

- **Veredito: APROVADO**

### F07-V08 — Painel do cancelado

- **Cobre:** F07-C08
- **Início / fim:** 2026-12-24 13:51:20.421 -0300 / 2026-12-24 13:51:24.308 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V08-$RUN" 5 10); publish "$E"
buy "$E" 0001; C=$(code_of "$E"); api_buy "$E" "a-$RUN@example.com" 0001
poll "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('confirmed','declined')" 2 10
checkin "$E" "$C"
cancel_timed "$E"; panel_wait_since "$CANCEL_T0" "$E" 'confirmed=0 pending=0 checkins=0 available=0 *refunded=2 ' 10; panel "$E"
```

- **Resultado esperado:** `303`; `ok` em no máximo 10000 ms desde o início do cancelamento; `0`, `0`, `0`, `0`, `R$ 0,00`, `2`. Qualquer `TIMEOUT` ou `FALHA` reprova o item.
- **Prazo:** até 10 s
- **Resultado observado:** igual ao esperado: painel correto em **77 ms** desde o início do cancelamento (limite 10000 ms): `0`, `0`, `0`, `0`, `R$ 0,00`, `2`. O check-in feito antes deixou de contar.
- **Evidência (saída real):**

```text
303
303
{"ticketId":"tkt_wq7naezaxun2","code":"BFW5B9VR","status":"pending"}
202
ok: 2 em 3706ms (limite 10000ms)
Entrada liberada
303
cancelamento respondeu em 31ms
ok: confirmed=0 pending=0 checkins=0 available=0 revenue=R$ 0,00 refunded=2  em 77ms (limite 10000ms)
confirmed=0
pending=0
checkins=0
available=0
revenue=R$ 0,00
refunded=2
```

- **Veredito: APROVADO**

### F07-V09 — Compras concorrendo com o cancelamento

- **Cobre:** F07-C09
- **Início / fim:** 2026-12-24 13:51:24.309 -0300 / 2026-12-24 13:51:56.608 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
C=$(card 0001)
for r in 1 2 3; do
  E=$(new_event "V09-$r-$RUN" 20 10); publish "$E"
  seq 30 | xargs -P 30 -I{} curl --connect-timeout 2 --max-time 10 -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE_URL/api/partner/events/$E/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"c{}-$RUN@example.com\",\"cardNumber\":\"$C\"}" > "$WORK/codes-$r" &
  poll "SELECT count(*) > 0 FROM tickets WHERE event_id='$E'" t 10; cancel_timed "$E"; poll_since "$CANCEL_T0" "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')" 0 10
  wait; sort "$WORK/codes-$r" | uniq -c
  T1="$(now_ms)"; sleep 10; echo "releitura após $(( $(now_ms) - T1 ))ms"; db "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')"
done
```

- **Resultado esperado:** `ok: t` e `303`; respostas apenas `202`, `404` ou `409`; `ok: 0` em no máximo 10000 ms desde o início do cancelamento e contagem `0` também na releitura (≥ 10000 ms depois), em cada rodada. Qualquer `TIMEOUT` ou `FALHA` reprova o item.
- **Prazo:** até 10 s
- **Resultado observado:** igual ao esperado nas três rodadas: `ok: t`, `303`, só respostas `202` e `409`, `ok: 0` em 269, 329 e 210 ms desde o início do cancelamento, e `0` nas releituras feitas após 10027, 10042 e 10035 ms.
- **Evidência (saída real):**

```text
303
ok: t em 195ms (limite 10000ms)
303
cancelamento respondeu em 31ms
ok: 0 em 269ms (limite 10000ms)
     20 202
     10 409
releitura após 10027ms
0
303
ok: t em 197ms (limite 10000ms)
303
cancelamento respondeu em 43ms
ok: 0 em 329ms (limite 10000ms)
     20 202
     10 409
releitura após 10042ms
0
303
ok: t em 196ms (limite 10000ms)
303
cancelamento respondeu em 31ms
ok: 0 em 210ms (limite 10000ms)
     20 202
     10 409
releitura após 10035ms
0
```

**Ressalva do avaliador.** Nas três rodadas a distribuição foi 20 × `202` e 10 × `409`, sem `404`: toda a rajada foi decidida antes de o cancelamento ter efeito, porque o `poll` do contrato, via `docker compose exec`, levou cerca de 200 ms. O resultado esperado foi atendido, mas o procedimento quase não exercitou a disputa neste ambiente. Por isso o avaliador fez uma sondagem complementar, fora do contrato e no mesmo ambiente: três eventos com lotação 100, 90 compras pela API (30 simultâneas) e cancelamento pedido assim que chegou a primeira resposta.

```text
### SONDAGEM 2026-12-24 14:04:37.856 -0300
rodada 1: cancelamento 303; respostas antes do pedido 1, ao concluir 67, total 90;  67 202 23 404 
rodada 2: cancelamento 303; respostas antes do pedido 2, ao concluir 71, total 90;  71 202 19 404 
rodada 3: cancelamento 303; respostas antes do pedido 2, ao concluir 70, total 90;  69 202 21 404 
leitura imediata (evento|status|ingressos|jobs abertos)
SONDA-1-1798131876-87617|cancelled|67|0
SONDA-2-1798131876-87617|cancelled|71|0
SONDA-3-1798131876-87617|cancelled|69|0
releitura após 10 s
SONDA-1-1798131876-87617|cancelled|67|0
SONDA-2-1798131876-87617|cancelled|71|0
SONDA-3-1798131876-87617|cancelled|69|0
### SONDAGEM-FIM 2026-12-24 14:04:49.083 -0300
```

Nas três rodadas da sondagem há `202` e `404` na mesma rajada, o que comprova a concorrência. O número de ingressos criados é igual ao de respostas `202`, todos estão `cancelled`, sem job aberto, e nada mudou depois de 10 s. A sondagem é evidência adicional; o veredito se apoia no procedimento do contrato.

- **Veredito: APROVADO**

### F07-V10 — Gates das sete features

- **Cobre:** F07-C10
- **Início / fim:** 2026-12-24 13:51:56.609 -0300 / 2026-12-24 13:53:18.863 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
npm run gates > "$WORK/gates.log" 2>&1; echo $?
for i in 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17; do grep -q "X$i" "$WORK/gates.log" || echo "missing X$i"; done
grep -iE 'failed|skipped' "$WORK/gates.log"
```

- **Resultado esperado:** código `0`; nenhum `missing`; nenhum teste falho ou pulado.
- **Prazo:** não se aplica
- **Resultado observado:** código `0`, nenhum `missing`, nenhum teste falho ou pulado. O `grep` final imprimiu uma linha, que **não** é falha: é um teste aprovado (`✓`) da F05 cujo título contém a palavra "failed" ("X05 the script exits 1 without an ID on a failed query").
- **Evidência (saída real):**

```text
0
 ✓ tests/integration/multichannel.test.ts > scripts/ticket-id-by-code.sh > X05 the script exits 1 without an ID on a failed query 5ms
```

Leituras complementares do avaliador, feitas depois do bloco do contrato:

```text
[avaliador] docker compose ps apos gates
app Up 3 minutes (healthy)
db Up 3 minutes (healthy)
worker Up 2 minutes
```

Resumo do log (códigos de cor removidos):

```text
==> build images
==> start database
==> recreate test databases
==> type check
==> build
==> unit and integration tests (Vitest)
 Test Files  33 passed (33)
      Tests  426 passed (426)
==> start test application and worker
==> browser tests (Playwright)
  14 passed (33.6s)
==> remove test containers
gates: OK
```

Testes aprovados de X12 a X17 e da F07 no log:

```text
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C04 confirmed become refunded and pending cancelled on both channels 84ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C05 an answer for a cancelled ticket changes nothing 31ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C09 a purchase disputing with the cancellation leaves no live ticket 260ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C09 many purchases around the cancellation, on both channels 333ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C04 a payment answer disputing with the cancellation 58ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C06 a check-in disputing with the cancellation 38ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C01 cancelling one event leaves every other one as it was 64ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C01 only the owner cancels, and only a published event 20ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X13 F07-C01 an update of zero rows cancels nothing 33ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X12 F07-C02 F07-C03 a cancelled event leaves the storefront for good 31ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X14 F07-C07 the API drops the event and reports its tickets 37ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X15 F07-C06 nobody gets in after the cancellation 21ms
 ✓ tests/integration/cancellation.test.ts > cancellation > X16 F07-C08 the dashboard of E3 has one refund and zeros 20ms
 ✓ tests/integration/cancellation-access.test.ts > cancellation on the management page > F07-C01 the owner cancels a published event once 25ms
 ✓ tests/integration/cancellation-access.test.ts > cancellation on the management page > F07-C01 a draft has no cancel form and cannot be cancelled 11ms
 ✓ tests/integration/cancellation-access.test.ts > cancellation on the management page > F07-C01 organizer B cannot cancel 13ms
 ✓ tests/integration/cancellation-access.test.ts > cancellation on the management page > F07-C01 participant cannot cancel 10ms
 ✓ tests/integration/cancellation-access.test.ts > cancellation on the management page > F07-C01 visitor cannot cancel 9ms
 ✓ tests/integration/cancellation-access.test.ts > cancellation on the management page > F07-C03 a cancelled event shows its panel and no form at all 13ms
 ✓ tests/integration/cancellation-access.test.ts > cancellation on the management page > F07-C03 editing and publishing a cancelled event change nothing 25ms
 ✓ tests/integration/cancellation-access.test.ts > cancellation on the management page > F07-C06 a direct check-in on a cancelled event gets exactly one result 36ms
 ✓ tests/integration/late-gateway.test.ts > gateway answers after a cancellation > X13 F07-C05 late gateway results 70ms
 ✓ tests/integration/late-gateway.test.ts > gateway answers after a cancellation > X13 F07-C05 control: the same reopening does apply on an active event 18ms
  ✓   1 [chromium] › tests/e2e/cancellation.spec.ts:61:3 › X12 X13 X14 X15 X16 F07-C05 F07-C06 E3 with a late approval (5.4s)
  ✓   2 [chromium] › tests/e2e/cancellation.spec.ts:61:3 › X12 X13 X14 X15 X16 F07-C05 F07-C06 E3 with a late refusal (5.2s)
  ✓   4 [chromium] › tests/e2e/dashboard.spec.ts:81:1 › X17 an API sale is confirmed, checked in and shown on the dashboard (1.5s)
```

Quantidade de linhas de testes aprovados por critério: X01=8, X02=2, X03=2, X04=12, X05=18, X06=2, X07=2, X08=7, X09=4, X10=1, X11=1, X12=3, X13=13, X14=3, X15=3, X16=3, X17=1.

- **Veredito: APROVADO**

### F07-V11 — Cancelar tira da vitrine e bloqueia edição

- **Cobre:** X12
- **Início / fim:** 2026-12-24 13:53:18.975 -0300 / 2026-12-24 13:53:19.057 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X12-$RUN" 2 10); publish "$E"; web anon /; grep -c "X12-$RUN" "$WORK/body.html"
cancel "$E"; web anon /; grep -c "X12-$RUN" "$WORK/body.html"; edit "$E"; publish "$E"
```

- **Resultado esperado:** presente; depois `0`; `409`, `409`.
- **Prazo:** não se aplica
- **Resultado observado:** igual ao esperado: evento na vitrine antes (`1`), ausente depois (`0`); edição e publicação `409`.
- **Evidência (saída real):**

```text
303
200
1
303
200
0
409
409
```

- **Veredito: APROVADO**

### F07-V12 — Ingressos de F03 transicionam e ficam assim

- **Cobre:** X13
- **Início / fim:** 2026-12-24 13:53:19.059 -0300 / 2026-12-24 13:54:07.990 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X13-$RUN" 3 10); publish "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10; buy "$E" 0003
cancel_timed "$E"; poll_since "$CANCEL_T0" "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')" 0 10; states "$E"
sleep 45; db "SELECT floor(extract(epoch FROM clock_timestamp() - max(created_at))*1000), clock_timestamp() - max(created_at) >= interval '45 s' FROM tickets WHERE event_id='$E'"; states "$E"
```

- **Resultado esperado:** `ok: 0` em no máximo 10000 ms desde o início do cancelamento; `web|cancelled|1` e `web|refunded|1`; `<ms>|t`; as mesmas linhas. Qualquer `TIMEOUT` reprova o item.
- **Prazo:** transição em até 10 s; nova leitura após 45 s
- **Resultado observado:** igual ao esperado: transição concluída em **266 ms** desde o início do cancelamento; `web|cancelled|1` e `web|refunded|1`, repetidos na releitura feita 45642 ms depois da compra lenta.
- **Evidência (saída real):**

```text
303
303
ok: confirmed em 3039ms (limite 10000ms)
303
303
cancelamento respondeu em 45ms
ok: 0 em 266ms (limite 10000ms)
web|cancelled|1
web|refunded|1
45642|t
web|cancelled|1
web|refunded|1
```

- **Veredito: APROVADO**

### F07-V13 — API reflete o cancelamento

- **Cobre:** X14
- **Início / fim:** 2026-12-24 13:54:07.991 -0300 / 2026-12-24 13:54:12.880 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X14-$RUN" 3 10); publish "$E"
T1=$(api_buy "$E" "a-$RUN@example.com" 0001 | jget ticketId); settle "$T1" 10; T2=$(api_buy "$E" "b-$RUN@example.com" 0003 | jget ticketId)
cancel_timed "$E"; poll_since "$CANCEL_T0" "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')" 0 10; list | grep -c "$E"; api_buy "$E" "c-$RUN@example.com" 0001; ticket "$T1"; ticket "$T2"
```

- **Resultado esperado:** `confirmed|ms` em T1 antes do cancelamento; `303`; `ok: 0` em no máximo 10000 ms desde o início do cancelamento; `0`; `404` `event_not_available`; T1 `refunded`, T2 `cancelled`. Qualquer `TIMEOUT` reprova o item.
- **Prazo:** até 10 s
- **Resultado observado:** igual ao esperado: T1 `confirmed` em 3988,581 ms antes do cancelamento; cancelamento `303`; estado final em **233 ms**; listagem `0`; compra `404`; T1 `refunded`, T2 `cancelled`.
- **Evidência (saída real):**

```text
303
confirmed|3988.581
303
cancelamento respondeu em 34ms
ok: 0 em 233ms (limite 10000ms)
0
{"error":"event_not_available"}
404
{"ticketId":"tkt_3jwg2epl2x5r","code":"UXKKD6P3","eventId":"evt_lairiq1kbscf","status":"refunded","checkedIn":false}
200
{"ticketId":"tkt_w2t93txlry8r","code":"65MJZ4CT","eventId":"evt_lairiq1kbscf","status":"cancelled","checkedIn":false}
200
```

Leituras complementares do avaliador, feitas depois do bloco do contrato:

```text
[avaliador] LISTAGEM: status HTTP 200, eventos na lista 1, ocorrencias do evento evt_lairiq1kbscf: 0
[avaliador] COMPRA: {"error":"event_not_available"} 404 
[avaliador] ingressos do evento:
tkt_3jwg2epl2x5r|refunded
tkt_w2t93txlry8r|cancelled
```

**Distinção entre LISTAGEM e COMPRA** (saídas do bloco do contrato, confirmadas pelas leituras complementares):

| Verificação | Operação | Esperado | Observado |
|---|---|---|---|
| **LISTAGEM** | `GET /api/partner/events`, ocorrências do evento (`list \| grep -c "$E"`) | `0` | `0` (a listagem respondeu `200`, com 1 outro evento: o zero não vem de uma resposta vazia) |
| **COMPRA** | `POST /api/partner/events/{eventId}/purchases` | `404` `event_not_available` | `{"error":"event_not_available"}` `404` |
| **T1** (final 0001) | `GET /api/partner/tickets/{ticketId}` | `refunded` | `refunded` |
| **T2** (final 0003) | `GET /api/partner/tickets/{ticketId}` | `cancelled` | `cancelled` |
| **Tempo** | início do cancelamento ao estado final | até 10000 ms | **233 ms** (o pedido respondeu em 34 ms) |

As tentativas de compra não criaram ingresso: o evento continua só com T1 e T2.

- **Veredito: APROVADO**

### F07-V14 — Check-in bloqueado

- **Cobre:** X15
- **Início / fim:** 2026-12-24 13:54:13.073 -0300 / 2026-12-24 13:54:16.315 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X15-$RUN" 3 10); publish "$E"; R=$(api_buy "$E" "a-$RUN@example.com" 0001); C=$(echo "$R" | jget code); T=$(echo "$R" | jget ticketId)
settle "$T" 10; cancel "$E"; checkin "$E" "$C"; ticket "$T"
```

- **Resultado esperado:** `Evento cancelado`; consulta `refunded` e `checkedIn:false`.
- **Prazo:** não se aplica (preparação com espera limitada)
- **Resultado observado:** igual ao esperado: `Evento cancelado` no check-in; a API mostra `refunded` e `checkedIn:false`.
- **Evidência (saída real):**

```text
303
confirmed|2923.000
303
Evento cancelado
{"ticketId":"tkt_kx7iv0knzjir","code":"DTLRR8B5","eventId":"evt_9xr4awsczrjt","status":"refunded","checkedIn":false}
200
```

- **Veredito: APROVADO**

### F07-V15 — Cenário E3 no painel

- **Cobre:** X16
- **Início / fim:** 2026-12-24 13:54:16.315 -0300 / 2026-12-24 13:55:05.577 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E3=$(new_event "E3-$RUN" 5 "50,00"); publish "$E3"
T5=$(api_buy "$E3" "t5-$RUN@example.com" 0003 | jget ticketId); R=$(api_buy "$E3" "t6-$RUN@example.com" 0001)
T6=$(echo "$R" | jget ticketId); C6=$(echo "$R" | jget code); settle "$T6" 8 2000 5000; ticket "$T6"
cancel_timed "$E3"; poll_since "$CANCEL_T0" "SELECT count(*) FROM tickets WHERE event_id='$E3' AND status IN ('pending','confirmed')" 0 10
db "SELECT ceil(extract(epoch FROM clock_timestamp() - created_at)*1000), clock_timestamp() - created_at < interval '30 s' FROM tickets WHERE id='$T5'"
ticket "$T5"; ticket "$T6"
sleep 45; db "SELECT floor(extract(epoch FROM clock_timestamp() - created_at)*1000), clock_timestamp() - created_at >= interval '45 s' FROM tickets WHERE id='$T5'"; ticket "$T5"; checkin "$E3" "$C6"; panel "$E3"
```

- **Resultado esperado:** T6 `confirmed|ms` com 2000 ≤ ms ≤ 5000; `303`; `ok: 0` em no máximo 10000 ms desde o início do cancelamento; `<ms>|t` (menos de 30 s de T5); T5 `cancelled`, T6 `refunded`; `<ms>|t`; T5 segue `cancelled`; `Evento cancelado`; painel `0`, `0`, `0`, `0`, `R$ 0,00`, `1`. Qualquer `TIMEOUT`, `FALHA` ou `FORA DO PRAZO` reprova o item.
- **Prazo:** T6 em 2 a 5 s; cancelar antes de 30 s de T5; transição em até 10 s; conferir T5 após 45 s
- **Resultado observado:** igual ao esperado: T6 `confirmed` em 3084,725 ms (entre 2000 e 5000); cancelamento 4024 ms, no máximo, depois da compra de T5 (menos de 30 s); transição em **231 ms**; T5 `cancelled` e T6 `refunded`; 49201 ms depois da compra, T5 segue `cancelled`; check-in de T6 responde `Evento cancelado`; painel `0`, `0`, `0`, `0`, `R$ 0,00`, `1`.
- **Evidência (saída real):**

```text
303
confirmed|3084.725
{"ticketId":"tkt_eq2zhhyre7op","code":"TC5PWEU7","eventId":"evt_3piqc2u3f6mt","status":"confirmed","checkedIn":false}
200
303
cancelamento respondeu em 34ms
ok: 0 em 231ms (limite 10000ms)
4024|t
{"ticketId":"tkt_mkzxobb7nrxq","code":"Z6G86F45","eventId":"evt_3piqc2u3f6mt","status":"cancelled","checkedIn":false}
200
{"ticketId":"tkt_eq2zhhyre7op","code":"TC5PWEU7","eventId":"evt_3piqc2u3f6mt","status":"refunded","checkedIn":false}
200
49201|t
{"ticketId":"tkt_mkzxobb7nrxq","code":"Z6G86F45","eventId":"evt_3piqc2u3f6mt","status":"cancelled","checkedIn":false}
200
Evento cancelado
confirmed=0
pending=0
checkins=0
available=0
revenue=R$ 0,00
refunded=1
```

- **Veredito: APROVADO**

### F07-V16 — Cancelar um evento não altera os demais

- **Cobre:** F07-C01, F07-C04
- **Início / fim:** 2026-12-24 13:55:05.578 -0300 / 2026-12-24 13:55:53.112 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
snap() { db "SELECT row_to_json(e) FROM events e WHERE id='$1'"
  db "SELECT row_to_json(t) FROM tickets t WHERE event_id='$1' ORDER BY id"
  db "SELECT row_to_json(j) FROM payment_jobs j JOIN tickets t ON t.id=j.ticket_id WHERE t.event_id='$1' ORDER BY j.ticket_id"
  curl -s -b "$WORK/$2.jar" "$BASE_URL/organizer/events/$1" | grep -o 'data-metric="[a-z]*">[^<]*'; }
X=$(new_event "V16x-$RUN" 4 10); publish "$X"
S=$(new_event "V16s-$RUN" 4 20); publish "$S"
O=$(curl -s -o /dev/null -D - -b "$WORK/b.jar" --data-urlencode "name=V16o-$RUN" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Sala" --data-urlencode "capacity=4" --data-urlencode "price=30" "$BASE_URL/organizer/events" | tr -d '\r' | sed -n 's/^[Ll]ocation: .*\/organizer\/events\/\(evt_[a-z0-9]*\)$/\1/p')
web b "/organizer/events/$O/publish" -X POST
for ev in "$X" "$S" "$O"; do
  buy "$ev" 0001; api_buy "$ev" "a-$ev@example.com" 0001
  poll "SELECT count(*) FROM tickets WHERE event_id='$ev' AND status='confirmed'" 2 10
done
CS=$(code_of "$S"); checkin "$S" "$CS"
CO=$(code_of "$O"); curl -s -b "$WORK/b.jar" --data-urlencode "code=$CO" "$BASE_URL/organizer/events/$O/check-in" | grep -c 'Entrada liberada'
for ev in "$X" "$S" "$O"; do api_buy "$ev" "p-$ev@example.com" 0003; done
snap "$S" a > "$WORK/s.before"; snap "$O" b > "$WORK/o.before"
cancel "$X"
snap "$S" a > "$WORK/s.after"; snap "$O" b > "$WORK/o.after"
diff "$WORK/s.before" "$WORK/s.after" && echo S-unchanged
diff "$WORK/o.before" "$WORK/o.after" && echo O-unchanged
db "SELECT status FROM events WHERE id='$X'"; states "$X"
for ev in "$S" "$O"; do poll "SELECT count(*) FROM tickets WHERE event_id='$ev' AND status='confirmed'" 3 45; done
```

- **Resultado esperado:** preparação sem `TIMEOUT`; `Entrada liberada` e `1`; cancelamento `303`; `S-unchanged` e `O-unchanged` (linha do evento, ingressos, vendas, jobs de pagamento e indicadores idênticos, para outro evento do mesmo organizador e para o de B); X `cancelled`, sem `pending` ou `confirmed`; depois os pagamentos pendentes de S e O ainda são aprovados (`ok: 3`).
- **Prazo:** não se aplica (instantâneos antes de 30 s das compras lentas)
- **Resultado observado:** igual ao esperado: preparação sem `TIMEOUT`; `Entrada liberada` e `1`; cancelamento `303`; `S-unchanged` e `O-unchanged`; X `cancelled` com dois `refunded` e um `cancelled`; os pagamentos pendentes de S e O foram aprovados depois.
- **Evidência (saída real):**

```text
303
303
303
303
{"ticketId":"tkt_x6wvzcmjmpdh","code":"FM3BBLBZ","status":"pending"}
202
ok: 2 em 2886ms (limite 10000ms)
303
{"ticketId":"tkt_dmja0f4wbhzm","code":"RGRLFT35","status":"pending"}
202
ok: 2 em 2987ms (limite 10000ms)
303
{"ticketId":"tkt_7knj6lkvoobc","code":"RMP8A46M","status":"pending"}
202
ok: 2 em 3892ms (limite 10000ms)
Entrada liberada
1
{"ticketId":"tkt_pb8mf4zzd8mi","code":"DXYXF29F","status":"pending"}
202
{"ticketId":"tkt_rojnk3cg6ubm","code":"FARPC87G","status":"pending"}
202
{"ticketId":"tkt_d8y54v5kbbbk","code":"B6T8GQQX","status":"pending"}
202
303
S-unchanged
O-unchanged
cancelled
partner|cancelled|1
partner|refunded|1
web|refunded|1
ok: 3 em 33916ms (limite 45000ms)
ok: 3 em 1484ms (limite 45000ms)
```

Leituras complementares do avaliador, feitas depois do bloco do contrato:

```text
[avaliador] sha256 s.before de7a26944ae35d3142d29453ef7e2f2fbd794c5ecbf935ae27fdf32ef9b41555 linhas=13
[avaliador] sha256 s.after de7a26944ae35d3142d29453ef7e2f2fbd794c5ecbf935ae27fdf32ef9b41555 linhas=13
[avaliador] sha256 o.before 4d38fdd406d3b018d6c82251f0fe0fc75d2babd7660bae282790d0e8099dd682 linhas=13
[avaliador] sha256 o.after 4d38fdd406d3b018d6c82251f0fe0fc75d2babd7660bae282790d0e8099dd682 linhas=13
[avaliador] conteudo s.before
{"id":"evt_thlbwye447pc","owner_id":"usr_qm90wzi3cpz4","name":"V16s-1798131022-71407","starts_at":"2030-12-01T23:00:00+00:00","location":"Porão","capacity":4,"price_cents":2000,"status":"published","created_at":"2026-12-24T16:55:05.602452+00:00"}
{"id":"tkt_89slpdf2ck55","code":"ZEGTBJY3","event_id":"evt_thlbwye447pc","channel":"web","participant_id":"usr_b7wqcqzhrsy6","buyer_email":null,"price_cents":2000,"status":"confirmed","checked_in_at":"2026-12-24T16:55:15.530253+00:00","created_at":"2026-12-24T16:55:08.569342+00:00"}
{"id":"tkt_dmja0f4wbhzm","code":"RGRLFT35","event_id":"evt_thlbwye447pc","channel":"partner","participant_id":null,"buyer_email":"a-evt_thlbwye447pc@example.com","price_cents":2000,"status":"confirmed","checked_in_at":null,"created_at":"2026-12-24T16:55:08.577703+00:00"}
{"id":"tkt_rojnk3cg6ubm","code":"FARPC87G","event_id":"evt_thlbwye447pc","channel":"partner","participant_id":null,"buyer_email":"p-evt_thlbwye447pc@example.com","price_cents":2000,"status":"pending","checked_in_at":null,"created_at":"2026-12-24T16:55:15.566745+00:00"}
{"ticket_id":"tkt_89slpdf2ck55","outcome":"approved","due_at":"2026-12-24T16:55:11.252632+00:00","processed_at":"2026-12-24T16:55:11.321217+00:00"}
{"ticket_id":"tkt_dmja0f4wbhzm","outcome":"approved","due_at":"2026-12-24T16:55:11.521014+00:00","processed_at":"2026-12-24T16:55:11.526512+00:00"}
{"ticket_id":"tkt_rojnk3cg6ubm","outcome":"approved","due_at":"2026-12-24T16:55:51.177998+00:00","processed_at":null}
data-metric="confirmed">2
data-metric="pending">1
data-metric="checkins">1
data-metric="available">1
data-metric="revenue">R$ 40,00
data-metric="refunded">0
[avaliador] conteudo o.before
{"id":"evt_0flf2a4m404a","owner_id":"usr_dls1vwaib1lc","name":"V16o-1798131022-71407","starts_at":"2030-12-01T23:00:00+00:00","location":"Sala","capacity":4,"price_cents":3000,"status":"published","created_at":"2026-12-24T16:55:05.619684+00:00"}
{"id":"tkt_7knj6lkvoobc","code":"RMP8A46M","event_id":"evt_0flf2a4m404a","channel":"partner","participant_id":null,"buyer_email":"a-evt_0flf2a4m404a@example.com","price_cents":3000,"status":"confirmed","checked_in_at":null,"created_at":"2026-12-24T16:55:11.599287+00:00"}
{"id":"tkt_d8y54v5kbbbk","code":"B6T8GQQX","event_id":"evt_0flf2a4m404a","channel":"partner","participant_id":null,"buyer_email":"p-evt_0flf2a4m404a@example.com","price_cents":3000,"status":"pending","checked_in_at":null,"created_at":"2026-12-24T16:55:15.575838+00:00"}
{"id":"tkt_ij3voyqdip1j","code":"4ARWC4DQ","event_id":"evt_0flf2a4m404a","channel":"web","participant_id":"usr_b7wqcqzhrsy6","buyer_email":null,"price_cents":3000,"status":"confirmed","checked_in_at":"2026-12-24T16:55:15.54787+00:00","created_at":"2026-12-24T16:55:11.590444+00:00"}
{"ticket_id":"tkt_7knj6lkvoobc","outcome":"approved","due_at":"2026-12-24T16:55:15.008645+00:00","processed_at":"2026-12-24T16:55:15.152889+00:00"}
{"ticket_id":"tkt_d8y54v5kbbbk","outcome":"approved","due_at":"2026-12-24T16:55:52.786217+00:00","processed_at":null}
{"ticket_id":"tkt_ij3voyqdip1j","outcome":"approved","due_at":"2026-12-24T16:55:14.680677+00:00","processed_at":"2026-12-24T16:55:14.745893+00:00"}
data-metric="confirmed">2
data-metric="pending">1
data-metric="checkins">1
data-metric="available">1
data-metric="revenue">R$ 60,00
data-metric="refunded">0
[avaliador] IDs X=evt_qonlnw9o05cc S=evt_thlbwye447pc O=evt_0flf2a4m404a; ingressos depois da espera
V16o-1798131022-71407|web|confirmed|3155.449
V16o-1798131022-71407|partner|confirmed|3553.602
V16o-1798131022-71407|partner|confirmed|37363.801
V16s-1798131022-71407|web|confirmed|2751.875
V16s-1798131022-71407|partner|confirmed|2948.809
V16s-1798131022-71407|partner|confirmed|35761.471
V16x-1798131022-71407|web|refunded|2865.601
V16x-1798131022-71407|partner|refunded|2853.056
V16x-1798131022-71407|partner|cancelled|904.955
```

**Resultado literal das comparações** (`diff` sem diferenças):

```text
S-unchanged
O-unchanged
```

Cada instantâneo tem 13 linhas: 1 do evento, 3 de ingressos, 3 de jobs e 6 do painel. Os pares antes/depois têm o mesmo SHA-256. S é do mesmo organizador de X; O é do organizador B.

| Evento | Linha do evento | Ingressos | Jobs | Painel antes = depois |
|---|---|---|---|---|
| S | `published`, inalterada | 2 `confirmed` (1 com entrada) e 1 `pending`, inalterados | 2 processados e 1 aberto, inalterados | `2`, `1`, `1`, `1`, `R$ 40,00`, `0` |
| O | `published`, inalterada | 2 `confirmed` (1 com entrada) e 1 `pending`, inalterados | 2 processados e 1 aberto, inalterados | `2`, `1`, `1`, `1`, `R$ 60,00`, `0` |

**Tempos com limite de 45 s:**

```text
S: ok: 3 em 33916ms (limite 45000ms)
O: ok: 3 em 1484ms (limite 45000ms)
```

As esperas são sequenciais (S, depois O), por isso a de O é curta. Pelos timestamps persistidos, os pagamentos lentos foram processados 35761,471 ms (S) e 37363,801 ms (O) depois da compra. O job pendente de X foi encerrado 904,955 ms depois da compra, pelo cancelamento; os instantâneos ficaram, portanto, bem antes dos 30 s.

- **Veredito: APROVADO**

### F07-V17 — Respostas tardias de aprovação e recusa são processadas sem efeito

- **Cobre:** F07-C05, X13
- **Início / fim:** 2026-12-24 13:55:53.282 -0300 / 2026-12-24 13:56:03.237 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
npm run test:file -- tests/integration/late-gateway.test.ts; echo $?
E=$(new_event "V17-$RUN" 3 10); publish "$E"
buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10; T1=$(db "SELECT id FROM tickets WHERE code='$C'")
T2=$(api_buy "$E" "a-$RUN@example.com" 0003 | jget ticketId)
cancel "$E"; ticket "$T1"; ticket "$T2"; panel "$E"
for o in approved declined; do
  echo "late $o"
  db "UPDATE payment_jobs SET outcome='$o', processed_at=NULL, due_at=clock_timestamp() WHERE ticket_id IN ('$T1','$T2')"
  poll "SELECT count(*) FROM payment_jobs WHERE ticket_id IN ('$T1','$T2') AND processed_at IS NOT NULL" 2 10
  ticket "$T1"; ticket "$T2"; panel "$E"
done
```

- **Resultado esperado:** teste com código `0` (ler o arquivo e confirmar os passos da seção 9 da spec, inclusive o controle que retorna `applied`); no ambiente, em cada rodada `ok: 2` (o worker reprocessou os jobs), T1 `refunded`, T2 `cancelled`, painel `0`, `0`, `0`, `0`, `R$ 0,00`, `1`, sem mudança. Qualquer `TIMEOUT` reprova o item.
- **Prazo:** não se aplica (reprocessamento com espera limitada a 10 s)
- **Resultado observado:** igual ao esperado: teste com código `0` (2 de 2). No ambiente, `ok: 2` nas duas rodadas (595 ms e 181 ms), com T1 `refunded`, T2 `cancelled` e painel `0`, `0`, `0`, `0`, `R$ 0,00`, `1` antes e depois de cada uma.
- **Evidência (saída real):**

```text

> catraca@0.1.0 test:file
> node scripts/test-file.mjs tests/integration/late-gateway.test.ts


==> build test image
 Image catraca_eval_f07-test Building 
#1 [internal] load local bake definitions
#1 reading from stdin 566B done
#1 DONE 0.0s

#2 [internal] load build definition from Dockerfile
#2 transferring dockerfile: 1.23kB done
#2 DONE 0.0s

#3 [internal] load metadata for docker.io/library/node:26-alpine
#3 DONE 0.0s

#4 [internal] load .dockerignore
#4 transferring context: 244B done
#4 DONE 0.0s

#5 [base 1/2] FROM docker.io/library/node:26-alpine
#5 DONE 0.0s

#6 [internal] load build context
#6 transferring context: 268.68kB 0.0s done
#6 DONE 0.0s

#7 [deps 1/2] COPY package.json package-lock.json ./
#7 CACHED

#8 [base 2/2] WORKDIR /app
#8 CACHED

#9 [deps 2/2] RUN npm ci
#9 CACHED

#10 [test 1/2] COPY . .
#10 CACHED

#11 [test 2/2] RUN npm run build && mkdir -p node_modules/.vite-temp && chown -R node:node dist node_modules/.vite-temp && chown node:node /app
#11 CACHED

#12 exporting to image
#12 exporting layers done
#12 writing image sha256:fd6752b903811af44997fa06bf659dbfc218aacb85c556fff6fc01e12634411e done
#12 naming to docker.io/library/catraca_eval_f07-test done
#12 DONE 0.0s

#13 resolving provenance for metadata file
#13 DONE 0.0s
 Image catraca_eval_f07-test Built 

==> start database
 Container catraca_eval_f07-db-1 Running 
 Container catraca_eval_f07-db-1 Waiting 
 Container catraca_eval_f07-db-1 Healthy 

==> recreate test database
 Container catraca_eval_f07-db-1 Running 
 Container catraca_eval_f07-db-1 Waiting 
 Container catraca_eval_f07-db-1 Healthy 
 Container catraca_eval_f07-test-run-b83ba1ad42d5 Creating 
 Container catraca_eval_f07-test-run-b83ba1ad42d5 Created 
test database recreated: catraca_test

==> tests/integration/late-gateway.test.ts
 Container catraca_eval_f07-db-1 Running 
 Container catraca_eval_f07-db-1 Waiting 
 Container catraca_eval_f07-db-1 Healthy 
 Container catraca_eval_f07-test-run-ff648dc952c4 Creating 
 Container catraca_eval_f07-test-run-ff648dc952c4 Created 

> catraca@0.1.0 test
> vitest run --reporter=verbose tests/integration/late-gateway.test.ts


 RUN  v5.1.2 /app

 Vitest  fsModuleCache is enabled, but its directory "/app/node_modules/.vitest-cache" could not be created (EACCES: permission denied, mkdir '/app/node_modules/.vitest-cache'). Continuing without caching modules on disk. Set `fsModuleCache: false` to disable the cache and this warning.
 ✓ tests/integration/late-gateway.test.ts > gateway answers after a cancellation > X13 F07-C05 late gateway results 60ms
 ✓ tests/integration/late-gateway.test.ts > gateway answers after a cancellation > X13 F07-C05 control: the same reopening does apply on an active event 15ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  16:55:57
   Duration  575ms (tests 56%, transform 31%, import 12%, worker 1%)


==> remove test containers
No stopped containers
0
303
303
ok: confirmed em 3071ms (limite 10000ms)
303
{"ticketId":"tkt_x9bb7r90tdfh","code":"UFSVNWTN","eventId":"evt_xlobw2jlymzx","status":"refunded","checkedIn":false}
200
{"ticketId":"tkt_jzchy3s57mwm","code":"UEGYDTZE","eventId":"evt_xlobw2jlymzx","status":"cancelled","checkedIn":false}
200
confirmed=0
pending=0
checkins=0
available=0
revenue=R$ 0,00
refunded=1
late approved
UPDATE 2
ok: 2 em 595ms (limite 10000ms)
{"ticketId":"tkt_x9bb7r90tdfh","code":"UFSVNWTN","eventId":"evt_xlobw2jlymzx","status":"refunded","checkedIn":false}
200
{"ticketId":"tkt_jzchy3s57mwm","code":"UEGYDTZE","eventId":"evt_xlobw2jlymzx","status":"cancelled","checkedIn":false}
200
confirmed=0
pending=0
checkins=0
available=0
revenue=R$ 0,00
refunded=1
late declined
UPDATE 2
ok: 2 em 181ms (limite 10000ms)
{"ticketId":"tkt_x9bb7r90tdfh","code":"UFSVNWTN","eventId":"evt_xlobw2jlymzx","status":"refunded","checkedIn":false}
200
{"ticketId":"tkt_jzchy3s57mwm","code":"UEGYDTZE","eventId":"evt_xlobw2jlymzx","status":"cancelled","checkedIn":false}
200
confirmed=0
pending=0
checkins=0
available=0
revenue=R$ 0,00
refunded=1
```

Leituras complementares do avaliador, feitas depois do bloco do contrato:

```text
[avaliador] jobs e ingressos persistidos
tkt_x9bb7r90tdfh|refunded|declined|2026-12-24 16:56:03.006612+00
tkt_jzchy3s57mwm|cancelled|declined|2026-12-24 16:56:03.0095+00
[avaliador] log do worker para T1 e T2
worker-1  | payment job tkt_x9bb7r90tdfh: applied
worker-1  | payment job tkt_x9bb7r90tdfh: ignored
worker-1  | payment job tkt_jzchy3s57mwm: ignored
worker-1  | payment job tkt_x9bb7r90tdfh: ignored
worker-1  | payment job tkt_jzchy3s57mwm: ignored
```

**Leitura do teste.** `tests/integration/late-gateway.test.ts` cobre os passos da seção 9 da spec: (1) um ingresso levado a `confirmed` por `applyPaymentResult` e outro `pending`, seguidos do cancelamento; (2) reabertura dos dois jobs com `approved` e `declined`; (3) chamada a `processDueJobs`; (4) os dois IDs com `ignored` e jobs novamente processados; (5) status e os seis indicadores sem mudança; (6) controle em evento ativo, que retorna `applied` e leva o ingresso a `confirmed`.

O log do worker real confirma o processamento: `applied` para T1 no pagamento original e, depois do cancelamento, `ignored` para T1 e T2 em cada uma das duas rodadas.

- **Veredito: APROVADO**

## Evidências de X12 a X16

| Critério | Itens do contrato | Testes automatizados no log dos gates (V10) | Resultado |
|---|---|---|---|
| X12 | V11 | 1 de integração e 2 de navegador | comprovado |
| X13 | V12, V17 | 11 de integração e 2 de navegador | comprovado |
| X14 | V13 | 1 de integração e 2 de navegador | comprovado |
| X15 | V14 | 1 de integração e 2 de navegador | comprovado |
| X16 | V15 | 1 de integração e 2 de navegador | comprovado |

Os 2 testes de navegador são os mesmos nos cinco critérios: o cenário E3 com aprovação tardia e com recusa tardia.

## Verificações complementares

```text
[avaliador] consistencia global: eventos cancelados com ingresso vivo ou job aberto
0
[avaliador] numeros de cartao (16 digitos) nos logs: 0
[avaliador] numeros de cartao no banco: 0
[avaliador] niveis de log de erro: 0
[avaliador] HEAD ed6643fbe56cd11a11616e258234586a306c56b8 porcelain=[]
```

Nenhum evento cancelado ficou com ingresso `pending` ou `confirmed`, nem com job aberto. Nenhum número de cartão de 16 dígitos usado na avaliação apareceu nos logs de `app` e `worker` ou no banco. Essas leituras são anteriores à sondagem do V09.

## Limitações e observações

1. **V09 quase não exercita a disputa neste ambiente.** O `poll` anterior ao cancelamento custa cerca de 200 ms, tempo suficiente para a rajada de 30 compras terminar. A lacuna foi coberta pela sondagem complementar e pelos testes `X13 F07-C09` dos gates, que forçam a ordem dos bloqueios. Sugestão para o contrato: cancelar na primeira resposta da rajada, ou usar rajada e lotação maiores.
2. **V10 pode gerar falso alarme.** O `grep -iE 'failed|skipped'` casa com o título de um teste aprovado. É preciso ler a linha, ou filtrar pelos marcadores de falha.
3. **V05 não prova, sozinho, o processamento tardio**, pois o cancelamento encerra os jobs. O próprio contrato registra isso e delega a prova ao V17, que a fornece.
4. **V17 usa `UPDATE` direto no banco** para reabrir os jobs, como o contrato manda: um cenário artificial, que a aplicação não produz sozinha.
5. **Testes de navegador com atraso reduzido.** Nos gates, o Playwright usa `GATEWAY_TEST_DELAY_SCALE=0.1`, só nos contêineres do perfil de teste. Os tempos oficiais desta avaliação vêm do ambiente normal, sem redução.
6. **Aviso do Vitest** sobre a pasta de cache sem permissão de escrita no contêiner: não afeta o resultado.
7. **Ambiente único.** Tudo rodou em uma máquina Linux (WSL2); macOS não foi verificado.

## Encerramento do ambiente

`docker compose down`, sem `-v`, no projeto `catraca_eval_f07`:

```text
 Container catraca_eval_f07-worker-1 Stopping 
 Container catraca_eval_f07-worker-1 Stopped 
 Container catraca_eval_f07-worker-1 Removing 
 Container catraca_eval_f07-worker-1 Removed 
 Container catraca_eval_f07-app-1 Stopping 
 Container catraca_eval_f07-app-1 Stopped 
 Container catraca_eval_f07-app-1 Removing 
 Container catraca_eval_f07-app-1 Removed 
 Container catraca_eval_f07-db-1 Stopping 
 Container catraca_eval_f07-db-1 Stopped 
 Container catraca_eval_f07-db-1 Removing 
 Container catraca_eval_f07-db-1 Removed 
 Network catraca_eval_f07_default Removing 
 Network catraca_eval_f07_default Removed 
rc=0
contêineres restantes do projeto: 0
volume preservado: catraca_eval_f07_dbdata
```

Nenhum recurso de outros projetos foi alterado. O único arquivo criado no repositório é este relatório.

## Resumo

| Item | Cobre | Veredito |
|---|---|---|
| F07-V01 | F07-C01 | APROVADO |
| F07-V02 | F07-C02 | APROVADO |
| F07-V03 | F07-C03 | APROVADO |
| F07-V04 | F07-C04 | APROVADO |
| F07-V05 | F07-C05 | APROVADO |
| F07-V06 | F07-C06 | APROVADO |
| F07-V07 | F07-C07 | APROVADO |
| F07-V08 | F07-C08 | APROVADO |
| F07-V09 | F07-C09 | APROVADO |
| F07-V10 | F07-C10 | APROVADO |
| F07-V11 | X12 | APROVADO |
| F07-V12 | X13 | APROVADO |
| F07-V13 | X14 | APROVADO |
| F07-V14 | X15 | APROVADO |
| F07-V15 | X16 | APROVADO |
| F07-V16 | F07-C01, F07-C04 | APROVADO |
| F07-V17 | F07-C05, X13 | APROVADO |

- **Aprovados:** 17 de 17.
- **Reprovados:** nenhum.
- **Não executados:** nenhum.

## Veredito geral da F07: **APROVADA**

AVALIAÇÃO F07-001 PRODUZIDA
