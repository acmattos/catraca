# F05 — Avaliação independente 001

## Identificação

| Campo | Valor |
|---|---|
| Início da avaliação | 2026-12-23T18:31:34-03:00 |
| Execução dos itens | 2026-12-23T18:32:34-03:00 a 2026-12-23T18:33:41-03:00 |
| Relatório concluído | 2026-12-23T18:36:01-03:00 |
| SHA avaliado | `ec8d53a0c29da02daff93408a8baf5e2d4e1a61f` |
| Contrato | `docs/features/F05-checkin/contract.md`, na versão desse SHA |
| Ferramenta | Claude Code 2.1.357 (`claude --version`: `2.1.357 (Claude Code)`) |
| Modelo efetivo | Claude Opus 5.6, identificador `claude-opus-5-6`, conforme informado pelo ambiente da sessão |
| Itens executados | 8 de 8 |
| Veredito geral | **APROVADA** |

O avaliador não participou da implementação e não recebeu conclusões do implementador.

## Reprodução do ambiente

Antes de qualquer execução:

```text
$ git rev-parse HEAD
ec8d53a0c29da02daff93408a8baf5e2d4e1a61f
$ git status --porcelain
(saída vazia)
```

- **Host:** Linux 5.15.153.1 (WSL2, x86_64), bash 5.2.21, Node.js v26.14.0, curl 8.5.0, Docker 29.5.3 e Docker Compose v5.1.4.
- **Variáveis:** `COMPOSE_PROJECT_NAME=catraca_eval_f05`, `APP_PORT=3105` e `BASE_URL=http://localhost:3105`. `NODE_ENV` e `GATEWAY_TEST_DELAY_SCALE` ausentes do ambiente do host.
- **Banco:** não havia volume nem contêiner de `catraca_eval_f05` antes da subida, que criou o volume. O banco começou sem eventos nem ingressos. `down -v` não foi usado.
- **Execução:** a preparação e os oito blocos foram extraídos literalmente do contrato, sem o recuo de lista, para arquivos temporários fora do repositório. Um único processo bash os carregou com `source`, na ordem do contrato, gravando um log por item. As consultas complementares rodaram depois do bloco do item e estão identificadas.
- **Tempos do gateway:** reais, sem redução. `GATEWAY_TEST_DELAY_SCALE` também estava ausente nos contêineres `app` e `worker`.

Fim da saída de `npm run up`, código `0`, seguido da conferência dos serviços, das variáveis nos contêineres e do banco inicial:

```text
GET http://127.0.0.1:3105/health -> 200 {"status":"ok"}
Catraca is ready at http://localhost:3105
exit=0
2026-12-23T18:32:32-03:00
app Up 3 seconds (healthy) 127.0.0.1:3105->3000/tcp
db Up 6 seconds (healthy) 5432/tcp
worker Up Less than a second 3000/tcp
app:
NODE_ENV=production
SCALE=[ausente]
worker:
NODE_ENV=production
SCALE=[ausente]
events=0 tickets=0
```

Preparação dos dados: a verificação do relógio monotônico não imprimiu `FALHA`, e os três logins (A, B e participante) responderam `303`:

```text
2026-12-23T18:32:33-03:00
303
303
303
RUN=1798061553-93801
2026-12-23T18:32:34-03:00
```

## Itens

As linhas `303` no início das saídas, e antes de algumas verificações, são as respostas de publicação e de compra. O contrato não as cita nos resultados esperados. As saídas dos blocos estão completas.

### F05-V01 — Campo na gestão e entrada liberada

- **Cobre:** F05-C01
- **Execução:** 2026-12-23T18:32:34-03:00 a 2026-12-23T18:32:38-03:00
- **Resultado esperado:** `ok: confirmed`; `200`, `1`, `Entrada liberada`, `confirmed|t`; nenhum `TIMEOUT`.
- **Resultado observado:** Espera `ok: confirmed` em 3194 ms; página de gestão `200` com um formulário `checkin-form`; `Entrada liberada`; estado `confirmed|t`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V01-$RUN" 3); publish a "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
web a "/organizer/events/$E"; grep -c 'data-testid="checkin-form"' "$WORK/body.html"
checkin a "$E" "$C"; state "$C"
```

Saída real:

```text
303
303
ok: confirmed em 3194ms (limite 10000ms)
200
1
Entrada liberada
confirmed|t
```

### F05-V02 — Código repetido

- **Cobre:** F05-C02
- **Execução:** 2026-12-23T18:32:38-03:00 a 2026-12-23T18:32:41-03:00
- **Resultado esperado:** `Entrada liberada` e depois duas vezes `Ingresso já utilizado`.
- **Resultado observado:** `Entrada liberada`, seguida de duas vezes `Ingresso já utilizado`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V02-$RUN" 1); publish a "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
checkin a "$E" "$C"; checkin a "$E" "$C"; checkin a "$E" "$C"
```

