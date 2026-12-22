# F06 — Contrato de avaliação

## SHA a registrar

Registrar `git rev-parse HEAD` e confirmar `git status --porcelain` vazio.

## Pré-requisitos

- Shell: **bash 3.2 ou superior** (o do macOS serve). Abrir com `bash` e executar todos os blocos nesse bash, não em Zsh ou Fish.
- Ambiente isolado e descartável: antes de `npm run up`, `export COMPOSE_PROJECT_NAME=catraca_eval_f06 APP_PORT=3106 BASE_URL=http://localhost:3106`.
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
login() { curl -s -o /dev/null -w '%{http_code}\n' -c "$WORK/$1.jar" --data-urlencode "email=$2" --data-urlencode "password=$3" "$BASE_URL/login"; }
web() { who="$1"; route="$2"; shift 2; curl -s -o "$WORK/body.html" -w '%{http_code}\n' -b "$WORK/$who.jar" "$@" "$BASE_URL$route"; }
card() { printf '400000000000%s' "$1"; }
new_event() { curl -s -o /dev/null -D - -b "$WORK/a.jar" --data-urlencode "name=$1" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$2" --data-urlencode "price=$3" "$BASE_URL/organizer/events" | tr -d '\r' | sed -n 's/^[Ll]ocation: .*\/organizer\/events\/\(evt_[a-z0-9]*\)$/\1/p'; }
publish() { web a "/organizer/events/$1/publish" -X POST; }
edit() { web a "/organizer/events/$1" --data-urlencode "name=$2" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$3" --data-urlencode "price=$4"; }
buy() { web p "/events/$1/purchases" --data-urlencode "cardNumber=$(card "$2")"; }
code_of() { curl -s -b "$WORK/p.jar" "$BASE_URL/my-tickets" | grep -o "<tr data-testid=\"ticket\" data-event-id=\"$1\"[^>]*>" | sed -n '1s/.*data-code="\([A-Z2-9]*\)".*/\1/p'; }
api_buy() { curl -s -w '\n%{http_code}\n' -X POST "$BASE_URL/api/partner/events/$1/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$(card "$3")\"}"; }
ticket() { curl -s -w '\n%{http_code}\n' -H "X-Api-Key: $PARTNER_KEY" "$BASE_URL/api/partner/tickets/$1"; }
jget() { head -n 1 | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[process.argv[1]]))' "$1"; }
checkin() { curl -s -b "$WORK/a.jar" --data-urlencode "code=$2" "$BASE_URL/organizer/events/$1/check-in" | sed -n 's/.*data-testid="checkin-result">\([^<]*\)<.*/\1/p'; }
make_e1() {
  E1=$(new_event "E1-$1-$RUN" 2 "100,00"); publish "$E1"
  buy "$E1" 0001; C1=$(code_of "$E1")
  R=$(api_buy "$E1" "t2-$1-$RUN@example.com" 0004); echo "$R"; T2=$(echo "$R" | jget ticketId); C2=$(echo "$R" | jget code)
  api_buy "$E1" "x-$1-$RUN@example.com" 0001
  settle "$T2" 45; ticket "$T2"
  R=$(api_buy "$E1" "t3-$1-$RUN@example.com" 0001); echo "$R"; settle "$(echo "$R" | jget ticketId)" 10
  edit "$E1" "E1-$1-$RUN" 1 "100,00"
  edit "$E1" "E1-$1-$RUN" 3 "150,00"
  R=$(api_buy "$E1" "t4-$1-$RUN@example.com" 0001); echo "$R"; settle "$(echo "$R" | jget ticketId)" 10
}
t=$(now_ms); sleep 1; t=$(( $(now_ms) - t )); [ "$t" -ge 1000 ] && [ "$t" -lt 3000 ] || echo "FALHA: relógio monotônico inconsistente (${t}ms para 1 s); não executar os itens"
: > "$WORK/anon.jar"
login a organizer.a@catraca.test organizer-a-password
login b organizer.b@catraca.test organizer-b-password
login p participant@catraca.test participant-password
```

`panel` imprime, nesta ordem: `confirmed`, `pending`, `checkins`, `available`, `revenue`, `refunded`.

**Esperas limitadas:** `curl` usa `--connect-timeout 2 --max-time 10` e `db` usa `statement_timeout` de 10 s, com o processo encerrado por `limit`. Falha ou estouro imprime `FALHA` e reprova o item.

**Medição:** `poll`, `panel_wait` medem em milissegundos com relógio monotônico, do instante anterior à primeira consulta até o retorno da consulta que trouxe o resultado. Só há `ok` com resultado correto **e** tempo menor ou igual ao prazo; resultado correto fora do prazo, `TIMEOUT` ou `FALHA` reprovam. Dentro do laço, cada consulta recebe o tempo restante mais uma folga fixa de 1 s.

`settle` espera o job ser processado e imprime `status|ms`, com `ms` = `processed_at - created_at` (timestamps persistidos, sem arredondamento). Com mínimo e máximo informados, valor fora da faixa imprime `FORA DO PRAZO` e reprova; o segundo argumento é só o limite de espera, não o prazo avaliado.

## Como repetir sem depender de dados de outra sessão

Cada item cria os próprios eventos com sufixo `$RUN`; o painel é por evento. Cada item declara ou cria tudo o que usa; para repetir um item no mesmo shell, redefinir antes `RUN="$(date +%s)-$$"`.

Ambiente vazio: **somente** neste projeto descartável (`COMPOSE_PROJECT_NAME=catraca_eval_f06`), `docker compose down -v && npm run up`. Nunca descartar volumes fora de um ambiente isolado de avaliação.

## Itens

### F06-V01 — Seis indicadores em evento sem vendas
- Cobre: F06-C01
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V01-$RUN" 7 10); publish "$E"; panel "$E"
  web a "/organizer/events/$E"; grep -c -e 'Confirmados' -e 'Pendentes' -e 'Check-ins' -e 'Vagas disponíveis' -e 'Receita' -e 'Estornados' "$WORK/body.html"
  ```
- Resultado esperado: `0`, `0`, `0`, `7`, `R$ 0,00`, `0`; os seis rótulos presentes.
- Prazo: não se aplica
- Evidência: saídas.

### F06-V02 — Contagem por status
- Cobre: F06-C02
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V02-$RUN" 5 "10,00"); publish "$E"
  buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
  T=$(api_buy "$E" "a-$RUN@example.com" 0002 | jget ticketId); settle "$T" 10
  api_buy "$E" "b-$RUN@example.com" 0003
  checkin "$E" "$C"; panel "$E"
  ```
- Resultado esperado: `Entrada liberada`; confirmed `1`, pending `1`, checkins `1`, available `3`, revenue `R$ 10,00`, refunded `0`. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas e painel; `wait_code` e `settle` são só esperas de preparação (estado e `processed_at` persistidos).

### F06-V03 — Cenário E1
- Cobre: F06-C03
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  make_e1 v03
  panel "$E1"
  ```
- Resultado esperado: na ordem: `303`; `303`; `202`; `409`; T2 `declined`; `202`; redução `409`; alteração `303`; `202`; todos os `settle` sem `TIMEOUT`; painel `3`, `0`, `0`, `0`, `R$ 350,00`, `0`.
- Prazo: não se aplica (preparação com esperas limitadas a 45 s e 10 s)
- Evidência: saídas e painel; `settle` imprime `processed_at - created_at` persistido (espera de preparação).

### F06-V04 — Entradas em E1
- Cobre: F06-C04
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  make_e1 v04
  checkin "$E1" "$C1"; panel "$E1"
  checkin "$E1" "$C1"; checkin "$E1" "$C2"; checkin "$E1" ZZZZZZZZ; panel "$E1"
  ```
- Resultado esperado: `Entrada liberada`; checkins `1`; depois `Ingresso já utilizado`, `Ingresso não confirmado`, `Ingresso inválido para este evento`, e painel idêntico (`3`, `0`, `1`, `0`, `R$ 350,00`, `0`).
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas e painéis; a preparação usa `processed_at` persistido.

### F06-V05 — Rajadas do passo 15 no painel
- Cobre: F06-C05
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  C=$(card 0001)
  for r in E4 E5; do
    E=$(new_event "$r-$RUN" 5 "10,00"); publish "$E"
    seq 30 | xargs -P 30 -I{} curl --connect-timeout 2 --max-time 10 -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE_URL/api/partner/events/$E/purchases" -H "X-Api-Key: $PARTNER_KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"carga{}-$RUN@example.com\",\"cardNumber\":\"$C\"}" | sort | uniq -c
    panel_wait "$E" 'confirmed=5 *available=0 *' 10
    panel "$E"
  done
  ```
- Resultado esperado: em cada rodada 5 `202`, 25 `409`; `ok` em no máximo 10000 ms contados do fim da rajada; confirmed `5`, available `0`, revenue `R$ 50,00`. Qualquer `TIMEOUT` ou `FALHA` reprova o item.
- Prazo: painel em até 10 s após a rajada
- Evidência: contagens, linha de `panel_wait` com o tempo em ms (relógio monotônico, do fim da rajada ao retorno da leitura correta) e painel das duas rodadas.

### F06-V06 — Terceiros não veem indicadores
- Cobre: F06-C06
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "V06-$RUN" 3 10); publish "$E"
  for who in b p anon; do web $who "/organizer/events/$E"; grep -c -e 'data-metric' -e "V06-$RUN" "$WORK/body.html"; done
  ```
- Resultado esperado: `404`, `403`, `303`, todos com `0`.
- Prazo: não se aplica
- Evidência: saídas.

### F06-V07 — Somente o evento autorizado e a nova lotação
- Cobre: X08
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X08-$RUN" 2 10); publish "$E"; O=$(new_event "X08o-$RUN" 4 10); publish "$O"
  T=$(api_buy "$O" "o-$RUN@example.com" 0001 | jget ticketId); settle "$T" 10; panel "$E"
  edit "$E" "X08-$RUN" 9 10; panel "$E"
  web b "/organizer/events/$E"; grep -c 'data-metric' "$WORK/body.html"
  ```
