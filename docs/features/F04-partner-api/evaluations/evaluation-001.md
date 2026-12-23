# F04 — Avaliação independente 001

## Identificação

| Campo | Valor |
|---|---|
| Início da avaliação | 2026-12-23T18:49:49-03:00 |
| Execução dos itens | 2026-12-23T18:51:15-03:00 a 2026-12-23T18:51:41-03:00 |
| Relatório concluído | 2026-12-23T18:53:49-03:00 |
| SHA avaliado | `bf4cfa8d1ec3c44fbb5a40a53fecc38d97d98bcd` |
| Contrato | `docs/features/F04-partner-api/contract.md`, na versão desse SHA |
| Ferramenta | Claude Code 2.1.357 (`claude --version`: `2.1.357 (Claude Code)`) |
| Modelo efetivo | Claude Opus 5.6, identificador `claude-opus-5-6`, conforme informado pelo ambiente da sessão |
| Itens executados | 13 de 13 |
| Veredito geral | **APROVADA** |

O avaliador não participou da implementação e não recebeu conclusões do implementador.

## Reprodução do ambiente

Antes de qualquer execução:

```text
$ git rev-parse HEAD
bf4cfa8d1ec3c44fbb5a40a53fecc38d97d98bcd
$ git status --porcelain
(saída vazia)
```

- **Host:** Linux 5.15.153.1 (WSL2, x86_64), bash 5.2.21, Node.js v26.14.0, curl 8.5.0, Docker 29.5.3 e Docker Compose v5.1.4.
- **Variáveis:** `COMPOSE_PROJECT_NAME=catraca_eval_f04`, `APP_PORT=3104` e `BASE_URL=http://localhost:3104`. `GATEWAY_TEST_DELAY_SCALE` e `NODE_ENV` estavam ausentes do ambiente do host.
- **Contêineres:** `app` e `worker` rodaram com `NODE_ENV=production` e sem `GATEWAY_TEST_DELAY_SCALE`. Os tempos do gateway são os reais.
- **Banco:** não havia volume nem contêiner de `catraca_eval_f04` antes da subida. `down -v` não foi usado.
- **Chave:** `PARTNER_KEY` é a chave de demonstração do README.
- **Execução:** a preparação e os treze blocos foram extraídos literalmente do contrato para arquivos temporários fora do repositório. Um único processo bash os carregou com `source`, na ordem do contrato, com a saída (stdout e stderr) gravada em um log por item.

Subida com `npm run up`, código `0`:

```text
GET http://127.0.0.1:3104/health -> 200 {"status":"ok"}
Catraca is ready at http://localhost:3104
```

Preparação dos dados: a verificação do relógio monotônico não imprimiu `FALHA`, e os dois logins responderam `303`. Sufixo da execução: `RUN=1798062675-6426`.

```text
303
303
```

### Tentativa anterior interrompida

Uma primeira execução (`RUN=1798062623-5946`, iniciada às 18:50:23) foi perdida por erro do executor do avaliador, não do projeto: ele guardava o diretório de logs em uma variável `D`, nome que o bloco do V02 também usa. V01 e V02 rodaram, com os mesmos resultados relatados abaixo; de V03 em diante nada foi executado. O executor foi corrigido e **os treze itens foram executados de novo**, com nova preparação e novo `RUN`, sobre o mesmo banco. As evidências abaixo são todas dessa segunda execução.

## Itens

Nos itens que publicam um evento, a primeira linha `303` é a resposta da publicação, que o contrato não cita nos resultados esperados. Os logs estão completos.

### F04-V01 — Autenticação nas três rotas, com os cinco casos de chave

- **Cobre:** F04-C01
- **Execução:** 2026-12-23T18:51:17-03:00 a 2026-12-23T18:51:17-03:00
- **Resultado esperado:** quinze linhas `{"error":"unauthorized"} 401` (três rotas vezes cinco casos); `200` com a chave correta; README contém a chave.
- **Resultado observado:** quinze linhas `{"error":"unauthorized"} 401`, inclusive no POST com JSON inválido e ID inexistente; `200` com a chave correta; a chave aparece em `1` linha do README.
- **Veredito:** **aprovado**

