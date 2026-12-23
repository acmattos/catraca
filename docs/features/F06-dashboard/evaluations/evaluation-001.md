# F06 — Avaliação independente 001

## Identificação

| Campo | Valor |
|---|---|
| Início da avaliação | 2026-12-23 20:07:59 -0300 |
| Execução dos itens | 2026-12-23 20:08:59 a 20:11:36 -0300 (preparação, V01 a V11 e leituras complementares) |
| Conclusão (relatório gerado) | 2026-12-23 20:12:26 -0300 |
| SHA avaliado (`git rev-parse HEAD`) | `178454446dcddaebca3739a918275b3d4a28a5f4` (HEAD destacado) |
| `git status --porcelain` | vazio no início e depois da execução dos itens |
| Ferramenta | Claude Code 2.1.357 (`claude --version`) |
| Modelo efetivo | Opus 5.6, ID `claude-opus-5-6` (conforme informado pelo ambiente da sessão) |
| Contrato | `docs/features/F06-dashboard/contract.md` |
| `RUN` | `1798067339-94639` |

O avaliador não implementou nada e não recebeu conclusões do implementador. Antes de executar os itens, leu `AGENTS.md`, o contrato, a spec da F06 e o código em `src/features/dashboard/`. Os vereditos se baseiam só no comportamento observado.

## Reprodução do ambiente

- Linux (WSL2), bash 5.2.21, Node.js v26.14.0, Docker 29.5.3, Docker Compose v5.1.4.
- `export COMPOSE_PROJECT_NAME=catraca_eval_f06 APP_PORT=3106 BASE_URL=http://localhost:3106`, com `GATEWAY_TEST_DELAY_SCALE` e `NODE_ENV` removidas do ambiente.
- Porta 3106 livre e volume `catraca_eval_f06_dbdata` inexistente antes da subida: banco vazio, sem necessidade de `down -v`.
- `npm run up` com código 0 (20:08:20 a 20:08:27 -0300). Final da saída:

```text
GET http://127.0.0.1:3106/health -> 200 {"status":"ok"}
Catraca is ready at http://localhost:3106
```

- Dentro dos contêineres `app` e `worker`: `NODE_ENV=production` e nenhuma variável `GATEWAY*`. Os atrasos do gateway são os reais.
- A preparação e os onze itens rodaram em sequência, em um único processo bash. Os blocos foram extraídos do contrato sem alteração e carregados com `source` por um script fora do repositório, que só acrescentou marcas de horário e as linhas iniciadas por `[avaliador]`.
- Preparação: três logins com `303` e nenhuma mensagem de `FALHA` do relógio monotônico:

```text
### PREPARACAO 2026-12-23 20:08:59.253 -0300
303
303
303
[avaliador] RUN=1798067339-94639
```

Nas evidências, o primeiro `303` de cada item é, em geral, a publicação do evento. `panel` imprime `confirmed`, `pending`, `checkins`, `available`, `revenue` e `refunded`.

## Itens

### F06-V01 — Seis indicadores em evento sem vendas

- **Cobre:** F06-C01
- **Início / fim:** 2026-12-23 20:09:00.448 -0300 / 2026-12-23 20:09:00.485 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V01-$RUN" 7 10); publish "$E"; panel "$E"
web a "/organizer/events/$E"; grep -c -e 'Confirmados' -e 'Pendentes' -e 'Check-ins' -e 'Vagas disponíveis' -e 'Receita' -e 'Estornados' "$WORK/body.html"
```

- **Resultado esperado:** `0`, `0`, `0`, `7`, `R$ 0,00`, `0`; os seis rótulos presentes.
- **Resultado observado:** os seis valores iguais aos esperados; página `200`; 6 linhas com rótulos. Como `grep -c` conta linhas, cada rótulo foi conferido também em separado: um `<dt>` de cada.
- **Evidência (saída real):**

```text
303
confirmed=0
pending=0
checkins=0
available=7
revenue=R$ 0,00
refunded=0
200
6
```

- **Veredito: APROVADO**

### F06-V02 — Contagem por status

- **Cobre:** F06-C02
- **Início / fim:** 2026-12-23 20:09:00.491 -0300 / 2026-12-23 20:09:08.610 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V02-$RUN" 5 "10,00"); publish "$E"
buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
T=$(api_buy "$E" "a-$RUN@example.com" 0002 | jget ticketId); settle "$T" 10
api_buy "$E" "b-$RUN@example.com" 0003
checkin "$E" "$C"; panel "$E"
```

