# F02 — Contrato de avaliação

## SHA a registrar

Registrar `git rev-parse HEAD` e confirmar `git status --porcelain` vazio.

## Pré-requisitos

- Shell: **bash 3.2 ou superior** (o do macOS serve). Abrir com `bash` e executar todos os blocos nesse bash, não em Zsh ou Fish.
- Ambiente isolado e descartável: antes de `npm run up`, `export COMPOSE_PROJECT_NAME=catraca_eval_f02 APP_PORT=3102 BASE_URL=http://localhost:3102`.
- Linux ou macOS com Docker (com Compose), Git, Node.js LTS e curl.
- O Node.js LTS no host é pré-requisito do avaliador, junto com bash, curl e Docker Compose: `limit` (`child_process`) usam apenas módulos nativos dele, sem instalar pacotes.
- Checkout limpo do SHA; comandos na raiz, no mesmo shell; `npm run up` com código 0.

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
login() { curl -s -o /dev/null -w '%{http_code}\n' -c "$WORK/$1.jar" --data-urlencode "email=$2" --data-urlencode "password=$3" "$BASE_URL/login"; }
web() { who="$1"; route="$2"; shift 2; curl -s -o "$WORK/body.html" -w '%{http_code}\n' -b "$WORK/$who.jar" "$@" "$BASE_URL$route"; }
save() { who="$1"; route="$2"; name="$3"; at="$4"; place="$5"; cap="$6"; price="$7"
  web "$who" "$route" --data-urlencode "name=$name" --data-urlencode "startsAt=$at" --data-urlencode "location=$place" --data-urlencode "capacity=$cap" --data-urlencode "price=$price"; }