Comandos executados:

```bash
same="${PARTNER_KEY%?}#"
shorter="${PARTNER_KEY%?}"
longer="${PARTNER_KEY}x"
call() { curl -s -w ' %{http_code}\n' "$@" "$BASE_URL/api/partner/events"
  curl -s -w ' %{http_code}\n' "$@" -X POST -H 'Content-Type: application/json' -d '{' "$BASE_URL/api/partner/events/nope/purchases"
  curl -s -w ' %{http_code}\n' "$@" "$BASE_URL/api/partner/tickets/nope"; }
echo absent; call
echo empty; call -H 'X-Api-Key;'
echo shorter; call -H "X-Api-Key: $shorter"
echo longer; call -H "X-Api-Key: $longer"
echo samesize; call -H "X-Api-Key: $same"
curl -s -o /dev/null -w '%{http_code}\n' -H "X-Api-Key: $PARTNER_KEY" "$BASE_URL/api/partner/events"
grep -c "$PARTNER_KEY" README.md
```

Evidência:

```text
absent
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
empty
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
shorter
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
longer
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
samesize
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
{"error":"unauthorized"} 401
200
1
```

### F04-V02 — Formato da listagem

- **Cobre:** F04-C02
- **Execução:** 2026-12-23T18:51:17-03:00 a 2026-12-23T18:51:17-03:00
- **Resultado esperado:** objeto com `id` = `$E`, `name` `V02-...`, `startsAt` `2030-12-01T20:00:00-03:00`, `priceCents` `10000` e `availableSeats` `2`; para o rascunho, `null`.
- **Resultado observado:** publicação `303`; objeto com exatamente os cinco campos e valores esperados (`$E` = `evt_hh7sb2op3cq6`); `null` para o rascunho.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event "V02-$RUN" 2 "100,00"); publish "$E"; D=$(new_event "V02D-$RUN" 2 10)
item "$E"; item "$D"
```

Evidência:

```text
303
{"id":"evt_hh7sb2op3cq6","name":"V02-1798062675-6426","startsAt":"2030-12-01T20:00:00-03:00","priceCents":10000,"availableSeats":2}
null
```

### F04-V03 — Compra aceita, pendente e com vaga reservada

- **Cobre:** F04-C03
- **Execução:** 2026-12-23T18:51:17-03:00 a 2026-12-23T18:51:17-03:00
- **Resultado esperado:** `202` com `ticketId` (texto), `code` e `"status":"pending"`, em tempo muito menor que 30 s; `availableSeats` `1`; `pending|t`.
- **Resultado observado:** publicação `303`; `202` em 0,006500 s, com `ticketId` texto, `code` e `pending`; `availableSeats` caiu de 2 para `1`; `pending|t` (pagamento ainda não processado).
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event "V03-$RUN" 2 10); publish "$E"
curl -s -w '\n%{http_code} %{time_total}\n' -X POST "$BASE_URL/api/partner/events/$E/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"v03-$RUN@example.com\",\"cardNumber\":\"$(card 0003)\"}"
item "$E"
db "SELECT t.status, j.processed_at IS NULL FROM tickets t JOIN payment_jobs j ON j.ticket_id=t.id WHERE t.event_id='$E'"
```

Evidência:

```text
303
{"ticketId":"tkt_4gd97mzoujqz","code":"VBQ63J5R","status":"pending"}
202 0.006500
{"id":"evt_6bjifvm1g10l","name":"V03-1798062675-6426","startsAt":"2030-12-01T20:00:00-03:00","priceCents":1000,"availableSeats":1}
pending|t
```

### F04-V04 — Resultado do gateway no canal da API

