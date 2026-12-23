# F01 — Avaliação 001

## Identificação

| Campo | Valor |
|---|---|
| Data e hora | 2026-12-22, itens executados de 20:55:18 a 20:55:38 (-03:00); ambiente encerrado até 20:57:52 |
| SHA avaliado | `7d8a5b710984967e6e3fc0372424fed632961f61` |
| `git status --porcelain` antes dos itens | vazio |
| Contrato | `docs/features/F01-identity/contract.md` (F01-V01 a F01-V08) |
| Ferramenta | Claude Code, `claude --version`: `2.1.356 (Claude Code)` |
| Modelo efetivo | Opus 5.6, ID `claude-opus-5-6`, conforme informado pela configuração da sessão; o modelo não tem outro meio de confirmar isso |
| Independência | sessão que não implementou a feature e não recebeu conclusões do implementador |

Saída registrada antes dos itens:

```text
$ git rev-parse HEAD
7d8a5b710984967e6e3fc0372424fed632961f61
$ echo "porcelain:[$(git status --porcelain)]"
porcelain:[]
```

## Reprodução do ambiente

- Host: Linux 5.15.153.1-microsoft-standard-WSL2 x86_64; bash 5.2.21; Node.js v26.14.0; Docker 29.5.3; Docker Compose v5.1.4; curl 8.5.0.
- Variáveis: `export COMPOSE_PROJECT_NAME=catraca_eval_f01 APP_PORT=3101 BASE_URL=http://localhost:3101`.
- Não existia volume `catraca_eval_f01_dbdata`; a subida o criou, logo o banco começou vazio. Não foi preciso usar `down -v`.
- Todas as camadas da imagem com cache possível saíram do cache do Docker (`CACHED`): a construção sem cache não foi exercitada.
- O bloco "Preparação dos dados" e os oito blocos de procedimento foram extraídos sem alteração de `contract.md` (só foi removida a indentação da lista) e executados com `source`, em ordem e no mesmo processo bash. O script e os logs ficaram fora do repositório.
- `RUN=1797983726-88657`.

```text
$ npm run up      (final da saída)
GET http://127.0.0.1:3101/health -> 200 {"status":"ok"}
Catraca is ready at http://localhost:3101
npm run up exit=0
```

Nas evidências, cada comando aparece seguido da sua saída real. Nenhuma linha `FALHA` foi impressa. Valores de cookie não foram exibidos.

## Itens

### F01-V01 — Cadastro cria participante que consegue entrar

- **Cobre:** F01-C01
- **Esperado:** `303`, `303`, `200` e `data-field="role">participant`.
- **Observado:** `303`, `303`, `200` e `data-field="role">participant`.
- **Veredito:** **aprovado**
- **Comandos e evidência:**

```text
signup "Nova Pessoa" "new-$RUN@example.com" "secret-$RUN"
303
login new "new-$RUN@example.com" "secret-$RUN"
303
web new /account; grep -o 'data-field="role">[a-z]*' "$WORK/body.html"
200
data-field="role">participant
```

### F01-V02 — Cadastro inválido ou duplicado não cria conta

- **Cobre:** F01-C02
- **Esperado:** cinco respostas `422` e as duas contagens iguais.
- **Observado:** cinco `422`; contagens `4` e `4`.
- **Veredito:** **aprovado**
- **Comandos e evidência:**

```text
before=$(db "SELECT count(*) FROM users")
signup "" "a-$RUN@example.com" x
422
signup "Ana" "" x
422
signup "Ana" "b-$RUN@example.com" ""
422
signup "Ana" "sem-arroba-$RUN" x
422
signup "Ana" participant@catraca.test x
422
echo "$before $(db "SELECT count(*) FROM users")"
4 4
```

### F01-V03 — Login correto abre sessão; incorreto não

- **Cobre:** F01-C03
- **Esperado:** `303` e `1`; depois `401`, `401` e contagem `0` nos dois arquivos (ou arquivo sem o cookie).
- **Observado:** `303` e `1`; `401`, `401`; contagem `0` nos dois arquivos.
- **Veredito:** **aprovado**
- **Comandos e evidência:**

```text
login p participant@catraca.test participant-password
303
grep -c catraca_session "$WORK/p.jar"
1
login bad participant@catraca.test wrong
401
login ghost "ghost-$RUN@example.com" wrong
401
grep -c catraca_session "$WORK/bad.jar" "$WORK/ghost.jar"
/tmp/tmp.GgagJmSlZm/bad.jar:0
/tmp/tmp.GgagJmSlZm/ghost.jar:0
```

### F01-V04 — Logout encerra a sessão

- **Cobre:** F01-C04
- **Esperado:** `303`; `200`, `303` e `303` (o cookie antigo não vale mais).
- **Observado:** `303`; `200`, `303` e `303`.
- **Veredito:** **aprovado**
- **Comandos e evidência:**

```text
login out participant@catraca.test participant-password
303
web out /account
200
cp "$WORK/out.jar" "$WORK/old.jar"
web out /logout -X POST
303
web old /account
303
```

### F01-V05 — Não há cadastro de organizador

- **Cobre:** F01-C05
- **Esperado:** `303`, `participant`, `200` e `0`.
- **Observado:** `303`, `participant`, `200` e `0`.
- **Veredito:** **aprovado**
- **Comandos e evidência:**

```text
curl -s -o /dev/null -w '%{http_code}\n' --data-urlencode "name=X" --data-urlencode "email=role-$RUN@example.com" --data-urlencode "password=pw" --data-urlencode "role=organizer" "$BASE_URL/signup"
303
db "SELECT role FROM users WHERE email='role-$RUN@example.com'"
participant
web anon /signup; grep -ci 'name="role"' "$WORK/body.html"
200
0
```