- **Resultado esperado:** `Entrada liberada`; `1`, `1`, `1`, `3`, `R$ 10,00`, `0`; sem `TIMEOUT`.
- **Resultado observado:** igual ao esperado. Confirmação vista em 3444 ms; recusa (final 0002) em 4102,797 ms. O recusado não entrou em nenhum indicador.
- **Evidência (saída real):**

```text
303
303
ok: confirmed em 3444ms (limite 10000ms)
declined|4102.797
{"ticketId":"tkt_cb9gsrc2y2ov","code":"R8QAX6Y9","status":"pending"}
202
Entrada liberada
confirmed=1
pending=1
checkins=1
available=3
revenue=R$ 10,00
refunded=0
```

- **Veredito: APROVADO**

### F06-V03 — Cenário E1

- **Cobre:** F06-C03
- **Início / fim:** 2026-12-23 20:09:08.611 -0300 / 2026-12-23 20:09:51.700 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
make_e1 v03
panel "$E1"
```

- **Resultado esperado:** `303`; `303`; `202`; `409`; T2 `declined`; `202`; redução `409`; alteração `303`; `202`; `settle` sem `TIMEOUT`; painel `3`, `0`, `0`, `0`, `R$ 350,00`, `0`.
- **Resultado observado:** sequência igual à esperada (com o `200` da consulta de T2). T2 recusado em 35112,127 ms; T3 confirmado em 2648,482 ms; T4 em 4105,418 ms. Receita de R$ 350,00 = 100 + 100 + 150, pelo preço pago.
- **Evidência (saída real):**

```text
303
303
{"ticketId":"tkt_5botv2x6rtuz","code":"A3MMXY7J","status":"pending"}
202
{"error":"sold_out"}
409
declined|35112.127
{"ticketId":"tkt_5botv2x6rtuz","code":"A3MMXY7J","eventId":"evt_rybj9bmjqavs","status":"declined","checkedIn":false}
200
{"ticketId":"tkt_4d53f9clyrn5","code":"PZH4YP39","status":"pending"}
202
confirmed|2648.482
409
303
{"ticketId":"tkt_fq9d3xxaailf","code":"EY2CPCPF","status":"pending"}
202
confirmed|4105.418
confirmed=3
pending=0
checkins=0
available=0
revenue=R$ 350,00
refunded=0
```

- **Veredito: APROVADO**

### F06-V04 — Entradas em E1

- **Cobre:** F06-C04
- **Início / fim:** 2026-12-23 20:09:51.701 -0300 / 2026-12-23 20:10:29.676 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
make_e1 v04
checkin "$E1" "$C1"; panel "$E1"
checkin "$E1" "$C1"; checkin "$E1" "$C2"; checkin "$E1" ZZZZZZZZ; panel "$E1"
```

- **Resultado esperado:** `Entrada liberada`, checkins `1`; depois `Ingresso já utilizado`, `Ingresso não confirmado`, `Ingresso inválido para este evento` e painel idêntico (`3`, `0`, `1`, `0`, `R$ 350,00`, `0`).
- **Resultado observado:** as quatro mensagens e os dois painéis iguais aos esperados; as três tentativas rejeitadas não alteraram nenhum indicador. T2 recusado em 30699,460 ms; T3 e T4 confirmados em 2778,254 ms e 3167,652 ms.
- **Evidência (saída real):**

```text
303
303
{"ticketId":"tkt_6jx5rjwd7h9b","code":"L9PS3QXQ","status":"pending"}
202
{"error":"sold_out"}
409
declined|30699.460
{"ticketId":"tkt_6jx5rjwd7h9b","code":"L9PS3QXQ","eventId":"evt_bgwlcrws3o98","status":"declined","checkedIn":false}
200
{"ticketId":"tkt_fxiqsip0o4mh","code":"242HL9S7","status":"pending"}
202
confirmed|2778.254
409
303
{"ticketId":"tkt_cq6ptklbshgy","code":"VKFJHXJ5","status":"pending"}
202
confirmed|3167.652
Entrada liberada
confirmed=3
pending=0
checkins=1
available=0
revenue=R$ 350,00
refunded=0
Ingresso já utilizado
Ingresso não confirmado
Ingresso inválido para este evento
confirmed=3
pending=0
checkins=1
available=0
revenue=R$ 350,00
refunded=0
```