- **Cobre:** F04-C04
- **Execução:** 2026-12-23T18:51:17-03:00 a 2026-12-23T18:51:21-03:00
- **Resultado esperado:** `confirmed|ms` e `declined|ms`, ambos com 2000 ≤ ms ≤ 5000; consultas com os mesmos status; `availableSeats` `1`; nenhum `TIMEOUT`.
- **Resultado observado:** publicação `303`; `confirmed` em 3034,803 ms e `declined` em 4027,085 ms; as consultas `200` trazem os mesmos status; `availableSeats` `1` (a vaga do recusado voltou); nenhum `TIMEOUT`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event "V04-$RUN" 2 10); publish "$E"
T1=$(api_buy "$E" "a-$RUN@example.com" 0001 | jget ticketId); T2=$(api_buy "$E" "b-$RUN@example.com" 0002 | jget ticketId)
settle "$T1" 8 2000 5000; settle "$T2" 8 2000 5000
ticket "$T1"; ticket "$T2"; item "$E"
```

Evidência:

```text
303
confirmed|3034.803
declined|4027.085
{"ticketId":"tkt_bad6kf3f3m89","code":"Q3AVKGBL","eventId":"evt_f37r5lhz9ait","status":"confirmed","checkedIn":false}
200
{"ticketId":"tkt_2e7hw5lth40c","code":"73APHKJA","eventId":"evt_f37r5lhz9ait","status":"declined","checkedIn":false}
200
{"id":"evt_f37r5lhz9ait","name":"V04-1798062675-6426","startsAt":"2030-12-01T20:00:00-03:00","priceCents":1000,"availableSeats":1}
```

### F04-V05 — Consulta de ingresso

- **Cobre:** F04-C05
- **Execução:** 2026-12-23T18:51:21-03:00 a 2026-12-23T18:51:26-03:00
- **Resultado esperado:** `200` com exatamente `ticketId`, `code`, `eventId` (= `$E`), `status` e `checkedIn:false`; `{"error":"ticket_not_found"}` com `404`.
- **Resultado observado:** publicação `303`; `200` com exatamente os cinco campos, `eventId` igual ao `$E` impresso e `checkedIn:false`; ID inexistente com `404` `ticket_not_found`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event "V05-$RUN" 1 10); publish "$E"
T=$(api_buy "$E" "a-$RUN@example.com" 0001 | jget ticketId); settle "$T" 10
echo "$E"; ticket "$T"; ticket tkt_inexistente
```

Evidência:

```text
303
confirmed|3962.740
evt_81amycmzqi5j
{"ticketId":"tkt_b13xr4inndng","code":"RX9XDJU7","eventId":"evt_81amycmzqi5j","status":"confirmed","checkedIn":false}
200
{"error":"ticket_not_found"}
404
```

### F04-V06 — Corpo inválido tem precedência

- **Cobre:** F04-C06
- **Execução:** 2026-12-23T18:51:26-03:00 a 2026-12-23T18:51:26-03:00
- **Resultado esperado:** primeira compra `202`; doze respostas `422` `{"error":"invalid_request"}` (evento esgotado e inexistente); contagem `1`.
- **Resultado observado:** publicação `303`; primeira compra `202`; doze `422` `{"error":"invalid_request"}` (seis por evento); contagem `1`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event "V06-$RUN" 1 10); publish "$E"; api_buy "$E" "x-$RUN@example.com" 0001
for id in "$E" evt_inexistente; do
  post $id '{'
  post $id '[]'
  post $id "{\"cardNumber\":\"$(card 0001)\"}"
  post $id '{"buyerEmail":"a@example.com"}'
  post $id "{\"buyerEmail\":\"mal\",\"cardNumber\":\"$(card 0001)\"}"
  post $id '{"buyerEmail":"a@example.com","cardNumber":"123"}'