- Resultado esperado: E com zeros e available `2` (venda de outro evento não aparece); depois available `9`; B recebe `404` e `0`.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas; `settle` é só espera de preparação (`processed_at` persistido).

### F06-V08 — Recusa libera e receita é histórica
- Cobre: X09
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X09-$RUN" 4 "100,00"); publish "$E"
  buy "$E" 0001; A=$(code_of "$E"); wait_code "$A" confirmed 10
  buy "$E" 0004; B=$(code_of "$E"); panel "$E"
  wait_code "$B" declined 45; panel "$E"
  edit "$E" "X09-$RUN" 4 "150,00"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
  buy "$E" 0003; panel "$E"
  ```
- Resultado esperado: primeiro painel confirmed `1`, pending `1`, available `2`, revenue `R$ 100,00`; segundo confirmed `1`, pending `0`, available `3`, revenue `R$ 100,00`; último confirmed `2`, pending `1`, available `1`, revenue `R$ 250,00`. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (preparação com esperas limitadas a 45 s e 10 s)
- Evidência: três leituras do painel; esperas de preparação sobre o status persistido.

### F06-V09 — Venda da API soma uma única vez
- Cobre: X10
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X10-$RUN" 3 "10,00"); publish "$E"; buy "$E" 0001
  api_buy "$E" participant@catraca.test 0001
  poll "SELECT count(*) FROM tickets WHERE event_id='$E' AND status='confirmed'" 2 10; panel "$E"
  web p /my-tickets; grep -c "data-event-id=\"$E\"" "$WORK/body.html"
  ```