- **Veredito: APROVADO**

### F06-V05 — Rajadas do passo 15 no painel

- **Cobre:** F06-C05
- **Início / fim:** 2026-12-23 20:10:29.677 -0300 / 2026-12-23 20:10:37.943 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
C=$(card 0001)
for r in E4 E5; do
  E=$(new_event "$r-$RUN" 5 "10,00"); publish "$E"
  seq 30 | xargs -P 30 -I{} curl --connect-timeout 2 --max-time 10 -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE_URL/api/partner/events/$E/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"carga{}-$RUN@example.com\",\"cardNumber\":\"$C\"}" | sort | uniq -c
  panel_wait "$E" 'confirmed=5 *available=0 *' 10
  panel "$E"
done
```

- **Resultado esperado:** em cada rodada, 5 `202` e 25 `409`; `ok` em até 10000 ms do fim da rajada; confirmed `5`, available `0`, revenue `R$ 50,00`.
- **Resultado observado:** E4: 5 `202`, 25 `409`, painel correto em 4237 ms. E5: 5 `202`, 25 `409`, painel correto em 3680 ms. As duas dentro do prazo. O banco confirma exatamente 5 ingressos em cada evento (ver leituras complementares). O ID impresso é o de E5.
- **Evidência (saída real):**

```text
303
      5 202
     25 409
ok: confirmed=5 pending=0 checkins=0 available=0 revenue=R$ 50,00 refunded=0  em 4237ms (limite 10000ms)
confirmed=5
pending=0
checkins=0
available=0
revenue=R$ 50,00
refunded=0
303
      5 202
     25 409
ok: confirmed=5 pending=0 checkins=0 available=0 revenue=R$ 50,00 refunded=0  em 3680ms (limite 10000ms)
confirmed=5
pending=0
checkins=0
available=0
revenue=R$ 50,00
refunded=0
```

- **Veredito: APROVADO**

### F06-V06 — Terceiros não veem indicadores

- **Cobre:** F06-C06
- **Início / fim:** 2026-12-23 20:10:37.944 -0300 / 2026-12-23 20:10:37.979 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "V06-$RUN" 3 10); publish "$E"
for who in b p anon; do web $who "/organizer/events/$E"; grep -c -e 'data-metric' -e "V06-$RUN" "$WORK/body.html"; done
```

- **Resultado esperado:** `404` (organizador B), `403` (participante), `303` (anônimo), todos com `0`.
- **Resultado observado:** `404`, `403` e `303`, todos com `0` ocorrências de `data-metric` e do nome do evento. O primeiro `303` é a publicação.
- **Evidência (saída real):**

```text
303
404
0
403
0
303
0
```

- **Veredito: APROVADO**

### F06-V07 — Somente o evento autorizado e a nova lotação

- **Cobre:** X08
- **Início / fim:** 2026-12-23 20:10:37.980 -0300 / 2026-12-23 20:10:42.103 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X08-$RUN" 2 10); publish "$E"; O=$(new_event "X08o-$RUN" 4 10); publish "$O"
T=$(api_buy "$O" "o-$RUN@example.com" 0001 | jget ticketId); settle "$T" 10; panel "$E"
edit "$E" "X08-$RUN" 9 10; panel "$E"
web b "/organizer/events/$E"; grep -c 'data-metric' "$WORK/body.html"
```

- **Resultado esperado:** E com zeros e available `2`; depois available `9`; B recebe `404` e `0`.
- **Resultado observado:** a venda confirmada no outro evento (3651,502 ms) não apareceu em E; após a edição (`303`), available passou de `2` a `9`; B recebeu `404` e `0`.
- **Evidência (saída real):**

```text
303
303
confirmed|3651.502
confirmed=0
pending=0
checkins=0
available=2
revenue=R$ 0,00
refunded=0
303
confirmed=0
pending=0
checkins=0
available=9
revenue=R$ 0,00
refunded=0
404
0
```

- **Veredito: APROVADO**

### F06-V08 — Recusa libera e receita é histórica

- **Cobre:** X09
- **Início / fim:** 2026-12-23 20:10:42.104 -0300 / 2026-12-23 20:11:23.618 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X09-$RUN" 4 "100,00"); publish "$E"
buy "$E" 0001; A=$(code_of "$E"); wait_code "$A" confirmed 10
buy "$E" 0004; B=$(code_of "$E"); panel "$E"
wait_code "$B" declined 45; panel "$E"
edit "$E" "X09-$RUN" 4 "150,00"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
buy "$E" 0003; panel "$E"
```

