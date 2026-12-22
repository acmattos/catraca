# F05 — Contrato de avaliação

## SHA a registrar

Registrar `git rev-parse HEAD` e confirmar `git status --porcelain` vazio.

## Pré-requisitos

- Shell: **bash 3.2 ou superior** (o do macOS serve). Abrir com `bash` e executar todos os blocos nesse bash, não em Zsh ou Fish.
- Ambiente isolado e descartável: antes de `npm run up`, `export COMPOSE_PROJECT_NAME=catraca_eval_f05 APP_PORT=3105 BASE_URL=http://localhost:3105`.
- Linux ou macOS com Docker (com Compose), Git, Node.js LTS e curl.
- O Node.js LTS no host é pré-requisito do avaliador, junto com bash, curl e Docker Compose: `limit` (`child_process`) e `now_ms` (`process.hrtime.bigint()`) usam apenas módulos nativos dele, sem instalar pacotes. `now_ms` compara leituras de processos diferentes, o que depende de o relógio monotônico do Node ser o do sistema (Linux e macOS); a preparação confere isso com uma espera de 1 s e imprime `FALHA` se não conferir.
- Checkout limpo do SHA; comandos na raiz, no mesmo shell.
- `npm run up` com código 0, sem `GATEWAY_TEST_DELAY_SCALE`.
- Nenhum item usa a API de parceiros.

## Preparação dos dados

```bash
export BASE_URL="${BASE_URL:-http://localhost:3100}"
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
login() { curl -s -o /dev/null -w '%{http_code}\n' -c "$WORK/$1.jar" --data-urlencode "email=$2" --data-urlencode "password=$3" "$BASE_URL/login"; }
web() { who="$1"; route="$2"; shift 2; curl -s -o "$WORK/body.html" -w '%{http_code}\n' -b "$WORK/$who.jar" "$@" "$BASE_URL$route"; }
card() { printf '400000000000%s' "$1"; }
new_event() { curl -s -o /dev/null -D - -b "$WORK/$1.jar" --data-urlencode "name=$2" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$3" --data-urlencode "price=10" "$BASE_URL/organizer/events" | tr -d '\r' | sed -n 's/^[Ll]ocation: .*\/organizer\/events\/\(evt_[a-z0-9]*\)$/\1/p'; }
publish() { web "$1" "/organizer/events/$2/publish" -X POST; }
buy() { web p "/events/$1/purchases" --data-urlencode "cardNumber=$(card "$2")"; }
code_of() { curl -s -b "$WORK/p.jar" "$BASE_URL/my-tickets" | grep -o "<tr data-testid=\"ticket\" data-event-id=\"$1\"[^>]*>" | sed -n '1s/.*data-code="\([A-Z2-9]*\)".*/\1/p'; }
checkin() { curl -s -b "$WORK/$1.jar" --data-urlencode "code=$3" "$BASE_URL/organizer/events/$2/check-in" | sed -n 's/.*data-testid="checkin-result">\([^<]*\)<.*/\1/p'; }
state() { db "SELECT status, checked_in_at IS NOT NULL FROM tickets WHERE code='$1'"; }
t=$(now_ms); sleep 1; t=$(( $(now_ms) - t )); [ "$t" -ge 1000 ] && [ "$t" -lt 3000 ] || echo "FALHA: relógio monotônico inconsistente (${t}ms para 1 s); não executar os itens"
: > "$WORK/anon.jar"
login a organizer.a@catraca.test organizer-a-password
login b organizer.b@catraca.test organizer-b-password
login p participant@catraca.test participant-password
```

`code_of` devolve o código mais recente do participante naquele evento, como exibido em "Meus ingressos".

**Esperas limitadas:** `curl` usa `--connect-timeout 2 --max-time 10` e `db` usa `statement_timeout` de 10 s, com o processo encerrado por `limit`. Falha ou estouro imprime `FALHA` e reprova o item.

**Medição:** `poll` medem em milissegundos com relógio monotônico, do instante anterior à primeira consulta até o retorno da consulta que trouxe o resultado. Só há `ok` com resultado correto **e** tempo menor ou igual ao prazo; resultado correto fora do prazo, `TIMEOUT` ou `FALHA` reprovam. Dentro do laço, cada consulta recebe o tempo restante mais uma folga fixa de 1 s.

`settle` espera o job ser processado e imprime `status|ms`, com `ms` = `processed_at - created_at` (timestamps persistidos, sem arredondamento). Com mínimo e máximo informados, valor fora da faixa imprime `FORA DO PRAZO` e reprova; o segundo argumento é só o limite de espera, não o prazo avaliado.

## Como repetir sem depender de dados de outra sessão

Cada item cria eventos e compras com sufixo `$RUN`. Cada item declara ou cria tudo o que usa; para repetir um item no mesmo shell, redefinir antes `RUN="$(date +%s)-$$"`.

Ambiente vazio: **somente** neste projeto descartável (`COMPOSE_PROJECT_NAME=catraca_eval_f05`), `docker compose down -v && npm run up`. Nunca descartar volumes fora de um ambiente isolado de avaliação.

## Itens

