# F07 — Contrato de avaliação

## SHA a registrar

Registrar `git rev-parse HEAD` e confirmar `git status --porcelain` vazio.

## Pré-requisitos

- Shell: **bash 3.2 ou superior** (o do macOS serve). Abrir com `bash` e executar todos os blocos nesse bash, não em Zsh ou Fish.
- Ambiente isolado e descartável: antes de `npm run up`, `export COMPOSE_PROJECT_NAME=catraca_eval_f07 APP_PORT=3107 BASE_URL=http://localhost:3107`.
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
wait_code() { poll "SELECT status FROM tickets WHERE code='$1'" "$2" "$3"; }
panel() { local html; html="$(curl -sf -b "$WORK/a.jar" "$BASE_URL/organizer/events/$1")" || return; printf '%s\n' "$html" | grep -o 'data-metric="[a-z]*">[^<]*' | sed 's/data-metric="//; s/">/=/'; }
panel_line() { local out; out="$(panel "$1")" || return; printf '%s\n' "$out" | tr '\n' ' '; }
panel_wait() { await_match "$(now_ms)" "$3" "$2" panel_line "$1"; }
cancel_timed() { local st; CANCEL_T0="$(now_ms)"; st="$(cancel "$1")"; echo "$st"; [ "$st" = 303 ] || { echo "FALHA no cancelamento"; CANCEL_T0=; return 1; }; echo "cancelamento respondeu em $(( $(now_ms) - CANCEL_T0 ))ms"; }
poll_since() { await_match "$1" "$4" "$3" db "$2"; }
panel_wait_since() { await_match "$1" "$4" "$3" panel_line "$2"; }
login() { curl -s -o /dev/null -w '%{http_code}\n' -c "$WORK/$1.jar" --data-urlencode "email=$2" --data-urlencode "password=$3" "$BASE_URL/login"; }
web() { who="$1"; route="$2"; shift 2; curl -s -o "$WORK/body.html" -w '%{http_code}\n' -b "$WORK/$who.jar" "$@" "$BASE_URL$route"; }
card() { printf '400000000000%s' "$1"; }
new_event() { curl -s -o /dev/null -D - -b "$WORK/a.jar" --data-urlencode "name=$1" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$2" --data-urlencode "price=$3" "$BASE_URL/organizer/events" | tr -d '\r' | sed -n 's/^[Ll]ocation: .*\/organizer\/events\/\(evt_[a-z0-9]*\)$/\1/p'; }
publish() { web a "/organizer/events/$1/publish" -X POST; }
cancel() { web a "/organizer/events/$1/cancel" -X POST; }
edit() { web a "/organizer/events/$1" --data-urlencode "name=changed" --data-urlencode "startsAt=2030-12-02T20:00" --data-urlencode "location=X" --data-urlencode "capacity=9" --data-urlencode "price=1"; }
buy() { web p "/events/$1/purchases" --data-urlencode "cardNumber=$(card "$2")"; }
code_of() { curl -s -b "$WORK/p.jar" "$BASE_URL/my-tickets" | grep -o "<tr data-testid=\"ticket\" data-event-id=\"$1\"[^>]*>" | sed -n '1s/.*data-code="\([A-Z2-9]*\)".*/\1/p'; }
list() { curl -s -H "X-Api-Key: $PARTNER_KEY" "$BASE_URL/api/partner/events"; }
api_buy() { curl -s -w '\n%{http_code}\n' -X POST "$BASE_URL/api/partner/events/$1/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$(card "$3")\"}"; }
ticket() { curl -s -w '\n%{http_code}\n' -H "X-Api-Key: $PARTNER_KEY" "$BASE_URL/api/partner/tickets/$1"; }
jget() { head -n 1 | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[process.argv[1]]))' "$1"; }
checkin() { curl -s -b "$WORK/a.jar" --data-urlencode "code=$2" "$BASE_URL/organizer/events/$1/check-in" | sed -n 's/.*data-testid="checkin-result">\([^<]*\)<.*/\1/p'; }
states() { db "SELECT channel, status, count(*) FROM tickets WHERE event_id='$1' GROUP BY 1,2 ORDER BY 1,2"; }
t=$(now_ms); sleep 1; t=$(( $(now_ms) - t )); [ "$t" -ge 1000 ] && [ "$t" -lt 3000 ] || echo "FALHA: relógio monotônico inconsistente (${t}ms para 1 s); não executar os itens"
: > "$WORK/anon.jar"
login a organizer.a@catraca.test organizer-a-password
login b organizer.b@catraca.test organizer-b-password
login p participant@catraca.test participant-password
```

`panel` imprime: `confirmed`, `pending`, `checkins`, `available`, `revenue`, `refunded`.

**Esperas limitadas:** `curl` usa `--connect-timeout 2 --max-time 10` e `db` usa `statement_timeout` de 10 s, com o processo encerrado por `limit`. Falha ou estouro imprime `FALHA` e reprova o item.

**Medição:** `poll`, `panel_wait`, `poll_since` e `panel_wait_since` medem em milissegundos com relógio monotônico, do instante anterior à primeira consulta até o retorno da consulta que trouxe o resultado. Só há `ok` com resultado correto **e** tempo menor ou igual ao prazo; resultado correto fora do prazo, `TIMEOUT` ou `FALHA` reprovam. Dentro do laço, cada consulta recebe o tempo restante mais uma folga fixa de 1 s.

`settle` espera o job ser processado e imprime `status|ms`, com `ms` = `processed_at - created_at` (timestamps persistidos, sem arredondamento). Com mínimo e máximo informados, valor fora da faixa imprime `FORA DO PRAZO` e reprova; o segundo argumento é só o limite de espera, não o prazo avaliado.

`cancel_timed` marca o início **antes** da requisição de cancelamento, exige `303` e guarda o início em `CANCEL_T0`; o limite de 10 s é medido desde esse instante, incluindo a requisição, até o estado final observado.

## Como repetir sem depender de dados de outra sessão

Cada item cria os próprios eventos com sufixo `$RUN`. Cada item declara ou cria tudo o que usa; para repetir um item no mesmo shell, redefinir antes `RUN="$(date +%s)-$$"`.

Ambiente vazio: **somente** neste projeto descartável (`COMPOSE_PROJECT_NAME=catraca_eval_f07`), `docker compose down -v && npm run up`. Nunca descartar volumes fora de um ambiente isolado de avaliação.

## Itens

### F07-V01 — Só o dono cancela, e só publicado
- Cobre: F07-C01
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  D=$(new_event "V01d-$RUN" 2 10); cancel "$D"
  E=$(new_event "V01-$RUN" 2 10); publish "$E"
  for who in b p anon; do web $who "/organizer/events/$E/cancel" -X POST; done
  db "SELECT id, status FROM events WHERE id IN ('$D','$E')"
  web a "/organizer/events/$E"; grep -c 'data-testid="cancel-form"' "$WORK/body.html"
  cancel "$E"; cancel "$E"
  ```