Saída real:

```text
303
303
ok: confirmed em 3246ms (limite 10000ms)
Entrada liberada
Ingresso já utilizado
Ingresso já utilizado
```

Consulta complementar do estado persistido, feita após o bloco (`state "$C"`):

```text
confirmed|t
```

### F05-V03 — Pendente ou recusado

- **Cobre:** F05-C03
- **Execução:** 2026-12-23T18:32:41-03:00 a 2026-12-23T18:32:45-03:00
- **Resultado esperado:** `Ingresso não confirmado` com `pending|f` e com `declined|f`; nenhum `TIMEOUT`.
- **Resultado observado:** `Ingresso não confirmado` nos dois casos, com `pending|f` e `declined|f`. Nenhuma entrada foi marcada.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V03-$RUN" 3); publish a "$E"
buy "$E" 0002; D=$(code_of "$E"); wait_code "$D" declined 10
buy "$E" 0003; P=$(code_of "$E")
checkin a "$E" "$P"; state "$P"; checkin a "$E" "$D"; state "$D"
```

Saída real:

```text
303
303
ok: declined em 3608ms (limite 10000ms)
303
Ingresso não confirmado
pending|f
Ingresso não confirmado
declined|f
```

### F05-V04 — Inexistente ou de outro evento

- **Cobre:** F05-C04
- **Execução:** 2026-12-23T18:32:45-03:00 a 2026-12-23T18:32:54-03:00
- **Resultado esperado:** `Entrada liberada`; quatro vezes `Ingresso inválido para este evento` (inexistente, já utilizado, confirmado e pendente de outro evento); `confirmed|f` e `pending|f`; nenhum `TIMEOUT`.
- **Resultado observado:** `Entrada liberada` no evento correto; as quatro tentativas no outro evento responderam `Ingresso inválido para este evento`; estados `confirmed|f` e `pending|f`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E1=$(new_event a "V04a-$RUN" 4); publish a "$E1"; E2=$(new_event a "V04b-$RUN" 3); publish a "$E2"
buy "$E1" 0001; U=$(code_of "$E1"); wait_code "$U" confirmed 10; checkin a "$E1" "$U"
checkin a "$E2" ZZZZZZZZ
checkin a "$E2" "$U"
buy "$E1" 0001; C2=$(code_of "$E1"); wait_code "$C2" confirmed 10; checkin a "$E2" "$C2"; state "$C2"
buy "$E1" 0003; P2=$(code_of "$E1"); checkin a "$E2" "$P2"; state "$P2"
```

Saída real:

```text
303
303
303
ok: confirmed em 4022ms (limite 10000ms)
Entrada liberada
Ingresso inválido para este evento
Ingresso inválido para este evento
303
ok: confirmed em 4162ms (limite 10000ms)
Ingresso inválido para este evento
confirmed|f
303
Ingresso inválido para este evento
pending|f
```

### F05-V05 — Tentativas simultâneas

- **Cobre:** F05-C05
- **Execução:** 2026-12-23T18:32:54-03:00 a 2026-12-23T18:32:58-03:00
- **Resultado esperado:** 1 `Entrada liberada` e 9 `Ingresso já utilizado`.
- **Resultado observado:** 1 `Entrada liberada` e 9 `Ingresso já utilizado`, de dez respostas.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V05-$RUN" 1); publish a "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
seq 10 | xargs -P 10 -I{} curl --connect-timeout 2 --max-time 10 -s -o "$WORK/r{}.html" -b "$WORK/a.jar" --data-urlencode "code=$C" "$BASE_URL/organizer/events/$E/check-in"
cat "$WORK"/r*.html | sed -n 's/.*data-testid="checkin-result">\([^<]*\)<.*/\1/p' | sort | uniq -c
```

Saída real:

```text
303
303
ok: confirmed em 3429ms (limite 10000ms)
      1 Entrada liberada
      9 Ingresso já utilizado