done
db "SELECT count(*) FROM tickets WHERE event_id='$E'"
```

Evidência:

```text
303
{"ticketId":"tkt_b9cqs4r8xpvs","code":"FMLVUG6S","status":"pending"}
202
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
{"error":"invalid_request"}
422
1
```

### F04-V07 — Evento indisponível

- **Cobre:** F04-C07
- **Execução:** 2026-12-23T18:51:26-03:00 a 2026-12-23T18:51:26-03:00
- **Resultado esperado:** dois `404` `{"error":"event_not_available"}`.
- **Resultado observado:** dois `404` `{"error":"event_not_available"}` (rascunho e inexistente).
- **Veredito:** **aprovado**

Comandos executados:

```bash
D=$(new_event "V07-$RUN" 1 10)
api_buy "$D" "a-$RUN@example.com" 0001; api_buy evt_inexistente "a-$RUN@example.com" 0001
```

Evidência:

```text
{"error":"event_not_available"}
404
{"error":"event_not_available"}
404
```

### F04-V08 — Sem vaga

- **Cobre:** F04-C08
- **Execução:** 2026-12-23T18:51:26-03:00 a 2026-12-23T18:51:26-03:00
- **Resultado esperado:** `202` e depois `409` `{"error":"sold_out"}`.
- **Resultado observado:** publicação `303`; `202` e depois `409` `{"error":"sold_out"}`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event "V08-$RUN" 1 10); publish "$E"
api_buy "$E" "a-$RUN@example.com" 0001; api_buy "$E" "b-$RUN@example.com" 0001
```

Evidência:

```text
303
{"ticketId":"tkt_59kmxw07we7k","code":"BLVAXQ85","status":"pending"}
202
{"error":"sold_out"}
409
```

### F04-V09 — Duas rajadas do passo 15

- **Cobre:** F04-C09
- **Execução:** 2026-12-23T18:51:26-03:00 a 2026-12-23T18:51:35-03:00
- **Resultado esperado:** em cada rodada, 5 `202` e 25 `409`; `ok: 5` em no máximo 10000 ms após a rajada; `confirmed|5`; máximo de `processed_at - created_at` seguido de `|t` (≤ 10000 ms); nenhum `TIMEOUT`.
- **Resultado observado:** conforme a tabela abaixo; nenhum `TIMEOUT` e nenhum código HTTP além de `202` e `409`.
- **Veredito:** **aprovado**

| Rodada | `202` | `409` | `poll` após a rajada | Maior `processed_at - created_at` | Estado final |
|---|---|---|---|---|---|
| E4 | 5 | 25 | 4406 ms | 4189,236 ms | `confirmed\|5` |
| E5 | 5 | 25 | 3423 ms | 3233,629 ms | `confirmed\|5` |

Comandos executados:

```bash
C=$(card 0001)
for r in E4 E5; do
  E=$(new_event "$r-$RUN" 5 "10,00"); publish "$E"
  seq 30 | xargs -P 30 -I{} curl --connect-timeout 2 --max-time 10 -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE_URL/api/partner/events/$E/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"carga{}-$RUN@example.com\",\"cardNumber\":\"$C\"}" | sort | uniq -c
  poll "SELECT count(*) FROM tickets WHERE event_id='$E' AND status='confirmed'" 5 10; states "$E"
  db "SELECT (max(extract(epoch FROM j.processed_at - t.created_at))*1000)::numeric(14,3), max(j.processed_at - t.created_at) <= interval '10 s' FROM tickets t JOIN payment_jobs j ON j.ticket_id=t.id WHERE t.event_id='$E'"
done
```

Evidência:

```text
303
      5 202
     25 409
ok: 5 em 4406ms (limite 10000ms)
confirmed|5
4189.236|t
303
      5 202
     25 409
ok: 5 em 3423ms (limite 10000ms)
confirmed|5
3233.629|t
```

### F04-V10 — Venda da API não se vincula a conta

- **Cobre:** F04-C10
- **Execução:** 2026-12-23T18:51:35-03:00 a 2026-12-23T18:51:35-03:00
- **Resultado esperado:** `200` e `0`.
- **Resultado observado:** publicação `303`; "Meus ingressos" `200`; `0` ocorrências do código `VQYTN5PL` e do evento `evt_zt2zh1l36x44`.
- **Veredito:** **aprovado**

Código da compra (o bloco do contrato não o imprime): `VQYTN5PL`, lido da variável `CODE` logo após o item.

Comandos executados:

```bash
E=$(new_event "V10-$RUN" 1 10); publish "$E"
CODE=$(api_buy "$E" participant@catraca.test 0001 | jget code)
web p /my-tickets; grep -c -e "$CODE" -e "$E" "$WORK/body.html"
```