- **Resultado esperado:** painéis (confirmed, pending, available, revenue): `1`, `1`, `2`, `R$ 100,00`; `1`, `0`, `3`, `R$ 100,00`; `2`, `1`, `1`, `R$ 250,00`; sem `TIMEOUT`.
- **Resultado observado:** os três painéis iguais aos esperados. Esperas: 3209 ms, 35150 ms (recusa, limite 45000 ms) e 2978 ms. A recusa liberou a vaga e a mudança de preço não alterou a receita já registrada.
- **Evidência (saída real):**

```text
303
303
ok: confirmed em 3209ms (limite 10000ms)
303
confirmed=1
pending=1
checkins=0
available=2
revenue=R$ 100,00
refunded=0
ok: declined em 35150ms (limite 45000ms)
confirmed=1
pending=0
checkins=0
available=3
revenue=R$ 100,00
refunded=0
303
303
ok: confirmed em 2978ms (limite 10000ms)
303
confirmed=2
pending=1
checkins=0
available=1
revenue=R$ 250,00
refunded=0
```

- **Veredito: APROVADO**

### F06-V09 — Venda da API soma uma única vez

- **Cobre:** X10
- **Início / fim:** 2026-12-23 20:11:23.619 -0300 / 2026-12-23 20:11:28.106 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X10-$RUN" 3 "10,00"); publish "$E"; buy "$E" 0001
api_buy "$E" participant@catraca.test 0001
poll "SELECT count(*) FROM tickets WHERE event_id='$E' AND status='confirmed'" 2 10; panel "$E"
web p /my-tickets; grep -c "data-event-id=\"$E\"" "$WORK/body.html"
```

- **Resultado esperado:** confirmed `2`, available `1`, revenue `R$ 20,00`; `200` e `1` linha em "Meus ingressos".
- **Resultado observado:** igual ao esperado; os 2 confirmados foram vistos em 4405 ms. A compra pela API com o e-mail do participante contou uma vez no painel e não entrou em "Meus ingressos".
- **Evidência (saída real):**

```text
303
303
{"ticketId":"tkt_y8aj7w3yv1mf","code":"3ULBGJWV","status":"pending"}
202
ok: 2 em 4405ms (limite 10000ms)
confirmed=2
pending=0
checkins=0
available=1
revenue=R$ 20,00
refunded=0
200
1
```

- **Veredito: APROVADO**

### F06-V10 — Entrada não reduz confirmados nem receita

- **Cobre:** X11
- **Início / fim:** 2026-12-23 20:11:28.108 -0300 / 2026-12-23 20:11:31.681 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X11-$RUN" 3 "10,00"); publish "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
panel "$E"; checkin "$E" "$C"; panel "$E"
```

- **Resultado esperado:** antes `1`, `0`, `0`, `2`, `R$ 10,00`, `0`; `Entrada liberada`; depois só checkins muda para `1`.
- **Resultado observado:** igual ao esperado; confirmação vista em 3464 ms; só `checkins` mudou, de `0` para `1`.
- **Evidência (saída real):**

```text
303
303
ok: confirmed em 3464ms (limite 10000ms)
confirmed=1
pending=0
checkins=0
available=2
revenue=R$ 10,00
refunded=0
Entrada liberada
confirmed=1
pending=0
checkins=1
available=2
revenue=R$ 10,00
refunded=0
```

- **Veredito: APROVADO**

### F06-V11 — Cenário completo API, check-in e painel

- **Cobre:** X17
- **Início / fim:** 2026-12-23 20:11:31.682 -0300 / 2026-12-23 20:11:36.215 -0300
- **Comandos executados** (bloco literal do contrato):