- Resultado esperado: `409`; `404`, `403`, `303`; `draft` e `published`; `200`, `1`; `303`; `409`.
- Prazo: não se aplica
- Evidência: saídas.

### F07-V02 — Fora dos dois canais
- Cobre: F07-C02
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V02-$RUN" 3 10); publish "$E"; cancel "$E"
  web anon /; grep -c "V02-$RUN" "$WORK/body.html"; web anon "/events/$E"
  list | grep -c "$E"
  buy "$E" 0001; api_buy "$E" "a-$RUN@example.com" 0001
  db "SELECT count(*) FROM tickets WHERE event_id='$E'"
  ```
- Resultado esperado: `200`, `0`; `404`; `0`; `404`; `404` `event_not_available`; `0`.
- Prazo: não se aplica
- Evidência: saídas.

### F07-V03 — Sem edição, republicação ou retorno
- Cobre: F07-C03
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V03-$RUN" 3 10); publish "$E"; cancel "$E"
  before=$(db "SELECT * FROM events WHERE id='$E'")
  web a "/organizer/events/$E"; grep -c -e 'data-testid="edit-form"' -e 'data-testid="publish-form"' -e 'data-testid="cancel-form"' "$WORK/body.html"
  edit "$E"; publish "$E"
  test "$before" = "$(db "SELECT * FROM events WHERE id='$E'")" && echo unchanged
  ```