Evidência:

```text
303
200
0
```

### F04-V11 — Vendas da API contam na lotação e guardam o preço

- **Cobre:** F04-C11
- **Execução:** 2026-12-23T18:51:35-03:00 a 2026-12-23T18:51:35-03:00
- **Resultado esperado:** dois `202`; `409`; `303`; `priceCents` `15000` e `availableSeats` `1`; ingressos com `10000`.
- **Resultado observado:** publicação `303`; dois `202`; redução para 1 recusada com `409`; edição do preço `303`; listagem com `15000` e `1` vaga; os dois ingressos com `10000`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event "V11-$RUN" 3 "100,00"); publish "$E"
api_buy "$E" "a-$RUN@example.com" 0001; api_buy "$E" "b-$RUN@example.com" 0001
edit "$E" "V11-$RUN" 1 "100,00"
edit "$E" "V11-$RUN" 3 "150,00"; item "$E"
db "SELECT price_cents FROM tickets WHERE event_id='$E'"
```

Evidência:

```text
303
{"ticketId":"tkt_eibic6iby18d","code":"X6TRTCRB","status":"pending"}
202
{"ticketId":"tkt_4ahslkiqqlas","code":"VVMB9UM3","status":"pending"}
202
409
303
{"id":"evt_gpw5z0a9tj3d","name":"V11-1798062675-6426","startsAt":"2030-12-01T20:00:00-03:00","priceCents":15000,"availableSeats":1}
10000
10000
```

### F04-V12 — Eventos de F02 na API

- **Cobre:** X04
- **Execução:** 2026-12-23T18:51:35-03:00 a 2026-12-23T18:51:35-03:00
- **Resultado esperado:** `null`; depois `priceCents` `1234` e `availableSeats` `4`; depois `6`.
- **Resultado observado:** `null` no rascunho; publicação `303`; `1234` e `4`; edição `303`; `1234` e `6`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event "X04-$RUN" 4 "12,34"); item "$E"; publish "$E"; item "$E"
edit "$E" "X04-$RUN" 6 "12,34"; item "$E"
```

Evidência:

```text
null
303
{"id":"evt_709o8v3isb11","name":"X04-1798062675-6426","startsAt":"2030-12-01T20:00:00-03:00","priceCents":1234,"availableSeats":4}
303
{"id":"evt_709o8v3isb11","name":"X04-1798062675-6426","startsAt":"2030-12-01T20:00:00-03:00","priceCents":1234,"availableSeats":6}
```

### F04-V13 — Disputa da última vaga e consulta de compra web

- **Cobre:** X05
- **Execução:** 2026-12-23T18:51:35-03:00 a 2026-12-23T18:51:41-03:00
- **Resultado esperado:** em cada rodada exatamente uma venda (web `303` com API `409`, ou web `409` com API `202`) e contagem `1`; script com saída `0` e um ID; `confirmed|ms` com 2000 ≤ ms ≤ 5000; consulta `200` com o mesmo `code`, `eventId` = `$E`, `confirmed`; as duas chamadas inválidas saem com código diferente de `0` sem imprimir ID; nenhum `TIMEOUT`.
- **Resultado observado:** uma única venda em cada uma das cinco rodadas (tabela abaixo), contagem sempre `1`; script com saída `0` e o ID `tkt_qgh9u276ks4q`; `confirmed` em 3948,769 ms; consulta `200` com o mesmo `code` (`68755XGG`), `eventId` = `$E` (`evt_er0ryhgzv9j6`) e `confirmed`; código inexistente com saída `1` e argumento inválido com saída `2`, só com mensagens de erro e sem ID.
- **Veredito:** **aprovado**

| Rodada | Web | API | Vencedor | Ingressos |
|---|---|---|---|---|
| 1 | `409` | `202` | API | 1 |
| 2 | `303` | `409` `sold_out` | web | 1 |
| 3 | `409` | `202` | API | 1 |
| 4 | `409` | `202` | API | 1 |
| 5 | `409` | `202` | API | 1 |

