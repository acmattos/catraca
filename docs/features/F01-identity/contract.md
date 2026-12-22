# F01 — Contrato de avaliação

## SHA a registrar

Antes de qualquer item, registrar no relatório a saída de `git rev-parse HEAD` e confirmar que `git status --porcelain` é vazio.

## Pré-requisitos

- Shell: **bash 3.2 ou superior** (o do macOS serve). Abrir com `bash` e executar todos os blocos nesse bash, não em Zsh ou Fish.
- Ambiente isolado e descartável: antes de `npm run up`, `export COMPOSE_PROJECT_NAME=catraca_eval_f01 APP_PORT=3101 BASE_URL=http://localhost:3101`.
- Linux ou macOS com Docker (com Compose), Git, Node.js LTS e curl.
- O Node.js LTS no host é pré-requisito do avaliador, junto com bash, curl e Docker Compose: `limit` (`child_process`) usam apenas módulos nativos dele, sem instalar pacotes.
- Checkout limpo do SHA avaliado; todos os comandos rodam na raiz do repositório, no mesmo shell.
- `npm run up` concluído com código 0.

## Preparação dos dados

Só as contas da seed e contas criadas aqui. Definir no shell:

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
signup() { curl -s -o "$WORK/body.html" -w '%{http_code}\n' --data-urlencode "name=$1" --data-urlencode "email=$2" --data-urlencode "password=$3" "$BASE_URL/signup"; }
: > "$WORK/anon.jar"
```

**Esperas limitadas:** `curl` usa `--connect-timeout 2 --max-time 10` e `db` usa `statement_timeout` de 10 s, com o processo encerrado por `limit`. Falha ou estouro imprime `FALHA` e reprova o item.

## Como repetir sem depender de dados de outra sessão

Os e-mails criados levam o sufixo `$RUN`; repetir os itens em outro shell gera outro sufixo. Cada item declara ou cria tudo o que usa; para repetir um item no mesmo shell, redefinir antes `RUN="$(date +%s)-$$"`.

Ambiente vazio: **somente** neste projeto descartável (`COMPOSE_PROJECT_NAME=catraca_eval_f01`), `docker compose down -v && npm run up`. Nunca descartar volumes fora de um ambiente isolado de avaliação.

## Itens

### F01-V01 — Cadastro cria participante que consegue entrar
- Cobre: F01-C01
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  signup "Nova Pessoa" "new-$RUN@example.com" "secret-$RUN"
  login new "new-$RUN@example.com" "secret-$RUN"
  web new /account; grep -o 'data-field="role">[a-z]*' "$WORK/body.html"
  ```
- Resultado esperado: `303`, `303`, `200` e `data-field="role">participant`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F01-V02 — Cadastro inválido ou duplicado não cria conta
- Cobre: F01-C02
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  before=$(db "SELECT count(*) FROM users")
  signup "" "a-$RUN@example.com" x
  signup "Ana" "" x
  signup "Ana" "b-$RUN@example.com" ""
  signup "Ana" "sem-arroba-$RUN" x
  signup "Ana" participant@catraca.test x
  echo "$before $(db "SELECT count(*) FROM users")"
  ```
- Resultado esperado: cinco respostas `422` e as duas contagens iguais.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F01-V03 — Login correto abre sessão; incorreto não
- Cobre: F01-C03
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  login p participant@catraca.test participant-password
  grep -c catraca_session "$WORK/p.jar"
  login bad participant@catraca.test wrong
  login ghost "ghost-$RUN@example.com" wrong
  grep -c catraca_session "$WORK/bad.jar" "$WORK/ghost.jar"
  ```
- Resultado esperado: `303` e `1`; depois `401`, `401` e contagem `0` nos dois arquivos (ou arquivo sem o cookie).
- Prazo: não se aplica
- Evidência: saída dos comandos, sem o valor do cookie.

### F01-V04 — Logout encerra a sessão
- Cobre: F01-C04
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  login out participant@catraca.test participant-password
  web out /account
  cp "$WORK/out.jar" "$WORK/old.jar"
  web out /logout -X POST
  web old /account
  ```
- Resultado esperado: `303`; `200`, `303` e `303` (o cookie antigo não vale mais).
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F01-V05 — Não há cadastro de organizador
- Cobre: F01-C05
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' --data-urlencode "name=X" --data-urlencode "email=role-$RUN@example.com" --data-urlencode "password=pw" --data-urlencode "role=organizer" "$BASE_URL/signup"
  db "SELECT role FROM users WHERE email='role-$RUN@example.com'"
  web anon /signup; grep -ci 'name="role"' "$WORK/body.html"
  ```
- Resultado esperado: `303`, `participant`, `200` e `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F01-V06 — Seed repetível e credenciais válidas após nova subida
- Cobre: F01-C06
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  docker compose exec -T app npm run seed; echo $?
  docker compose exec -T app npm run seed; echo $?
  db "SELECT email, role FROM users WHERE email LIKE '%@catraca.test' ORDER BY email"
  npm run down && npm run up; echo $?
  login a organizer.a@catraca.test organizer-a-password
  login b organizer.b@catraca.test organizer-b-password
  login p participant@catraca.test participant-password
  ```
- Resultado esperado: códigos `0`; exatamente três linhas (dois `organizer`, um `participant`); três respostas `303`.
- Prazo: não se aplica
- Evidência: saída dos comandos.

### F01-V07 — Área de organizador só para organizador
- Cobre: F01-C07
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  login a organizer.a@catraca.test organizer-a-password
  login p participant@catraca.test participant-password
  web a /organizer
  web p /organizer
  curl -s -o /dev/null -D - -b "$WORK/anon.jar" "$BASE_URL/organizer" | grep -iE '^(HTTP|location)' 
  ```
- Resultado esperado: `303`, `303`; `200`; `403`; `303` com `location: /login`.
- Prazo: não se aplica
- Evidência: status e cabeçalhos.

### F01-V08 — Senhas não ficam em texto claro
- Cobre: F01-C08
- Pré-requisitos: preparação dos dados.
- Procedimento:
  ```bash
  signup "Hash" "hash-$RUN@example.com" "secret-$RUN"
  login h "hash-$RUN@example.com" "secret-$RUN"
  login p participant@catraca.test participant-password
  db "SELECT count(*) FROM users WHERE password_hash NOT LIKE 'scrypt\$%'"
  db "SELECT count(*) FROM users WHERE password_hash LIKE '%participant-password%' OR password_hash LIKE '%secret-$RUN%'"
  docker compose logs app | grep -c -e participant-password -e "secret-$RUN"
  ```
- Resultado esperado: três `303`; depois `0`, `0`, `0`.
- Prazo: não se aplica
- Evidência: saída dos comandos.