### F05-V01 — Campo na gestão e entrada liberada
- Cobre: F05-C01
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V01-$RUN" 3); publish a "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
  web a "/organizer/events/$E"; grep -c 'data-testid="checkin-form"' "$WORK/body.html"
  checkin a "$E" "$C"; state "$C"
  ```
- Resultado esperado: `ok: confirmed`; `200`, `1`, `Entrada liberada`, `confirmed|t`. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas e estado persistido; `wait_code` é só espera de preparação.

### F05-V02 — Código repetido
- Cobre: F05-C02
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V02-$RUN" 1); publish a "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
  checkin a "$E" "$C"; checkin a "$E" "$C"; checkin a "$E" "$C"
  ```
- Resultado esperado: `Entrada liberada` e depois duas vezes `Ingresso já utilizado`.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas e estado persistido; `wait_code` é só espera de preparação.

### F05-V03 — Pendente ou recusado
- Cobre: F05-C03
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V03-$RUN" 3); publish a "$E"
  buy "$E" 0002; D=$(code_of "$E"); wait_code "$D" declined 10
  buy "$E" 0003; P=$(code_of "$E")
  checkin a "$E" "$P"; state "$P"; checkin a "$E" "$D"; state "$D"
  ```
- Resultado esperado: `Ingresso não confirmado` com `pending|f` e com `declined|f`. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas e estado persistido; `wait_code` é só espera de preparação.

### F05-V04 — Inexistente ou de outro evento
- Cobre: F05-C04
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E1=$(new_event a "V04a-$RUN" 4); publish a "$E1"; E2=$(new_event a "V04b-$RUN" 3); publish a "$E2"
  buy "$E1" 0001; U=$(code_of "$E1"); wait_code "$U" confirmed 10; checkin a "$E1" "$U"
  checkin a "$E2" ZZZZZZZZ
  checkin a "$E2" "$U"
  buy "$E1" 0001; C2=$(code_of "$E1"); wait_code "$C2" confirmed 10; checkin a "$E2" "$C2"; state "$C2"
  buy "$E1" 0003; P2=$(code_of "$E1"); checkin a "$E2" "$P2"; state "$P2"
  ```
- Resultado esperado: `Entrada liberada`; quatro vezes `Ingresso inválido para este evento` (inexistente, já utilizado, confirmado e pendente de outro evento); `confirmed|f` e `pending|f`. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas e estado persistido; `wait_code` é só espera de preparação.

### F05-V05 — Tentativas simultâneas
- Cobre: F05-C05
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V05-$RUN" 1); publish a "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
  seq 10 | xargs -P 10 -I{} curl --connect-timeout 2 --max-time 10 -s -o "$WORK/r{}.html" -b "$WORK/a.jar" --data-urlencode "code=$C" "$BASE_URL/organizer/events/$E/check-in"
  cat "$WORK"/r*.html | sed -n 's/.*data-testid="checkin-result">\([^<]*\)<.*/\1/p' | sort | uniq -c
  ```
- Resultado esperado: 1 `Entrada liberada` e 9 `Ingresso já utilizado`.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: contagem e estado persistido; `wait_code` é só espera de preparação.

### F05-V06 — Terceiros não fazem check-in
- Cobre: F05-C06
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V06-$RUN" 1); publish a "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
  for who in b p anon; do
    web $who "/organizer/events/$E/check-in" --data-urlencode "code=$C"
    grep -c -e "$C" -e 'checkin-result' -e "V06-$RUN" "$WORK/body.html"
  done
  state "$C"
  ```
- Resultado esperado: `404`, `403`, `303`, cada um seguido de `0`; `confirmed|f`.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas e estado persistido; `wait_code` é só espera de preparação.

### F05-V07 — Gestão de F02 restringe a entrada ao dono e ao evento
- Cobre: X06
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  EA=$(new_event a "X06A-$RUN" 1); publish a "$EA"; EB=$(new_event b "X06B-$RUN" 1); publish b "$EB"
  buy "$EB" 0001; CB=$(code_of "$EB"); wait_code "$CB" confirmed 10
  checkin a "$EA" "$CB"
  web a "/organizer/events/$EB/check-in" --data-urlencode "code=$CB"
  checkin b "$EB" "$CB"
  ```
- Resultado esperado: `Ingresso inválido para este evento`; `404`; `Entrada liberada`.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas e estado persistido; `wait_code` é só espera de preparação.

### F05-V08 — Ingresso de F03: pendente não entra, confirmado entra uma vez
- Cobre: X07
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "X07-$RUN" 1); publish a "$E"; buy "$E" 0003; C=$(code_of "$E")
  checkin a "$E" "$C"; state "$C"
  wait_code "$C" confirmed 45
  checkin a "$E" "$C"; checkin a "$E" "$C"; state "$C"
  web p /my-tickets; grep -o "data-code=\"$C\" data-status=\"[a-z]*\"" "$WORK/body.html"
  ```
- Resultado esperado: `Ingresso não confirmado`, `pending|f`; `ok: confirmed`; `Entrada liberada`, `Ingresso já utilizado`, `confirmed|t`; "Meus ingressos" com `data-status="confirmed"`. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (preparação com espera limitada a 45 s; o prazo do cartão `0003` é critério de F03)
- Evidência: status persistido e saídas; a espera de `wait_code` (tempo em ms) não avalia prazo.