Códigos de saída do script: `0` (código existente), `1` (`ZZZZZZZZ`, inexistente) e `2` (`x' OR 1=1`, uso inválido).

Comandos executados:

```bash
for i in 1 2 3 4 5; do
  E=$(new_event "X05-$i-$RUN" 1 10); publish "$E"
  curl -s -o /dev/null -w 'web %{http_code}\n' -b "$WORK/p.jar" --data-urlencode "cardNumber=$(card 0001)" "$BASE_URL/events/$E/purchases" > "$WORK/w.txt" &
  api_buy "$E" "x05-$i-$RUN@example.com" 0001 > "$WORK/x.txt" &
  wait; cat "$WORK/w.txt" "$WORK/x.txt"; db "SELECT count(*) FROM tickets WHERE event_id='$E'"
done
E=$(new_event "X05Q-$RUN" 1 10); publish "$E"
web p "/events/$E/purchases" --data-urlencode "cardNumber=$(card 0001)"
web p /my-tickets
CODE=$(grep -o "<tr data-testid=\"ticket\" data-event-id=\"$E\"[^>]*>" "$WORK/body.html" | sed -n 's/.*data-code="\([A-Z2-9]*\)".*/\1/p')
ID=$(limit 10 sh scripts/ticket-id-by-code.sh "$CODE"); echo "$? $ID $CODE"
settle "$ID" 10 2000 5000; ticket "$ID"
limit 10 sh scripts/ticket-id-by-code.sh ZZZZZZZZ; echo $?
limit 10 sh scripts/ticket-id-by-code.sh "x' OR 1=1"; echo $?
```

Evidência:

```text
303
web 409
{"ticketId":"tkt_128i2exkybou","code":"UYNFYH6K","status":"pending"}
202
1
303
web 303
{"error":"sold_out"}
409
1
303
web 409
{"ticketId":"tkt_7p531thqk8ma","code":"BXLHQZBM","status":"pending"}
202
1
303
web 409
{"ticketId":"tkt_belbxb0a6iq8","code":"TUBA4CLX","status":"pending"}
202
1
303
web 409
{"ticketId":"tkt_lmaj1fnd2p7f","code":"ZFX7Y8F6","status":"pending"}
202
1
303
303
200
0 tkt_qgh9u276ks4q 68755XGG
confirmed|3948.769
{"ticketId":"tkt_qgh9u276ks4q","code":"68755XGG","eventId":"evt_er0ryhgzv9j6","status":"confirmed","checkedIn":false}
200
ticket-id-by-code: no ticket has this code
1
usage: scripts/ticket-id-by-code.sh <code of 8 characters>
2
```

## X04 e X05

O contrato trata os dois critérios como itens próprios:

- **X04 (F02 → F04):** coberto por F04-V12, **aprovado**. Rascunho ausente da API; publicado listado com preço em centavos e vagas corretas, também depois da edição da lotação.
- **X05 (F03 → F04):** coberto por F04-V13, **aprovado**. Vitrine e API disputaram a última vaga em cinco rodadas com uma só venda em cada. O ingresso comprado na vitrine foi consultado pela API com o ID obtido por `scripts/ticket-id-by-code.sh`.

## Evidência complementar

Consultas só de leitura, feitas depois dos itens e fora do contrato. Não substituem nenhum item.

Ingressos da execução, com as colunas evento, canal, `participant_id` nulo, `buyer_email` preenchido, status e quantidade:

```text
E4-1798062675-6426|partner|t|t|confirmed|5
E5-1798062675-6426|partner|t|t|confirmed|5
V03-1798062675-6426|partner|t|t|confirmed|1
V04-1798062675-6426|partner|t|t|confirmed|1
V04-1798062675-6426|partner|t|t|declined|1
V05-1798062675-6426|partner|t|t|confirmed|1
V06-1798062675-6426|partner|t|t|confirmed|1
V08-1798062675-6426|partner|t|t|confirmed|1
V10-1798062675-6426|partner|t|t|confirmed|1
V11-1798062675-6426|partner|t|t|confirmed|2
X05-1-1798062675-6426|partner|t|t|confirmed|1
X05-2-1798062675-6426|web|f|f|confirmed|1
X05-3-1798062675-6426|partner|t|t|confirmed|1
X05-4-1798062675-6426|partner|t|t|confirmed|1
X05-5-1798062675-6426|partner|t|t|confirmed|1
X05Q-1798062675-6426|web|f|f|confirmed|1
```