```

Consultas complementares feitas após o bloco: estado persistido (`state "$C"`) e quantidade de arquivos de resposta:

```text
confirmed|t
10
```

Sobreposição das dez requisições, calculada a partir de `time` e `reqId` no log da aplicação (`docker compose logs app`); os tempos são relativos à primeira. Todas responderam `200`, e até 9 estiveram em andamento ao mesmo tempo, ou seja, houve concorrência real:

```text
+ 0ms  req-1m  recebida    em andamento: 1
+ 1ms  req-1n  recebida    em andamento: 2
+ 2ms  req-1o  recebida    em andamento: 3
+ 3ms  req-1p  recebida    em andamento: 4
+ 4ms  req-1q  recebida    em andamento: 5
+ 5ms  req-1r  recebida    em andamento: 6
+ 7ms  req-1s  recebida    em andamento: 7
+ 8ms  req-1t  recebida    em andamento: 8
+10ms  req-1m  concluída 200  em andamento: 7
+10ms  req-1u  recebida    em andamento: 8
+12ms  req-1v  recebida    em andamento: 9
+17ms  req-1u  concluída 200  em andamento: 8
+23ms  req-1n  concluída 200  em andamento: 7
+26ms  req-1q  concluída 200  em andamento: 6
+28ms  req-1o  concluída 200  em andamento: 5
+30ms  req-1r  concluída 200  em andamento: 4
+32ms  req-1p  concluída 200  em andamento: 3
+35ms  req-1t  concluída 200  em andamento: 2
+37ms  req-1s  concluída 200  em andamento: 1
+40ms  req-1v  concluída 200  em andamento: 0
```

### F05-V06 — Terceiros não fazem check-in

- **Cobre:** F05-C06
- **Execução:** 2026-12-23T18:32:58-03:00 a 2026-12-23T18:33:03-03:00
- **Resultado esperado:** `404`, `403`, `303`, cada um seguido de `0`; `confirmed|f`.
- **Resultado observado:** Organizador B `404`, participante `403` e visitante `303`, cada um com `0` ocorrências do código, do resultado ou do nome do evento; o ingresso continuou `confirmed|f`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "V06-$RUN" 1); publish a "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
for who in b p anon; do
  web $who "/organizer/events/$E/check-in" --data-urlencode "code=$C"
  grep -c -e "$C" -e 'checkin-result' -e "V06-$RUN" "$WORK/body.html"
done
state "$C"
```

Saída real:

```text
303
303
ok: confirmed em 4459ms (limite 10000ms)
404
0
403
0
303
0
confirmed|f
```

### F05-V07 — Gestão de F02 restringe a entrada ao dono e ao evento

- **Cobre:** X06
- **Execução:** 2026-12-23T18:33:03-03:00 a 2026-12-23T18:33:07-03:00
- **Resultado esperado:** `Ingresso inválido para este evento`; `404`; `Entrada liberada`.
- **Resultado observado:** O código do evento de B, usado no evento de A, respondeu `Ingresso inválido para este evento`; A recebeu `404` ao operar o evento de B; B obteve `Entrada liberada` com o mesmo código.
- **Veredito:** **aprovado**

Comandos executados:

```bash
EA=$(new_event a "X06A-$RUN" 1); publish a "$EA"; EB=$(new_event b "X06B-$RUN" 1); publish b "$EB"
buy "$EB" 0001; CB=$(code_of "$EB"); wait_code "$CB" confirmed 10
checkin a "$EA" "$CB"
web a "/organizer/events/$EB/check-in" --data-urlencode "code=$CB"
checkin b "$EB" "$CB"
```

Saída real:

```text
303
303
303
ok: confirmed em 3916ms (limite 10000ms)
Ingresso inválido para este evento
404
Entrada liberada
```

Consulta complementar do estado persistido, feita após o bloco (`state "$CB"`):

```text
CB: confirmed|t
```

### F05-V08 — Ingresso de F03: pendente não entra, confirmado entra uma vez

- **Cobre:** X07
- **Execução:** 2026-12-23T18:33:07-03:00 a 2026-12-23T18:33:41-03:00
- **Resultado esperado:** `Ingresso não confirmado`, `pending|f`; `ok: confirmed`; `Entrada liberada`, `Ingresso já utilizado`, `confirmed|t`; "Meus ingressos" com `data-status="confirmed"`; nenhum `TIMEOUT`.
- **Resultado observado:** Pendente: `Ingresso não confirmado` e `pending|f`. Após `ok: confirmed` em 33837 ms: `Entrada liberada`, `Ingresso já utilizado` e `confirmed|t`. "Meus ingressos" respondeu `200` com `data-status="confirmed"`.
- **Veredito:** **aprovado**

Comandos executados:

```bash
E=$(new_event a "X07-$RUN" 1); publish a "$E"; buy "$E" 0003; C=$(code_of "$E")
checkin a "$E" "$C"; state "$C"
wait_code "$C" confirmed 45
checkin a "$E" "$C"; checkin a "$E" "$C"; state "$C"
web p /my-tickets; grep -o "data-code=\"$C\" data-status=\"[a-z]*\"" "$WORK/body.html"
```

Saída real:

```text
303
303
Ingresso não confirmado
pending|f
ok: confirmed em 33837ms (limite 45000ms)
Entrada liberada
Ingresso já utilizado
confirmed|t
200
data-code="QJPNVGNB" data-status="confirmed"
```