- Resultado esperado: confirmed `2`, available `1`, revenue `R$ 20,00`; `200` e `1` linha em "Meus ingressos".
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: saídas; tempo de `poll` em ms só como espera de preparação.

### F06-V10 — Entrada não reduz confirmados nem receita
- Cobre: X11
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X11-$RUN" 3 "10,00"); publish "$E"; buy "$E" 0001; C=$(code_of "$E"); wait_code "$C" confirmed 10
  panel "$E"; checkin "$E" "$C"; panel "$E"
  ```
- Resultado esperado: antes `1`, `0`, `0`, `2`, `R$ 10,00`, `0`; `Entrada liberada`; depois só checkins muda para `1`.
- Prazo: não se aplica (preparação com espera limitada)
- Evidência: duas leituras; `wait_code` é só espera de preparação.

### F06-V11 — Cenário completo API, check-in e painel
- Cobre: X17
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event "X17-$RUN" 3 "10,00"); publish "$E"
  R=$(api_buy "$E" "x17-$RUN@example.com" 0001); echo "$R"; T=$(echo "$R" | jget ticketId); C=$(echo "$R" | jget code)
  settle "$T" 10; ticket "$T"; panel "$E"
  checkin "$E" "$C"; ticket "$T"; panel "$E"
  ```
- Resultado esperado: `202`; `settle` imprime `confirmed|ms`; consulta `confirmed` e `checkedIn:false`; `Entrada liberada`; consulta `confirmed` e `checkedIn:true`; checkins de `0` para `1`, confirmed `1` e revenue `R$ 10,00` inalterados. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (X17 não fixa prazo; confirmação aguardada por até 10 s)
- Evidência: respostas e duas leituras; `settle` imprime `processed_at - created_at` persistido (sem prazo avaliado).
