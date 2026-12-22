# F04 — Contrato de avaliação

## SHA a registrar

Registrar `git rev-parse HEAD` e confirmar `git status --porcelain` vazio.

## Pré-requisitos

- Shell: **bash 3.2 ou superior** (o do macOS serve). Abrir com `bash` e executar todos os blocos nesse bash, não em Zsh ou Fish.
- Ambiente isolado e descartável: antes de `npm run up`, `export COMPOSE_PROJECT_NAME=catraca_eval_f04 APP_PORT=3104 BASE_URL=http://localhost:3104`.
- Linux ou macOS com Docker (com Compose), Git, Node.js LTS e curl.
- O Node.js LTS no host é pré-requisito do avaliador, junto com bash, curl e Docker Compose: `limit` (`child_process`) e `now_ms` (`process.hrtime.bigint()`) usam apenas módulos nativos dele, sem instalar pacotes. `now_ms` compara leituras de processos diferentes, o que depende de o relógio monotônico do Node ser o do sistema (Linux e macOS); a preparação confere isso com uma espera de 1 s e imprime `FALHA` se não conferir.
- Checkout limpo do SHA; comandos na raiz, no mesmo shell.
- `npm run up` com código 0, sem `GATEWAY_TEST_DELAY_SCALE`.
- A chave em `PARTNER_KEY` é a documentada no README.

## Preparação dos dados