- Resultado esperado: `200`, `0`; `409`, `409`; `unchanged` (estado `cancelled`).
- Prazo: não se aplica
- Evidência: saídas.

### F07-V04 — Transições nos dois canais
- Cobre: F07-C04
- Pré-requisitos: preparação dos dados.
- Procedimento:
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
- Resultado esperado: `ok: 4`; `Entrada liberada`; `ok: 0` em no máximo 10000 ms desde o início do cancelamento; para `partner` e `web`: `refunded|1`, `declined|1`, `cancelled|1`; "Meus ingressos" com `refunded`, `declined`, `cancelled`. Qualquer `TIMEOUT` reprova o item.
- Prazo: até 10 s
- Evidência: relógio monotônico do início do cancelamento até o estado final (ms em `poll_since`), status persistidos e telas.

### F07-V05 — Respostas tardias
- Cobre: F07-C05
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V05-$RUN" 4 10); publish "$E"
  api_buy "$E" "a-$RUN@example.com" 0003; api_buy "$E" "b-$RUN@example.com" 0004; buy "$E" 0003; buy "$E" 0004
  cancel "$E"; db "SELECT ceil(extract(epoch FROM clock_timestamp() - min(created_at))*1000), clock_timestamp() - min(created_at) < interval '30 s' FROM tickets WHERE event_id='$E'"; states "$E"
  sleep 45; db "SELECT floor(extract(epoch FROM clock_timestamp() - max(created_at))*1000), clock_timestamp() - max(created_at) >= interval '45 s' FROM tickets WHERE event_id='$E'"; states "$E"
  ```
- Resultado esperado: `303`; `<ms>|t` (cancelado antes de qualquer resposta lenta); `cancelled|2` em cada canal; `<ms>|t` (45 s decorridos); `cancelled|2` em cada canal, sem `confirmed` ou `declined`. O processamento efetivo de resposta tardia é provado em F07-V17.
- Prazo: cancelar antes de 30 s; conferir após 45 s da compra lenta
- Evidência: timestamps persistidos (`created_at` contra `clock_timestamp()`, em ms) e duas leituras de status.

### F07-V06 — Nenhuma entrada após cancelar
- Cobre: F07-C06
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V06-$RUN" 4 10); publish "$E"; O=$(new_event "V06o-$RUN" 2 10); publish "$O"
  buy "$E" 0001; C=$(code_of "$E"); buy "$O" 0001; CO=$(code_of "$O"); buy "$E" 0001; U=$(code_of "$E")
  wait_code "$C" confirmed 10; wait_code "$CO" confirmed 10; wait_code "$U" confirmed 10; checkin "$E" "$U"; cancel "$E"
  web a "/organizer/events/$E"; grep -c 'data-testid="checkin-form"' "$WORK/body.html"; grep -c 'Evento cancelado' "$WORK/body.html"
  checkin "$E" "$C"; checkin "$E" "$U"; checkin "$E" "$CO"; checkin "$E" ZZZZZZZZ
  ```
- Resultado esperado: `Entrada liberada` antes; depois `200`, `0`, contagem maior que zero; `Evento cancelado`, `Evento cancelado`, `Ingresso inválido para este evento`, `Ingresso inválido para este evento`.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas; `wait_code` é só espera de preparação (status persistido).

### F07-V07 — API responde indisponível mesmo se esgotado
- Cobre: F07-C07
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V07-$RUN" 1 10); publish "$E"
  api_buy "$E" "a-$RUN@example.com" 0001; api_buy "$E" "b-$RUN@example.com" 0001
  cancel "$E"; api_buy "$E" "c-$RUN@example.com" 0001
  ```
- Resultado esperado: `202`; `409`; `404` `event_not_available`.
- Prazo: não se aplica
- Evidência: corpos e status.

### F07-V08 — Painel do cancelado
- Cobre: F07-C08
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V08-$RUN" 5 10); publish "$E"
  buy "$E" 0001; C=$(code_of "$E"); api_buy "$E" "a-$RUN@example.com" 0001
  poll "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('confirmed','declined')" 2 10
  checkin "$E" "$C"
  cancel_timed "$E"; panel_wait_since "$CANCEL_T0" "$E" 'confirmed=0 pending=0 checkins=0 available=0 *refunded=2 ' 10; panel "$E"
  ```