```bash
E=$(new_event "X17-$RUN" 3 "10,00"); publish "$E"
R=$(api_buy "$E" "x17-$RUN@example.com" 0001); echo "$R"; T=$(echo "$R" | jget ticketId); C=$(echo "$R" | jget code)
settle "$T" 10; ticket "$T"; panel "$E"
checkin "$E" "$C"; ticket "$T"; panel "$E"
```

- **Resultado esperado:** `202`; `confirmed|ms`; consulta `confirmed` e `checkedIn:false`; `Entrada liberada`; consulta `confirmed` e `checkedIn:true`; checkins de `0` para `1`, confirmed `1` e revenue `R$ 10,00` inalterados.
- **Resultado observado:** cenário completo igual ao esperado: compra `202`, confirmação em 3925,406 ms, `checkedIn:false`, painel com checkins `0`, `Entrada liberada`, `checkedIn:true` e painel com checkins `1`; confirmed e revenue inalterados.
- **Evidência (saída real):**

```text
303
{"ticketId":"tkt_goh59y8k1lu1","code":"HKZNWML9","status":"pending"}
202
confirmed|3925.406
{"ticketId":"tkt_goh59y8k1lu1","code":"HKZNWML9","eventId":"evt_xczfvmr6057m","status":"confirmed","checkedIn":false}
200
confirmed=1
pending=0
checkins=0
available=2
revenue=R$ 10,00
refunded=0
Entrada liberada
{"ticketId":"tkt_goh59y8k1lu1","code":"HKZNWML9","eventId":"evt_xczfvmr6057m","status":"confirmed","checkedIn":true}
200
confirmed=1
pending=0
checkins=1
available=2
revenue=R$ 10,00
refunded=0
```

- **Veredito: APROVADO**

## Leituras complementares

Feitas depois dos onze itens, no mesmo shell e só com leitura. Não substituem nenhum item. No quadro do banco, os tempos são `processed_at - created_at`, e V02 e V08 aparecem no estado em que estavam nesse momento.

```text
### COMPLEMENTARES 2026-12-23 20:11:36.216 -0300
[avaliador] ingressos por evento desta execucao: nome|canal|status|preco|checkins|qtd|ms min|ms max
E1-v03-1798067339-94639|partner|confirmed|10000|0|1|2648|2648
E1-v03-1798067339-94639|partner|confirmed|15000|0|1|4105|4105
E1-v03-1798067339-94639|partner|declined|10000|0|1|35112|35112
E1-v03-1798067339-94639|web|confirmed|10000|0|1|3504|3504
E1-v04-1798067339-94639|partner|confirmed|10000|0|1|2778|2778
E1-v04-1798067339-94639|partner|confirmed|15000|0|1|3168|3168
E1-v04-1798067339-94639|partner|declined|10000|0|1|30699|30699
E1-v04-1798067339-94639|web|confirmed|10000|1|1|3338|3338
E4-1798067339-94639|partner|confirmed|1000|0|5|2994|4065
E5-1798067339-94639|partner|confirmed|1000|0|5|2649|3706
V02-1798067339-94639|partner|confirmed|1000|0|1|36391|36391
V02-1798067339-94639|partner|declined|1000|0|1|4103|4103
V02-1798067339-94639|web|confirmed|1000|1|1|3155|3155
X08o-1798067339-94639|partner|confirmed|1000|0|1|3652|3652
X09-1798067339-94639|web|confirmed|10000|0|1|2770|2770
X09-1798067339-94639|web|confirmed|15000|0|1|2949|2949
X09-1798067339-94639|web|declined|10000|0|1|34945|34945
X09-1798067339-94639|web|pending|15000|0|1||
X10-1798067339-94639|partner|confirmed|1000|0|1|3312|3312
X10-1798067339-94639|web|confirmed|1000|0|1|3934|3934
X11-1798067339-94639|web|confirmed|1000|1|1|3457|3457
X17-1798067339-94639|partner|confirmed|1000|1|1|3925|3925
[avaliador] organizador B em todos os eventos: http e data-metric
V01 404 0
V02 404 0
V03 404 0
V04 404 0
V05 404 0
V06 404 0
V07 404 0
V08 404 0
V09 404 0
V10 404 0
V11 404 0
[avaliador] releitura final dos paineis
V01 confirmed=0 pending=0 checkins=0 available=7 revenue=R$ 0,00 refunded=0 
V02 confirmed=2 pending=0 checkins=1 available=3 revenue=R$ 20,00 refunded=0 
V03 confirmed=3 pending=0 checkins=0 available=0 revenue=R$ 350,00 refunded=0 
V04 confirmed=3 pending=0 checkins=1 available=0 revenue=R$ 350,00 refunded=0 
V05 confirmed=5 pending=0 checkins=0 available=0 revenue=R$ 50,00 refunded=0 
V06 confirmed=0 pending=0 checkins=0 available=3 revenue=R$ 0,00 refunded=0 
V07 confirmed=0 pending=0 checkins=0 available=9 revenue=R$ 0,00 refunded=0 
V08 confirmed=2 pending=1 checkins=0 available=1 revenue=R$ 250,00 refunded=0 
V09 confirmed=2 pending=0 checkins=0 available=1 revenue=R$ 20,00 refunded=0 
V10 confirmed=1 pending=0 checkins=1 available=2 revenue=R$ 10,00 refunded=0 
V11 confirmed=1 pending=0 checkins=1 available=2 revenue=R$ 10,00 refunded=0 
### CONCLUSAO 2026-12-23 20:11:36.550 -0300
```