```bash
export BASE_URL="${BASE_URL:-http://localhost:3100}"
export PARTNER_KEY="${PARTNER_KEY:-catraca-demo-partner-key}"
RUN="$(date +%s)-$$"
WORK="$(mktemp -d)"
secs() { printf '%d.%03d' $(( $1 / 1000 )) $(( $1 % 1000 )); }
limit() { node -e '
  const [s, cmd, ...args] = process.argv.slice(1);
  const c = require("child_process").spawn(cmd, args, { stdio: ["ignore", "inherit", "inherit"], detached: true });
  let late = false;
  const t = setTimeout(() => { late = true; try { process.kill(-c.pid, "SIGKILL"); } catch {} }, s * 1000);
  c.on("error", e => { clearTimeout(t); console.error(e.message); process.exitCode = 127; });
  c.on("close", (code, sig) => { clearTimeout(t); process.exitCode = late ? 124 : sig ? 128 + require("os").constants.signals[sig] : code; });
' -- "$@"; }
curl() { command curl --connect-timeout 2 --max-time "$(secs "${QMS:-10000}")" "$@"; local rc=$?; [ $rc -eq 0 ] || echo "FALHA curl (rc=$rc)" >&2; return $rc; }
db() { local ms=${QMS:-10000} rc; limit "$(secs "$ms")" docker compose exec -T -e PGOPTIONS="-c statement_timeout=$ms" db psql -U catraca -d catraca -v ON_ERROR_STOP=1 -At -c "$1"; rc=$?; [ $rc -eq 0 ] || echo "FALHA consulta ao banco (rc=$rc, limite ${ms}ms)" >&2; return $rc; }
now_ms() { node -p 'String(process.hrtime.bigint() / 1000000n)'; }
# await_match <início_ms> <prazo_s> <padrão> <consulta...>
await_match() {
  local t0="$1" lim want="$3" got= rc ms QMS
  [ -n "$t0" ] || { echo "FALHA: sem início de medição"; return 2; }
  lim=$(( $2 * 1000 )); shift 3
  while :; do
    ms=$(( $(now_ms) - t0 ))
    [ "$ms" -lt "$lim" ] || { echo "TIMEOUT: ${ms}ms (limite ${lim}ms); obtido: $got"; return 1; }
    QMS=$(( lim - ms + 1000 ))
    got="$("$@")"; rc=$?
    ms=$(( $(now_ms) - t0 + 1 ))
    [ "$rc" -eq 0 ] || { echo "FALHA na consulta (rc=$rc) em ${ms}ms (limite ${lim}ms)"; return 2; }
    case "$got" in
      $want) if [ "$ms" -le "$lim" ]; then echo "ok: $got em ${ms}ms (limite ${lim}ms)"; return 0; fi
        echo "TIMEOUT: correto só em ${ms}ms (limite ${lim}ms): $got"; return 1 ;;
    esac
    sleep 0.2
  done
}
poll() { await_match "$(now_ms)" "$3" "$2" db "$1"; }
# settle <ingresso> <espera_s> [<mín_ms> <máx_ms>]
settle() { local m r lo=${3:-0} hi=${4:-999999999}
  m="$(poll "SELECT count(*) FROM payment_jobs WHERE ticket_id='$1' AND processed_at IS NOT NULL" 1 "$2")" || { echo "$m ($1)"; return 1; }
  r="$(db "SELECT t.status, x.ms, x.ms BETWEEN $lo AND $hi FROM tickets t JOIN payment_jobs j ON j.ticket_id=t.id CROSS JOIN LATERAL (SELECT (extract(epoch FROM j.processed_at - t.created_at)*1000)::numeric(14,3) AS ms) x WHERE t.id='$1'")" || return 2
  case "$r" in *'|t') echo "${r%|t}" ;; *) echo "FORA DO PRAZO (${lo} a ${hi}ms): ${r%|f}"; return 1 ;; esac
}
login() { curl -s -o /dev/null -w '%{http_code}\n' -c "$WORK/$1.jar" --data-urlencode "email=$2" --data-urlencode "password=$3" "$BASE_URL/login"; }
web() { who="$1"; route="$2"; shift 2; curl -s -o "$WORK/body.html" -w '%{http_code}\n' -b "$WORK/$who.jar" "$@" "$BASE_URL$route"; }
card() { printf '400000000000%s' "$1"; }
new_event() { curl -s -o /dev/null -D - -b "$WORK/a.jar" --data-urlencode "name=$1" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$2" --data-urlencode "price=$3" "$BASE_URL/organizer/events" | tr -d '\r' | sed -n 's/^[Ll]ocation: .*\/organizer\/events\/\(evt_[a-z0-9]*\)$/\1/p'; }
publish() { web a "/organizer/events/$1/publish" -X POST; }
edit() { web a "/organizer/events/$1" --data-urlencode "name=$2" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$3" --data-urlencode "price=$4"; }
list() { curl -s -H "X-Api-Key: $PARTNER_KEY" "$BASE_URL/api/partner/events"; }
item() { list | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify(JSON.parse(s).find(e=>e.id===process.argv[1])||null)))' "$1"; }
post() { curl -s -w '\n%{http_code}\n' -X POST "$BASE_URL/api/partner/events/$1/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "$2"; }
api_buy() { post "$1" "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$(card "$3")\"}"; }
ticket() { curl -s -w '\n%{http_code}\n' -H "X-Api-Key: $PARTNER_KEY" "$BASE_URL/api/partner/tickets/$1"; }
jget() { head -n 1 | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[process.argv[1]]))' "$1"; }
states() { db "SELECT status, count(*) FROM tickets WHERE event_id='$1' GROUP BY status ORDER BY status"; }
t=$(now_ms); sleep 1; t=$(( $(now_ms) - t )); [ "$t" -ge 1000 ] && [ "$t" -lt 3000 ] || echo "FALHA: relógio monotônico inconsistente (${t}ms para 1 s); não executar os itens"
: > "$WORK/anon.jar"
login a organizer.a@catraca.test organizer-a-password
login p participant@catraca.test participant-password
```

Os argumentos `0001`, `0002`, `0003` são finais de cartão. Não registrar números completos.

**Esperas limitadas:** `curl` usa `--connect-timeout 2 --max-time 10` e `db` usa `statement_timeout` de 10 s, com o processo encerrado por `limit`. Falha ou estouro imprime `FALHA` e reprova o item.

**Medição:** `poll` medem em milissegundos com relógio monotônico, do instante anterior à primeira consulta até o retorno da consulta que trouxe o resultado. Só há `ok` com resultado correto **e** tempo menor ou igual ao prazo; resultado correto fora do prazo, `TIMEOUT` ou `FALHA` reprovam. Dentro do laço, cada consulta recebe o tempo restante mais uma folga fixa de 1 s.

`settle` espera o job ser processado e imprime `status|ms`, com `ms` = `processed_at - created_at` (timestamps persistidos, sem arredondamento). Com mínimo e máximo informados, valor fora da faixa imprime `FORA DO PRAZO` e reprova; o segundo argumento é só o limite de espera, não o prazo avaliado.

## Como repetir sem depender de dados de outra sessão