- Resultado esperado: `303`; `ok` em no máximo 10000 ms desde o início do cancelamento; `0`, `0`, `0`, `0`, `R$ 0,00`, `2`. Qualquer `TIMEOUT` ou `FALHA` reprova o item.
- Prazo: até 10 s
- Evidência: relógio monotônico do início do cancelamento até a leitura correta do painel (ms em `panel_wait_since`).

### F07-V09 — Compras concorrendo com o cancelamento
- Cobre: F07-C09
- Pré-requisitos: preparação dos dados.
- Procedimento:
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
- Resultado esperado: `ok: t` e `303`; respostas apenas `202`, `404` ou `409`; `ok: 0` em no máximo 10000 ms desde o início do cancelamento e contagem `0` também na releitura (≥ 10000 ms depois), em cada rodada. Qualquer `TIMEOUT` ou `FALHA` reprova o item.
- Prazo: até 10 s
- Evidência: por rodada: distribuição, relógio monotônico do início do cancelamento ao estado final (ms), intervalo da releitura e contagem persistida.

### F07-V10 — Gates das sete features
- Cobre: F07-C10
- Pré-requisitos: checkout limpo do SHA.
- Procedimento:
  ```bash
  npm run gates > "$WORK/gates.log" 2>&1; echo $?
  for i in 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17; do grep -q "X$i" "$WORK/gates.log" || echo "missing X$i"; done
  grep -iE 'failed|skipped' "$WORK/gates.log"
  ```
- Resultado esperado: código `0`; nenhum `missing`; nenhum teste falho ou pulado.
- Prazo: não se aplica
- Evidência: código de saída e resumo do log.

### F07-V11 — Cancelar tira da vitrine e bloqueia edição
- Cobre: X12
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X12-$RUN" 2 10); publish "$E"; web anon /; grep -c "X12-$RUN" "$WORK/body.html"
  cancel "$E"; web anon /; grep -c "X12-$RUN" "$WORK/body.html"; edit "$E"; publish "$E"
  ```
- Resultado esperado: presente; depois `0`; `409`, `409`.
- Prazo: não se aplica
- Evidência: saídas.

### F07-V12 — Ingressos de F03 transicionam e ficam assim
- Cobre: X13
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X13-$RUN" 3 10); publish "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10; buy "$E" 0003
  cancel_timed "$E"; poll_since "$CANCEL_T0" "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')" 0 10; states "$E"
  sleep 45; db "SELECT floor(extract(epoch FROM clock_timestamp() - max(created_at))*1000), clock_timestamp() - max(created_at) >= interval '45 s' FROM tickets WHERE event_id='$E'"; states "$E"
  ```
- Resultado esperado: `ok: 0` em no máximo 10000 ms desde o início do cancelamento; `web|cancelled|1` e `web|refunded|1`; `<ms>|t`; as mesmas linhas. Qualquer `TIMEOUT` reprova o item.
- Prazo: transição em até 10 s; nova leitura após 45 s
- Evidência: transição: relógio monotônico desde o início do cancelamento (ms); releitura: `created_at` persistido contra `clock_timestamp()`.

### F07-V13 — API reflete o cancelamento
- Cobre: X14
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X14-$RUN" 3 10); publish "$E"
  T1=$(api_buy "$E" "a-$RUN@example.com" 0001 | jget ticketId); settle "$T1" 10; T2=$(api_buy "$E" "b-$RUN@example.com" 0003 | jget ticketId)
  cancel_timed "$E"; poll_since "$CANCEL_T0" "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')" 0 10; list | grep -c "$E"; api_buy "$E" "c-$RUN@example.com" 0001; ticket "$T1"; ticket "$T2"
  ```
- Resultado esperado: `confirmed|ms` em T1 antes do cancelamento; `303`; `ok: 0` em no máximo 10000 ms desde o início do cancelamento; `0`; `404` `event_not_available`; T1 `refunded`, T2 `cancelled`. Qualquer `TIMEOUT` reprova o item.
- Prazo: até 10 s
- Evidência: relógio monotônico do início do cancelamento ao estado final (ms) e respostas da API.

### F07-V14 — Check-in bloqueado
- Cobre: X15
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X15-$RUN" 3 10); publish "$E"; R=$(api_buy "$E" "a-$RUN@example.com" 0001); C=$(echo "$R" | jget code); T=$(echo "$R" | jget ticketId)
  settle "$T" 10; cancel "$E"; checkin "$E" "$C"; ticket "$T"
  ```