- Isolamento entre donos: B recebeu `404` e nenhum `data-metric` nos onze eventos consultados (em V05, só E5).
- V02 mudou de `1` confirmado e `1` pendente para `2` confirmados e R$ 20,00 porque a compra de final 0003 foi confirmada depois, em 36391 ms. O painel recarregado acompanhou o banco.
- V08 ainda tinha a compra de final 0003 pendente, o que explica `pending=1`.
- Logs de `app` e `worker`: nenhuma linha com o prefixo dos cartões de teste nem com nível JSON 50 ou 60.

## Critérios X

| Critério | Item | Resultado |
|---|---|---|
| X08 | F06-V07 | aprovado |
| X09 | F06-V08 | aprovado |
| X10 | F06-V09 | aprovado |
| X11 | F06-V10 | aprovado |
| X17 | F06-V11 | aprovado, cenário completo com painel |

## Limitações e observações

1. **Estornados e evento cancelado:** o contrato só observa `refunded=0`. Estorno maior que zero e vagas `0` em evento cancelado dependem da F07 e não foram verificados aqui.
2. **Código de outro evento:** em V04, `Ingresso inválido para este evento` é provocado por um código inexistente (`ZZZZZZZZ`), não por um ingresso real de outro evento.
3. **Rótulos em V01:** `grep -c` conta linhas, não rótulos distintos. Por isso houve a conferência individual.
4. **Suíte automatizada:** `npm run gates` não faz parte do contrato e não foi executado. Esta avaliação não atesta tipos, build nem testes.
5. **Shell:** `npm run up` foi executado em outro processo bash, com as mesmas variáveis. A preparação e todos os itens usaram um único shell.
6. **Máquina compartilhada:** havia contêineres de outros projetos em execução; nenhum foi alterado. As imagens foram construídas com o cache local do Docker.
7. **Execuções:** houve uma única execução dos onze itens, sem perda nem repetição.

## Encerramento

`docker compose down`, sem `-v`, terminou com código 0. Não restou contêiner do projeto, e o volume `catraca_eval_f06_dbdata` foi preservado. O diretório `WORK`, com os cookies, foi removido. O único arquivo criado no repositório é este relatório; nenhuma operação Git de escrita foi feita.

## Resumo e veredito

| Item | Cobre | Veredito |
|---|---|---|
| F06-V01 | F06-C01 | aprovado |
| F06-V02 | F06-C02 | aprovado |
| F06-V03 | F06-C03 | aprovado |
| F06-V04 | F06-C04 | aprovado |
| F06-V05 | F06-C05 | aprovado |
| F06-V06 | F06-C06 | aprovado |
| F06-V07 | X08 | aprovado |
| F06-V08 | X09 | aprovado |
| F06-V09 | X10 | aprovado |
| F06-V10 | X11 | aprovado |
| F06-V11 | X17 | aprovado |

- Aprovados: 11
- Reprovados: 0
- Não executados: 0

**Veredito geral da F06: APROVADA** no SHA `178454446dcddaebca3739a918275b3d4a28a5f4`.