Cada item cria os próprios eventos com sufixo `$RUN`. Cada item declara ou cria tudo o que usa; para repetir um item no mesmo shell, redefinir antes `RUN="$(date +%s)-$$"`.

Ambiente vazio: **somente** neste projeto descartável (`COMPOSE_PROJECT_NAME=catraca_eval_f04`), `docker compose down -v && npm run up`. Nunca descartar volumes fora de um ambiente isolado de avaliação.

## Itens

### F04-V01 — Autenticação nas três rotas, com os cinco casos de chave
- Cobre: F04-C01
- Pré-requisitos: preparação dos dados.
- Procedimento:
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
- Resultado esperado: quinze linhas `{"error":"unauthorized"} 401` (três rotas vezes cinco casos); `200` com a chave correta; README contém a chave.
- Prazo: não se aplica
- Evidência: corpos e status.

### F04-V02 — Formato da listagem
- Cobre: F04-C02
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V02-$RUN" 2 "100,00"); publish "$E"; D=$(new_event "V02D-$RUN" 2 10)
  item "$E"; item "$D"
  ```
- Resultado esperado: `{"id":"<E>","name":"V02-...","startsAt":"2030-12-01T20:00:00-03:00","priceCents":10000,"availableSeats":2}`; para o rascunho, `null`.
- Prazo: não se aplica
- Evidência: saídas.

### F04-V03 — Compra aceita, pendente e com vaga reservada
- Cobre: F04-C03
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V03-$RUN" 2 10); publish "$E"
  curl -s -w '\n%{http_code} %{time_total}\n' -X POST "$BASE_URL/api/partner/events/$E/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"v03-$RUN@example.com\",\"cardNumber\":\"$(card 0003)\"}"
  item "$E"
  db "SELECT t.status, j.processed_at IS NULL FROM tickets t JOIN payment_jobs j ON j.ticket_id=t.id WHERE t.event_id='$E'"
  ```
- Resultado esperado: `202` com `ticketId` (texto), `code` e `"status":"pending"`, em tempo muito menor que 30 s; `availableSeats` `1`; `pending|t`.
- Prazo: antes da conclusão do pagamento (30 a 40 s)
- Evidência: corpo, status, tempo e item da listagem.

### F04-V04 — Resultado do gateway no canal da API
- Cobre: F04-C04
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V04-$RUN" 2 10); publish "$E"
  T1=$(api_buy "$E" "a-$RUN@example.com" 0001 | jget ticketId); T2=$(api_buy "$E" "b-$RUN@example.com" 0002 | jget ticketId)
  settle "$T1" 8 2000 5000; settle "$T2" 8 2000 5000
  ticket "$T1"; ticket "$T2"; item "$E"
  ```
- Resultado esperado: `confirmed|ms` e `declined|ms`, ambos com 2000 ≤ ms ≤ 5000; consultas com os mesmos status; `availableSeats` `1`. Qualquer `TIMEOUT` reprova o item.
- Prazo: resposta do gateway em 2 a 5 s
- Evidência: timestamps persistidos (`processed_at - created_at`, em ms) impressos por `settle`, respostas e item.

### F04-V05 — Consulta de ingresso
- Cobre: F04-C05
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V05-$RUN" 1 10); publish "$E"
  T=$(api_buy "$E" "a-$RUN@example.com" 0001 | jget ticketId); settle "$T" 10
  echo "$E"; ticket "$T"; ticket tkt_inexistente
  ```
- Resultado esperado: `200` com exatamente `ticketId`, `code`, `eventId` (= `$E`), `status` e `checkedIn:false`; `{"error":"ticket_not_found"}` com `404`.
- Prazo: não se aplica (preparação com espera limitada a 10 s)
- Evidência: corpos e status; `settle` é só espera de preparação (`processed_at` persistido).

### F04-V06 — Corpo inválido tem precedência
- Cobre: F04-C06
- Pré-requisitos: preparação dos dados.
- Procedimento:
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
- Resultado esperado: primeira compra `202`; doze respostas `422` `{"error":"invalid_request"}` (evento esgotado e inexistente); contagem `1`.
- Prazo: não se aplica
- Evidência: corpos, status e contagem.