- Resultado esperado: `Evento cancelado`; consulta `refunded` e `checkedIn:false`.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas; `settle` é só espera de preparação (`processed_at` persistido).

### F07-V15 — Cenário E3 no painel
- Cobre: X16
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E3=$(new_event "E3-$RUN" 5 "50,00"); publish "$E3"
  T5=$(api_buy "$E3" "t5-$RUN@example.com" 0003 | jget ticketId); R=$(api_buy "$E3" "t6-$RUN@example.com" 0001)
  T6=$(echo "$R" | jget ticketId); C6=$(echo "$R" | jget code); settle "$T6" 8 2000 5000; ticket "$T6"
  cancel_timed "$E3"; poll_since "$CANCEL_T0" "SELECT count(*) FROM tickets WHERE event_id='$E3' AND status IN ('pending','confirmed')" 0 10
  db "SELECT ceil(extract(epoch FROM clock_timestamp() - created_at)*1000), clock_timestamp() - created_at < interval '30 s' FROM tickets WHERE id='$T5'"
  ticket "$T5"; ticket "$T6"
  sleep 45; db "SELECT floor(extract(epoch FROM clock_timestamp() - created_at)*1000), clock_timestamp() - created_at >= interval '45 s' FROM tickets WHERE id='$T5'"; ticket "$T5"; checkin "$E3" "$C6"; panel "$E3"
  ```
- Resultado esperado: T6 `confirmed|ms` com 2000 ≤ ms ≤ 5000; `303`; `ok: 0` em no máximo 10000 ms desde o início do cancelamento; `<ms>|t` (menos de 30 s de T5); T5 `cancelled`, T6 `refunded`; `<ms>|t`; T5 segue `cancelled`; `Evento cancelado`; painel `0`, `0`, `0`, `0`, `R$ 0,00`, `1`. Qualquer `TIMEOUT`, `FALHA` ou `FORA DO PRAZO` reprova o item.
- Prazo: T6 em 2 a 5 s; cancelar antes de 30 s de T5; transição em até 10 s; conferir T5 após 45 s
- Evidência: T6 e T5: timestamps persistidos (ms); transição: relógio monotônico desde o início do cancelamento (ms); respostas e painel.

### F07-V16 — Cancelar um evento não altera os demais
- Cobre: F07-C01, F07-C04
- Pré-requisitos: preparação dos dados.
- Procedimento:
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
- Resultado esperado: preparação sem `TIMEOUT`; `Entrada liberada` e `1`; cancelamento `303`; `S-unchanged` e `O-unchanged` (linha do evento, ingressos, vendas, jobs de pagamento e indicadores idênticos, para outro evento do mesmo organizador e para o de B); X `cancelled`, sem `pending` ou `confirmed`; depois os pagamentos pendentes de S e O ainda são aprovados (`ok: 3`).
- Prazo: não se aplica (instantâneos antes de 30 s das compras lentas)
- Evidência: saídas, as duas comparações e os arquivos de instantâneo (registros persistidos); `poll` é só espera limitada.

### F07-V17 — Respostas tardias de aprovação e recusa são processadas sem efeito
- Cobre: F07-C05, X13
- Pré-requisitos: preparação dos dados.
- Procedimento:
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
- Resultado esperado: teste com código `0` (ler o arquivo e confirmar os passos da seção 9 da spec, inclusive o controle que retorna `applied`); no ambiente, em cada rodada `ok: 2` (o worker reprocessou os jobs), T1 `refunded`, T2 `cancelled`, painel `0`, `0`, `0`, `0`, `R$ 0,00`, `1`, sem mudança. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (reprocessamento com espera limitada a 10 s)
- Evidência: saída do teste, `processed_at` persistido (tempo de `poll` em ms) e painéis das duas rodadas.