new_event() { curl -s -o /dev/null -D - -b "$WORK/$1.jar" --data-urlencode "name=$2" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$3" --data-urlencode "price=$4" "$BASE_URL/organizer/events" | tr -d '\r' | sed -n 's/^[Ll]ocation: .*\/organizer\/events\/\(evt_[a-z0-9]*\)$/\1/p'; }
row() { db "SELECT name,starts_at,location,capacity,price_cents,status FROM events WHERE id='$1'"; }
: > "$WORK/anon.jar"
login a organizer.a@catraca.test organizer-a-password
login b organizer.b@catraca.test organizer-b-password
login p participant@catraca.test participant-password
```

Esperado: três `303`.

**Esperas limitadas:** `curl` usa `--connect-timeout 2 --max-time 10` e `db` usa `statement_timeout` de 10 s, com o processo encerrado por `limit`. Falha ou estouro imprime `FALHA` e reprova o item.

## Como repetir sem depender de dados de outra sessão

Todo evento leva o sufixo `$RUN` e é criado nos próprios itens. Cada item declara ou cria tudo o que usa; para repetir um item no mesmo shell, redefinir antes `RUN="$(date +%s)-$$"`.

Ambiente vazio: **somente** neste projeto descartável (`COMPOSE_PROJECT_NAME=catraca_eval_f02`), `docker compose down -v && npm run up`. Nunca descartar volumes fora de um ambiente isolado de avaliação.

## Itens

### F02-V01 — Criação gera rascunho na lista do dono
- Cobre: F02-C01
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E1=$(new_event a "E1-$RUN" 2 "100,00"); echo "$E1"
  row "$E1"
  web a /organizer; grep -c "E1-$RUN" "$WORK/body.html"
  ```
- Resultado esperado: ID `evt_...`; linha com os valores informados, `10000` e `draft`; `200` e contagem maior que zero.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F02-V02 — Criação inválida é rejeitada
- Cobre: F02-C02
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  F=2030-12-01T20:00
  save a /organizer/events "" $F P 2 10
  save a /organizer/events "BAD-$RUN" "" P 2 10
  save a /organizer/events "BAD-$RUN" $F "" 2 10
  for c in "" 0 1.5 -1 abc; do save a /organizer/events "BAD-$RUN" $F P "$c" 10; done
  for v in "" 0 -1 abc; do save a /organizer/events "BAD-$RUN" $F P 2 "$v"; done
  save a /organizer/events "BAD-$RUN" 2020-01-01T20:00 P 2 10
  save a /organizer/events "BAD-$RUN" $F P 2147483648 10
  save a /organizer/events "BAD-$RUN" $F P 2 "21474836,48"
  db "SELECT count(*) FROM events WHERE name='BAD-$RUN' OR (location='P' AND name='')"
  ```
- Resultado esperado: quinze respostas `422` (as duas últimas são valores que não cabem na representação inteira) e contagem `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F02-V03 — Edição válida persiste e inválida não altera
- Cobre: F02-C03
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V03-$RUN" 2 "100,00"); echo "$E"
  save a "/organizer/events/$E" "V03-$RUN" 2030-12-02T21:00 Sala 3 "120,00"
  before=$(row "$E"); echo "$before"
  F=2030-12-02T21:00
  save a "/organizer/events/$E" "" $F Sala 3 10
  save a "/organizer/events/$E" X 2020-01-01T20:00 Sala 3 10
  save a "/organizer/events/$E" X $F "" 3 10
  save a "/organizer/events/$E" X $F Sala 0 10
  save a "/organizer/events/$E" X $F Sala 1.5 10
  save a "/organizer/events/$E" X $F Sala 3 0
  test "$before" = "$(row "$E")" && echo unchanged
  ```
- Resultado esperado: `303`; linha com `Sala`, `3`, `12000`; seis `422`; `unchanged`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F02-V04 — Publicação pela URL própria de gestão
- Cobre: F02-C04
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V04-$RUN" 2 "100,00"); echo "$E"
  web a "/organizer/events/$E"; grep -c 'data-testid="publish-form"' "$WORK/body.html"
  web a "/organizer/events/$E/publish" -X POST
  row "$E"
  web a "/organizer/events/$E/publish" -X POST
  ```
- Resultado esperado: `200`, `1`; `303`; status `published`; `409`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F02-V05 — Vitrine mostra publicado e não rascunho
- Cobre: F02-C05
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V05-$RUN" 2 "100,00"); echo "$E"
  web a "/organizer/events/$E/publish" -X POST
  D=$(new_event a "DRAFT-$RUN" 2 10)
  web anon /; grep -c "V05-$RUN" "$WORK/body.html"; grep -c "DRAFT-$RUN" "$WORK/body.html"
  web anon "/events/$E"
  web anon "/events/$D"
  ```
- Resultado esperado: `303`; `200`, contagem maior que zero e `0`; `200`; `404`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F02-V06 — Lista e URL de gestão isoladas
- Cobre: F02-C06
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V06-$RUN" 2 "100,00"); echo "$E"
  web a "/organizer/events/$E/publish" -X POST
  web b /organizer; grep -c -e "$E" -e "V06-$RUN" "$WORK/body.html"
  for who in b p anon; do web $who "/organizer/events/$E"; grep -c "V06-$RUN" "$WORK/body.html"; done
  ```
- Resultado esperado: `303`; `200` e `0`; `404` e `0`; `403` e `0`; `303` e `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F02-V07 — Requisições diretas de terceiros não alteram
- Cobre: F02-C07
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  D2=$(new_event a "D2-$RUN" 2 10); before=$(row "$D2")
  for who in b p anon; do
    save $who "/organizer/events/$D2" hacked 2030-12-05T20:00 X 9 1
    web $who "/organizer/events/$D2/publish" -X POST
  done
  test "$before" = "$(row "$D2")" && echo unchanged
  ```
- Resultado esperado: B `404`, `404`; participante `403`, `403`; visitante `303`, `303`; `unchanged`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F02-V08 — Identidade e papéis de F01 isolam a gestão
- Cobre: X01
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  X=$(new_event a "X01-$RUN" 2 "100,00")
  web a "/organizer/events/$X"; grep -c "X01-$RUN" "$WORK/body.html"
  db "SELECT u.email FROM events e JOIN users u ON u.id=e.owner_id WHERE e.id='$X'"
  for who in b p anon; do web $who "/organizer/events/$X"; grep -c -e "X01-$RUN" -e "100,00" "$WORK/body.html"; done
  ```
- Resultado esperado: A recebe `200` com contagem maior que zero; dono `organizer.a@catraca.test`; `404`, `403`, `303`, todos com contagem `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.