### F01-V06 — Seed repetível e credenciais válidas após nova subida

- **Cobre:** F01-C06
- **Esperado:** códigos `0`; exatamente três linhas (dois `organizer`, um `participant`); três respostas `303`.
- **Observado:** três códigos `0` (seed, seed, `down && up`); três linhas, com dois `organizer` e um `participant`; três `303`.
- **Veredito:** **aprovado**
- **Comandos e evidência** (a saída de contêineres e de construção do `down`/`up` está abreviada em `[...]`):

```text
docker compose exec -T app npm run seed; echo $?
> catraca@0.1.0 seed
> node dist/db/seed.js
seed: 1 step(s) applied
0
docker compose exec -T app npm run seed; echo $?
> catraca@0.1.0 seed
> node dist/db/seed.js
seed: 1 step(s) applied
0
db "SELECT email, role FROM users WHERE email LIKE '%@catraca.test' ORDER BY email"
organizer.a@catraca.test|organizer
organizer.b@catraca.test|organizer
participant@catraca.test|participant
npm run down && npm run up; echo $?
[...]
 Container catraca_eval_f01-app-1 Removed 
 Container catraca_eval_f01-db-1 Removed 
 Network catraca_eval_f01_default Removed 
[...]
 Container catraca_eval_f01-db-1 Healthy 
 Container catraca_eval_f01-app-1 Healthy 

GET http://127.0.0.1:3101/health -> 200 {"status":"ok"}
Catraca is ready at http://localhost:3101
0
login a organizer.a@catraca.test organizer-a-password
303
login b organizer.b@catraca.test organizer-b-password
303
login p participant@catraca.test participant-password
303
```

### F01-V07 — Área de organizador só para organizador

- **Cobre:** F01-C07
- **Esperado:** `303`, `303`; `200`; `403`; `303` com `location: /login`.
- **Observado:** `303`, `303`; `200`; `403`; `303` com `location: /login`.
- **Veredito:** **aprovado**
- **Comandos e evidência:**

```text
login a organizer.a@catraca.test organizer-a-password
303
login p participant@catraca.test participant-password
303
web a /organizer
200
web p /organizer
403
curl -s -o /dev/null -D - -b "$WORK/anon.jar" "$BASE_URL/organizer" | grep -iE '^(HTTP|location)' 
HTTP/1.1 303 See Other
location: /login
```

### F01-V08 — Senhas não ficam em texto claro

- **Cobre:** F01-C08
- **Esperado:** três `303`; depois `0`, `0`, `0`.
- **Observado:** três `303`; `0`, `0`, `0`.
- **Veredito:** **aprovado**
- **Comandos e evidência:**

```text
signup "Hash" "hash-$RUN@example.com" "secret-$RUN"
303
login h "hash-$RUN@example.com" "secret-$RUN"
303
login p participant@catraca.test participant-password
303
db "SELECT count(*) FROM users WHERE password_hash NOT LIKE 'scrypt\$%'"
0
db "SELECT count(*) FROM users WHERE password_hash LIKE '%participant-password%' OR password_hash LIKE '%secret-$RUN%'"
0
docker compose logs app | grep -c -e participant-password -e "secret-$RUN"
0
```

## Verificações complementares

Fora do contrato, feitas após os oito itens para descartar falsos positivos. Não alteram os vereditos.

| Verificação | Observado |
|---|---|
| Os logs lidos em V08 não estavam vazios | 25 linhas, 1 delas com `/signup` |
| Usuário criado em V08 (prefixo do hash, tamanho, papel) | `scrypt$`, `168`, `participant` |
| Total de usuários e total com prefixo `scrypt$` | `6` e `6` |
| Usuários com os e-mails recusados em V02 (`a-`, `b-`, `sem-arroba-`, vazio) | `0` |
| Cabeçalhos `Set-Cookie` na resposta de um login com senha errada | `0` |

## Encerramento

`docker compose down` (sem `-v`) no projeto `catraca_eval_f01` terminou com código `0`. Nenhum contêiner do projeto restou; o volume `catraca_eval_f01_dbdata` foi preservado. Nada de outros projetos foi removido.

## Resumo

| Item | Critério | Veredito |
|---|---|---|
| F01-V01 | F01-C01 | aprovado |
| F01-V02 | F01-C02 | aprovado |
| F01-V03 | F01-C03 | aprovado |
| F01-V04 | F01-C04 | aprovado |
| F01-V05 | F01-C05 | aprovado |
| F01-V06 | F01-C06 | aprovado |
| F01-V07 | F01-C07 | aprovado |
| F01-V08 | F01-C08 | aprovado |

- Aprovados: 8. Reprovados: 0. Não executados: 0.
- **Veredito geral da F01: APROVADA** no SHA `7d8a5b710984967e6e3fc0372424fed632961f61`.

## Observações

1. **V08 pode aprovar sem log:** `docker compose logs app | grep -c ...` também imprime `0` se o log estiver vazio ou se o comando falhar. Aqui o log tinha conteúdo, mas o contrato não exige essa checagem.
2. **V08 cobre só o log do contêiner atual:** V06 recria o `app`, então o log inspecionado não inclui os itens V01 a V05.
3. **V02 confere só o status e a contagem:** a mensagem de erro exibida no formulário e a duplicidade sob concorrência, previstas na spec, não são exercitadas pelo contrato.
4. **Estado do projeto divergente:** neste SHA, `docs/project-state.json` traz F01 como `not_started`, enquanto `AGENTS.md` diz que ela está implementada e ainda não avaliada. O arquivo não foi alterado.
5. **Fora do escopo do contrato:** `npm run gates` não é pedido por nenhum item e não foi executado; esta avaliação nada afirma sobre a suíte automatizada.