### F04-V07 — Evento indisponível
- Cobre: F04-C07
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  D=$(new_event "V07-$RUN" 1 10)
  api_buy "$D" "a-$RUN@example.com" 0001; api_buy evt_inexistente "a-$RUN@example.com" 0001
  ```
- Resultado esperado: dois `404` `{"error":"event_not_available"}`.
- Prazo: não se aplica
- Evidência: corpos e status.

### F04-V08 — Sem vaga
- Cobre: F04-C08
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V08-$RUN" 1 10); publish "$E"
  api_buy "$E" "a-$RUN@example.com" 0001; api_buy "$E" "b-$RUN@example.com" 0001
  ```
- Resultado esperado: `202` e depois `409` `{"error":"sold_out"}`.
- Prazo: não se aplica
- Evidência: corpos e status.

### F04-V09 — Duas rajadas do passo 15
- Cobre: F04-C09
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  C=$(card 0001)
  for r in E4 E5; do
    E=$(new_event "$r-$RUN" 5 "10,00"); publish "$E"
    seq 30 | xargs -P 30 -I{} curl --connect-timeout 2 --max-time 10 -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE_URL/api/partner/events/$E/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"carga{}-$RUN@example.com\",\"cardNumber\":\"$C\"}" | sort | uniq -c
    poll "SELECT count(*) FROM tickets WHERE event_id='$E' AND status='confirmed'" 5 10; states "$E"
    db "SELECT (max(extract(epoch FROM j.processed_at - t.created_at))*1000)::numeric(14,3), max(j.processed_at - t.created_at) <= interval '10 s' FROM tickets t JOIN payment_jobs j ON j.ticket_id=t.id WHERE t.event_id='$E'"
  done
  ```
- Resultado esperado: em cada rodada, 5 `202` e 25 `409`; `ok: 5` em no máximo 10000 ms após a rajada; `confirmed|5`; máximo de `processed_at - created_at` em ms seguido de `|t` (≤ 10000 ms). Qualquer `TIMEOUT` reprova o item.
- Prazo: confirmações em até 10 s
- Evidência: contagens, tempo de `poll` em ms (relógio monotônico, do fim da rajada) e máximo de `processed_at - created_at` persistido, nas duas rodadas.

### F04-V10 — Venda da API não se vincula a conta
- Cobre: F04-C10
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V10-$RUN" 1 10); publish "$E"
  CODE=$(api_buy "$E" participant@catraca.test 0001 | jget code)
  web p /my-tickets; grep -c -e "$CODE" -e "$E" "$WORK/body.html"
  ```
- Resultado esperado: `200` e `0`.
- Prazo: não se aplica
- Evidência: código, status e contagem.

### F04-V11 — Vendas da API contam na lotação e guardam o preço
- Cobre: F04-C11
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V11-$RUN" 3 "100,00"); publish "$E"
  api_buy "$E" "a-$RUN@example.com" 0001; api_buy "$E" "b-$RUN@example.com" 0001
  edit "$E" "V11-$RUN" 1 "100,00"
  edit "$E" "V11-$RUN" 3 "150,00"; item "$E"
  db "SELECT price_cents FROM tickets WHERE event_id='$E'"
  ```
- Resultado esperado: dois `202`; `409`; `303`; `priceCents` `15000` e `availableSeats` `1`; ingressos com `10000`.
- Prazo: não se aplica
- Evidência: saídas.

### F04-V12 — Eventos de F02 na API
- Cobre: X04
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X04-$RUN" 4 "12,34"); item "$E"; publish "$E"; item "$E"
  edit "$E" "X04-$RUN" 6 "12,34"; item "$E"
  ```
- Resultado esperado: `null`; depois `priceCents` `1234` e `availableSeats` `4`; depois `6`.
- Prazo: não se aplica
- Evidência: saídas.

### F04-V13 — Disputa da última vaga e consulta de compra web
- Cobre: X05
- Pré-requisitos: preparação dos dados.
- Procedimento:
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
- Resultado esperado: em cada rodada exatamente uma venda (web `303` com API `409`, ou web `409` com API `202`) e contagem `1`; script com saída `0` e um ID; `confirmed|ms` com 2000 ≤ ms ≤ 5000; consulta `200` com o mesmo `code`, `eventId` = `$E`, `confirmed`; as duas chamadas inválidas saem com código diferente de `0` sem imprimir ID. Qualquer `TIMEOUT` reprova o item.
- Prazo: confirmação em 2 a 5 s
- Evidência: saídas de cada rodada e do script; prazo pelo `processed_at - created_at` persistido, em ms.