## Critérios de integração

| Critério | Item | Evidência | Veredito |
|---|---|---|---|
| X06 (F02 → F05): só o dono opera a entrada, e código de outro evento é inválido | F05-V07 | `Ingresso inválido para este evento`; `404` para A no evento de B; `Entrada liberada` para B | **aprovado** |
| X07 (F03 → F05): pendente não entra; confirmado entra uma vez e mantém o status | F05-V08 | `pending\|f` antes; uma `Entrada liberada` e uma `Ingresso já utilizado` depois; `confirmed\|t` e `data-status="confirmed"` | **aprovado** |

## Tempos de confirmação

Consulta complementar, feita 45 s depois do último item. Colunas: evento, código, status final, entrada marcada e `processed_at - created_at` em ms, a partir dos timestamps persistidos.

```text
V01-1798061553-93801|985NV3HL|confirmed|t|3167.918
V02-1798061553-93801|L7LURJY7|confirmed|t|2957.538
V03-1798061553-93801|NC8HUETF|declined|f|3250.776
V03-1798061553-93801|SVLRNJ89|confirmed|f|30617.468
V04a-1798061553-93801|NKHZ9BHL|confirmed|t|3969.666
V04a-1798061553-93801|SVKQHGXL|confirmed|f|3903.634
V04a-1798061553-93801|CH87NDKE|confirmed|f|36491.213
V05-1798061553-93801|4UVVGPAC|confirmed|t|3053.333
V06-1798061553-93801|49RHY3K2|confirmed|f|4059.666
X06B-1798061553-93801|QPD7TB2V|confirmed|t|3743.148
X07-1798061553-93801|QJPNVGNB|confirmed|t|33564.946
```

- Cartões de final `0001` e `0002`: de 2957,538 a 4059,666 ms, dentro de 2 a 5 s.
- Cartões de final `0003` (segundo ingresso de V03, terceiro de V04a e o de X07): 30617,468, 36491,213 e 33564,946 ms, dentro de 30 a 40 s.
- São evidência de que não houve redução de atraso. Esses prazos são critério de F03 e não entraram nos vereditos.

## Conferências complementares

- Ingressos com `checked_in_at` preenchido e status diferente de `confirmed`: `0`.
- Linhas com `error` ou nível 50/60 nos logs de `app` e `worker`: nenhuma.

## Limitações e observações

1. O resultado esperado do contrato omite as linhas `303` de publicação e compra. Isso não gera ambiguidade no veredito.
2. V02, V05 e V07 pedem o estado persistido como evidência, mas seus blocos não o consultam. Ele foi obtido por consulta complementar.
3. V05 faz uma rodada de dez tentativas. O log confirma a sobreposição, mas uma rodada não exclui falhas raras de concorrência.
4. V06 confere o `303` do visitante, mas não o destino `/login` previsto na spec.
5. O contrato não exercita a remoção de espaços nem a conversão para maiúsculas do código (spec, seção 5). A mensagem `Evento cancelado` também não é exercitada; a spec reserva o efeito do cancelamento para F07.
6. O tempo impresso por `wait_code` começa na primeira consulta, não na compra. Por isso os tempos de confirmação foram extraídos também dos timestamps persistidos.
7. As camadas da imagem vieram do cache do Docker do host. O build foi executado a partir deste checkout, mas não houve reconstrução sem cache.
8. `npm run gates` não faz parte do contrato da F05 e não foi executado. Este relatório nada afirma sobre a suíte automatizada.
9. O avaliador leu a spec e o código da F05 antes da execução. Os vereditos se baseiam só nos resultados observados.

## Encerramento

`docker compose down`, sem `-v`, código `0`. Nenhum contêiner do projeto restou, e o volume foi preservado:

```text
contêineres: []
volume: catraca_eval_f05_dbdata
```

Os cookies temporários foram apagados. Nenhum arquivo da implementação, dos testes ou do contrato foi alterado, e nenhuma operação Git de escrita foi executada.

## Resumo

| Item | Cobre | Veredito |
|---|---|---|
| F05-V01 | F05-C01 | aprovado |
| F05-V02 | F05-C02 | aprovado |
| F05-V03 | F05-C03 | aprovado |
| F05-V04 | F05-C04 | aprovado |
| F05-V05 | F05-C05 | aprovado |
| F05-V06 | F05-C06 | aprovado |
| F05-V07 | X06 | aprovado |
| F05-V08 | X07 | aprovado |

- **Aprovados:** 8 (F05-V01 a F05-V08).
- **Reprovados:** 0.
- **Não executados:** 0.

**Veredito geral da F05: APROVADA.**
