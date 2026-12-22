# F03 — Contrato de avaliação

## SHA a registrar

Registrar `git rev-parse HEAD` e confirmar `git status --porcelain` vazio.

## Pré-requisitos

- Shell: **bash 3.2 ou superior** (o do macOS serve). Abrir com `bash` e executar todos os blocos nesse bash, não em Zsh ou Fish.
- Ambiente isolado e descartável: antes de `npm run up`, `export COMPOSE_PROJECT_NAME=catraca_eval_f03 APP_PORT=3103 BASE_URL=http://localhost:3103`.
- Linux ou macOS com Docker (com Compose), Git, Node.js LTS e curl.
- O Node.js LTS no host é pré-requisito do avaliador, junto com bash, curl e Docker Compose: `limit` (`child_process`) e `now_ms` (`process.hrtime.bigint()`) usam apenas módulos nativos dele, sem instalar pacotes. `now_ms` compara leituras de processos diferentes, o que depende de o relógio monotônico do Node ser o do sistema (Linux e macOS); a preparação confere isso com uma espera de 1 s e imprime `FALHA` se não conferir.
- Checkout limpo do SHA; comandos na raiz, no mesmo shell.
- `npm run up` com código 0, **sem** `GATEWAY_TEST_DELAY_SCALE` e sem `NODE_ENV=test` no ambiente: os itens medem os prazos padrão.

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
login() { curl -s -o /dev/null -w '%{http_code}\n' -c "$WORK/$1.jar" --data-urlencode "email=$2" --data-urlencode "password=$3" "$BASE_URL/login"; }
web() { who="$1"; route="$2"; shift 2; curl -s -o "$WORK/body.html" -w '%{http_code}\n' -b "$WORK/$who.jar" "$@" "$BASE_URL$route"; }
card() { printf '400000000000%s' "$1"; }
new_event() { curl -s -o /dev/null -D - -b "$WORK/$1.jar" --data-urlencode "name=$2" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$3" --data-urlencode "price=$4" "$BASE_URL/organizer/events" | tr -d '\r' | sed -n 's/^[Ll]ocation: .*\/organizer\/events\/\(evt_[a-z0-9]*\)$/\1/p'; }
publish() { web a "/organizer/events/$1/publish" -X POST; }
edit() { web a "/organizer/events/$1" --data-urlencode "name=$2" --data-urlencode "startsAt=2030-12-01T20:00" --data-urlencode "location=Porão" --data-urlencode "capacity=$3" --data-urlencode "price=$4"; }
buy() { web "$1" "/events/$2/purchases" --data-urlencode "cardNumber=$(card "$3")"; }
tickets() { db "SELECT status, price_cents FROM tickets WHERE event_id='$1' ORDER BY created_at"; }
count() { db "SELECT count(*) FROM tickets WHERE event_id='$1'"; }
last() { db "SELECT id FROM tickets WHERE event_id='$1' ORDER BY created_at DESC LIMIT 1"; }
duration() { db "SELECT t.status, round(extract(epoch FROM j.processed_at - t.created_at)::numeric,2) FROM tickets t JOIN payment_jobs j ON j.ticket_id=t.id WHERE t.id='$1'"; }
t=$(now_ms); sleep 1; t=$(( $(now_ms) - t )); [ "$t" -ge 1000 ] && [ "$t" -lt 3000 ] || echo "FALHA: relógio monotônico inconsistente (${t}ms para 1 s); não executar os itens"
: > "$WORK/anon.jar"
login a organizer.a@catraca.test organizer-a-password
login p participant@catraca.test participant-password
```

Os valores `0001`, `0002`, `0003`, `0004` e `0005` abaixo são os finais do cartão. Não registrar números completos.

**Esperas limitadas:** `curl` usa `--connect-timeout 2 --max-time 10` e `db` usa `statement_timeout` de 10 s, com o processo encerrado por `limit`. Falha ou estouro imprime `FALHA` e reprova o item.

**Medição:** `poll` medem em milissegundos com relógio monotônico, do instante anterior à primeira consulta até o retorno da consulta que trouxe o resultado. Só há `ok` com resultado correto **e** tempo menor ou igual ao prazo; resultado correto fora do prazo, `TIMEOUT` ou `FALHA` reprovam. Dentro do laço, cada consulta recebe o tempo restante mais uma folga fixa de 1 s.

`settle` espera o job ser processado e imprime `status|ms`, com `ms` = `processed_at - created_at` (timestamps persistidos, sem arredondamento). Com mínimo e máximo informados, valor fora da faixa imprime `FORA DO PRAZO` e reprova; o segundo argumento é só o limite de espera, não o prazo avaliado.

## Como repetir sem depender de dados de outra sessão

Cada item cria o próprio evento com sufixo `$RUN`. Cada item declara ou cria tudo o que usa; para repetir um item no mesmo shell, redefinir antes `RUN="$(date +%s)-$$"`.

Ambiente vazio: **somente** neste projeto descartável (`COMPOSE_PROJECT_NAME=catraca_eval_f03`), `docker compose down -v && npm run up`. Nunca descartar volumes fora de um ambiente isolado de avaliação.

## Itens

### F03-V01 — Só participante compra
- Cobre: F03-C01
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V01-$RUN" 3 10); publish "$E"
  curl -s -o /dev/null -D - --data-urlencode "cardNumber=$(card 0001)" "$BASE_URL/events/$E/purchases" | grep -iE '^(HTTP|location)'
  buy a "$E" 0001
  count "$E"
  ```
- Resultado esperado: `303` com `location: /login`; `403`; `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F03-V02 — Cartão sem 16 dígitos não cria ingresso
- Cobre: F03-C02
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V02-$RUN" 1 10); publish "$E"
  for c in "" 123 400000000000001 40000000000000011 40000000000000a1; do web p "/events/$E/purchases" --data-urlencode "cardNumber=$c"; done
  count "$E"; web p "/events/$E"; grep -c 'Ingressos esgotados' "$WORK/body.html"
  ```
- Resultado esperado: cinco `422`; `0`; `200` e `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos (os valores usados são inválidos, não são cartões).

### F03-V03 — Resposta antes da conclusão do pagamento
- Cobre: F03-C03
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V03-$RUN" 1 10); publish "$E"
  curl -s -o /dev/null -w '%{http_code} %{time_total}\n' -b "$WORK/p.jar" --data-urlencode "cardNumber=$(card 0003)" "$BASE_URL/events/$E/purchases"
  tickets "$E"; db "SELECT processed_at IS NULL FROM payment_jobs WHERE ticket_id='$(last "$E")'"; web p "/events/$E"; grep -c 'Ingressos esgotados' "$WORK/body.html"
  ```
- Resultado esperado: `303` com tempo muito menor que 30 s; logo depois o ingresso está `pending` e o job sem processamento (`t`); a página mostra `Ingressos esgotados` (contagem maior que zero).
- Prazo: resposta antes do fim do pagamento (30 a 40 s)
- Evidência: status, tempo e saída da consulta.

### F03-V04 — Rascunho não aceita compra
- Cobre: F03-C04
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V04-$RUN" 2 10); buy p "$E" 0001; count "$E"
  ```
- Resultado esperado: `404` e `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F03-V05 — Aprovação nos prazos padrão mantém a vaga
- Cobre: F03-C05, F03-C13
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V05-$RUN" 2 10); publish "$E"
  buy p "$E" 0003; SLOW=$(last "$E")
  buy p "$E" 0001; FAST=$(last "$E")
  settle "$FAST" 8 2000 5000
  db "SELECT status FROM tickets WHERE id='$SLOW'"
  settle "$SLOW" 45 30000 40000
  web p "/events/$E"; grep -c 'Ingressos esgotados' "$WORK/body.html"
  ```
- Resultado esperado: o rápido imprime `confirmed|ms` com 2000 ≤ ms ≤ 5000 enquanto o lento, comprado antes, está `pending`; o lento imprime `confirmed|ms` com 30000 ≤ ms ≤ 40000; a vaga continua ocupada (contagem maior que zero). Qualquer `TIMEOUT`, `FALHA` ou `FORA DO PRAZO` reprova o item.
- Prazo: `0001` em 2 a 5 s; `0003` em 30 a 40 s
- Evidência: timestamps persistidos (`processed_at - created_at`, em ms) impressos por `settle`, e a consulta.

### F03-V06 — Recusa nos prazos padrão libera a vaga
- Cobre: F03-C06
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  for c in "0002 2000 5000" "0005 2000 5000" "0004 30000 40000"; do
    set -- $c; f=$1; lo=$2; hi=$3
    E=$(new_event a "V06-$f-$RUN" 1 10); publish "$E"; buy p "$E" $f; T=$(last "$E")
    settle "$T" 45 $lo $hi
    buy p "$E" 0001
  done
  ```
- Resultado esperado: os três `declined`; `ms` entre 2000 e 5000 para `0002` e `0005` e entre 30000 e 40000 para `0004`; a compra seguinte é aceita (`303`). Qualquer `TIMEOUT` reprova o item.
- Prazo: 2 a 5 s e 30 a 40 s
- Evidência: timestamps persistidos (`processed_at - created_at`, em ms) por final de cartão.

### F03-V07 — Intervalos, agendamento, atraso só em teste e sem chave real
- Cobre: F03-C07
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V07-$RUN" 2 10); publish "$E"
  buy p "$E" 0001; settle "$(last "$E")" 8 2000 5000
  buy p "$E" 0003; settle "$(last "$E")" 45 30000 40000
  npm run test:file -- tests/unit/gateway.test.ts; echo $?
  for s in app worker; do limit 30 docker compose exec -T $s printenv GATEWAY_TEST_DELAY_SCALE; echo "$s $?"; limit 30 docker compose exec -T $s printenv NODE_ENV; done
  limit 30 docker compose exec -T worker sh -c 'env | cut -d= -f1 | sort'
  npm run gates; echo $?
  ```
- Resultado esperado: `confirmed|ms` com 2000 ≤ ms ≤ 5000 (`0001`) e 30000 ≤ ms ≤ 40000 (`0003`); teste e gates com `0`; variável ausente (código `1`) e `NODE_ENV` `production`; nenhuma variável de chave de pagamento. Ler `tests/unit/gateway.test.ts` e confirmar que afirma os intervalos 2000–5000 e 30000–40000 por final, o vencimento agendado e a recusa da variável fora de `test`.
- Prazo: `0001` em 2 a 5 s; `0003` em 30 a 40 s, na subida padrão
- Evidência: timestamps persistidos (`processed_at - created_at`, em ms) para os prazos; saídas dos comandos e trecho do teste.

### F03-V08 — Meus ingressos e códigos únicos
- Cobre: F03-C08
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V08-$RUN" 2 10); publish "$E"; buy p "$E" 0001; T1=$(last "$E"); buy p "$E" 0002; T2=$(last "$E"); settle "$T1" 10; settle "$T2" 10
  web p /my-tickets; grep -o "<tr data-testid=\"ticket\" data-event-id=\"$E\"[^>]*>" "$WORK/body.html"
  grep -c -e "V08-$RUN" "$WORK/body.html"; grep -o -e confirmado -e recusado "$WORK/body.html" | sort | uniq -c
  db "SELECT count(*) - count(DISTINCT code) FROM tickets"
  ```
- Resultado esperado: duas linhas com códigos distintos de 8 caracteres e status `confirmed` e `declined`; nome do evento e rótulos `confirmado` e `recusado` visíveis; `0`.
- Prazo: não se aplica (preparação com espera limitada a 10 s)
- Evidência: linhas extraídas e contagens; `settle` é só espera de preparação (`processed_at` persistido).

### F03-V09 — Esgotado na vitrine
- Cobre: F03-C09
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V09-$RUN" 1 10); publish "$E"; buy p "$E" 0001
  web anon "/events/$E"; grep -c 'Ingressos esgotados' "$WORK/body.html"
  web anon /; grep -c 'Ingressos esgotados' "$WORK/body.html"
  buy p "$E" 0001; grep -c 'Ingressos esgotados' "$WORK/body.html"; count "$E"
  ```
- Resultado esperado: `200` e contagens maiores que zero; `409` com a mensagem; `1`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F03-V10 — Concorrência com conexões independentes
- Cobre: F03-C10
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  for i in 1 2 3; do npm run test:file -- tests/integration/purchase-concurrency.test.ts; echo $?; done
  ```
  Ler o teste e confirmar: banco PostgreSQL real, pool com ao menos 20 conexões, 30 compras simultâneas sem serialização artificial, lotação 5, ao menos 10 rodadas.
- Resultado esperado: três códigos `0`; cada rodada com 5 sucessos, 25 `sold_out` e 5 vagas ocupadas.
- Prazo: não se aplica
- Evidência: saídas e trecho do teste.

### F03-V11 — Lotação não fica abaixo das ocupadas
- Cobre: F03-C11
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V11-$RUN" 3 10); publish "$E"; buy p "$E" 0001; buy p "$E" 0003
  edit "$E" "V11-$RUN" 1 10
  db "SELECT capacity FROM events WHERE id='$E'"
  edit "$E" "V11-$RUN" 2 10
  edit "$E" "V11-$RUN" 4 10
  npm run test:file -- tests/integration/capacity.test.ts; echo $?
  ```
- Resultado esperado: `409`, lotação `3`; `303` (igualar às ocupadas); `303`; teste de concorrência com `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F03-V12 — Preço histórico
- Cobre: F03-C12
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V12-$RUN" 3 "100,00"); publish "$E"; buy p "$E" 0001
  edit "$E" "V12-$RUN" 3 "150,00"; buy p "$E" 0001; tickets "$E"
  ```
- Resultado esperado: primeiro ingresso `10000`, segundo `15000`.
- Prazo: não se aplica
- Evidência: saída da consulta.

### F03-V13 — Resposta repetida não altera
- Cobre: F03-C14
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V13-$RUN" 1 10); publish "$E"; buy p "$E" 0001; T=$(last "$E"); settle "$T" 10
  db "UPDATE payment_jobs SET outcome='declined', processed_at=NULL WHERE ticket_id='$T'"
  poll "SELECT count(*) FROM payment_jobs WHERE ticket_id='$T' AND processed_at IS NOT NULL" 1 5
  db "SELECT status FROM tickets WHERE id='$T'"
  ```
- Resultado esperado: `confirmed` antes; `ok` no reprocessamento; status continua `confirmed`. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (reprocessamento com espera limitada a 5 s)
- Evidência: `processed_at` persistido (tempo de `poll` impresso em ms) e status consultado.

### F03-V14 — Pendente sobrevive ao reinício
- Cobre: F03-C15
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "V14-$RUN" 1 10); publish "$E"; buy p "$E" 0003; T=$(last "$E")
  docker compose restart app worker; tickets "$E"; settle "$T" 60
  ```
- Resultado esperado: `pending` logo após o reinício; depois `confirmed`. Qualquer `TIMEOUT` reprova o item.
- Prazo: não se aplica (resolução com espera limitada a 60 s)
- Evidência: status persistido antes e depois; `settle` imprime `processed_at - created_at` em ms.

### F03-V15 — Conta nova compra e só ela vê o código
- Cobre: X02
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "X02-$RUN" 2 10); publish "$E"
  for u in n1 n2; do curl -s -o /dev/null -w '%{http_code}\n' --data-urlencode "name=$u" --data-urlencode "email=$u-$RUN@example.com" --data-urlencode "password=pw-$RUN" "$BASE_URL/signup"; login $u "$u-$RUN@example.com" "pw-$RUN"; done
  buy n1 "$E" 0001
  CODE=$(db "SELECT code FROM tickets WHERE event_id='$E'")
  web n1 /my-tickets; grep -c "$CODE" "$WORK/body.html"
  web n2 /my-tickets; grep -c -e "$CODE" -e "X02-$RUN" "$WORK/body.html"
  ```
- Resultado esperado: cadastros e logins `303`; compra `303`; n1 vê o código (contagem maior que zero); n2 recebe `200` com `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F03-V16 — Publicação, ocupação e preço atravessam de F02
- Cobre: X03
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  E=$(new_event a "X03-$RUN" 2 "100,00"); buy p "$E" 0001
  publish "$E"; buy p "$E" 0001; buy p "$E" 0001
  edit "$E" "X03-$RUN" 1 "100,00"
  edit "$E" "X03-$RUN" 3 "150,00"; buy p "$E" 0001; tickets "$E"
  ```
- Resultado esperado: `404` antes de publicar; `303`, `303`, `303`; redução `409`; `303`, `303`; preços `10000`, `10000`, `15000`.
- Prazo: não se aplica
- Evidência: saída dos comandos.