- **Vínculo com conta:** todas as vendas da API têm `participant_id` nulo, inclusive a do V10, feita com o e-mail de um participante existente.
- **Lotação:** a busca por eventos com mais ingressos `pending` ou `confirmed` que a lotação não retornou nenhuma linha.
- **V03:** o pagamento foi confirmado depois, em 34766,967 ms, dentro da faixa de 30 a 40 s do cartão de final `0003`. A resposta `202` não esperou o gateway.
- **Logs de `app` e `worker`** (409 linhas): `0` linhas com número de cartão de teste, `0` com a chave de parceiro, `0` respostas 5xx e `0` registros de nível de erro.

## Limitações e observações

Nenhuma delas alterou o veredito de um item.

**Sobre o contrato e a cobertura**

1. **V13 não controla quem chega primeiro.** A API venceu quatro rodadas e a web, uma. Os dois desfechos apareceram, mas a sobreposição real das duas requisições não é medida.
2. **V05 e V13 só observam `checkedIn:false`.** O valor `true` depende da F05 e não é exercitado neste contrato.
3. **V06 cobre seis formas de corpo inválido.** `Content-Type` diferente de JSON, corpo vazio, corpo grande demais e e-mail acima de 254 caracteres, citados na seção 5 da spec, não são exercitados.
4. **V07 cobre rascunho e inexistente.** Evento cancelado depende da F07.
5. **V02 não verifica a ordenação por início,** prevista na seção 2 da spec.
6. **V10 não imprime o código da compra,** embora o peça como evidência. O valor foi lido da variável do shell.

**Sobre a documentação**

7. **README desatualizado.** A tabela de endereços ainda diz que as rotas `/api/partner/...` estão "ainda não implementadas" (linha 39), mas elas respondem conforme o contrato. Nada foi alterado.

**Sobre o ambiente**

8. **Plataforma única.** A avaliação ocorreu só em Linux (WSL2); o macOS não foi testado.
9. **Gates não executados.** `npm run gates` não faz parte dos treze itens, e este relatório não afirma nada sobre a suíte automatizada.

## Encerramento do ambiente

`docker compose down` no projeto `catraca_eval_f04`, sem `-v`, código `0`. O volume `catraca_eval_f04_dbdata` foi preservado, e nenhum recurso de outro projeto foi removido.

```text
 Container catraca_eval_f04-worker-1 Stopping 
 Container catraca_eval_f04-worker-1 Stopped 
 Container catraca_eval_f04-worker-1 Removing 
 Container catraca_eval_f04-worker-1 Removed 
 Container catraca_eval_f04-app-1 Stopping 
 Container catraca_eval_f04-app-1 Stopped 
 Container catraca_eval_f04-app-1 Removing 
 Container catraca_eval_f04-app-1 Removed 
 Container catraca_eval_f04-db-1 Stopping 
 Container catraca_eval_f04-db-1 Stopped 
 Container catraca_eval_f04-db-1 Removing 
 Container catraca_eval_f04-db-1 Removed 
 Network catraca_eval_f04_default Removing 
 Network catraca_eval_f04_default Removed
```

## Resumo

- **Aprovados (13):** F04-V01, F04-V02, F04-V03, F04-V04, F04-V05, F04-V06, F04-V07, F04-V08, F04-V09, F04-V10, F04-V11, F04-V12 (X04) e F04-V13 (X05).
- **Reprovados (0):** nenhum.
- **Não executados (0):** nenhum.

**Veredito geral da F04: APROVADA**, no SHA `bf4cfa8d1ec3c44fbb5a40a53fecc38d97d98bcd`.
