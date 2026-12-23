# F02 — Avaliação 001

## Identificação

| Campo | Valor |
|---|---|
| Data e hora | 2026-12-23, itens executados de 11:08:59 a 11:09:01 (-03:00); ambiente encerrado às 11:11:21; religado às 11:12:25 para a verificação complementar 7 e encerrado de novo até 11:12:34 |
| SHA avaliado | `3f48e337e2490c64c71f4ee2229055b199e6c12e` |
| `git status --porcelain` antes dos itens | vazio |
| Contrato | `docs/features/F02-events/contract.md` (F02-V01 a F02-V08) |
| Ferramenta | Claude Code, `claude --version`: `2.1.357 (Claude Code)` |
| Modelo efetivo | Opus 5.6, ID `claude-opus-5-6`, conforme informado pela configuração da sessão; o modelo não tem outro meio de confirmar isso |
| Independência | sessão que não implementou a feature e não recebeu conclusões do implementador |

Saída registrada antes dos itens:

```text
$ git rev-parse HEAD
3f48e337e2490c64c71f4ee2229055b199e6c12e
$ git status --porcelain
(vazio)
```

## Reprodução do ambiente

- Host: Linux 5.15.153.1-microsoft-standard-WSL2 x86_64; bash 5.2.21; Node.js v26.14.0; Docker 29.5.3; Docker Compose v5.1.4; curl 8.5.0.
- Variáveis: `export COMPOSE_PROJECT_NAME=catraca_eval_f02 APP_PORT=3102 BASE_URL=http://localhost:3102`.
- Não existia volume `catraca_eval_f02_dbdata`; a subida o criou, logo o banco começou vazio. `down -v` não foi usado.
- `npm run up` levou cerca de 8 s e aproveitou camadas do cache do Docker (`CACHED`).
- A preparação dos dados e os oito procedimentos foram extraídos de `contract.md` por script, sem alteração além da indentação da lista, e executados com `source`, em ordem e no mesmo processo bash. Scripts e logs ficaram fora do repositório.

```text
$ npm run up      (final da saída)
GET http://127.0.0.1:3102/health -> 200 {"status":"ok"}
Catraca is ready at http://localhost:3102
up exit=0
```

Preparação dos dados (`RUN=1798034939-100729`), esperado três `303`:

```text
$ login a organizer.a@catraca.test ...    → 303
$ login b organizer.b@catraca.test ...    → 303
$ login p participant@catraca.test ...    → 303
```

Nas evidências, cada comando aparece com a sua saída real após `→` ou na linha seguinte. Nenhuma linha `FALHA` foi impressa. Valores de cookie não foram exibidos.

## Itens

### F02-V01 — Criação gera rascunho na lista do dono

- **Cobre:** F02-C01 (e, segundo a spec, seção 3, parte da dependência F01 → F02).
- **Esperado:** ID `evt_...`; linha com os valores informados, `10000` e `draft`; `200` e contagem maior que zero.
- **Observado:** ID `evt_u9uanq4l3dcs`; linha com os valores informados, `10000` e `draft`; `200` e contagem `1`. O início `2030-12-01T20:00` foi gravado como `23:00:00+00`, coerente com o fuso `-03:00` da spec.
- **Evidência:**

```text
$ E1=$(new_event a "E1-$RUN" 2 "100,00"); echo "$E1"
evt_u9uanq4l3dcs
$ row "$E1"
E1-1798034939-100729|2030-12-01 23:00:00+00|Porão|2|10000|draft
$ web a /organizer
200
$ grep -c "E1-$RUN" "$WORK/body.html"
1
```

- **Veredito: APROVADO**

### F02-V02 — Criação inválida é rejeitada

- **Cobre:** F02-C02.
- **Esperado:** quinze respostas `422` e contagem `0`.
- **Observado:** quinze respostas `422` e contagem `0`.
- **Evidência** (`F=2030-12-01T20:00`):

```text
$ save a /organizer/events "" $F P 2 10                              → 422
$ save a /organizer/events "BAD-$RUN" "" P 2 10                      → 422
$ save a /organizer/events "BAD-$RUN" $F "" 2 10                     → 422
$ for c in "" 0 1.5 -1 abc; do save a /organizer/events "BAD-$RUN" $F P "$c" 10; done
422
422
422
422
422
$ for v in "" 0 -1 abc; do save a /organizer/events "BAD-$RUN" $F P 2 "$v"; done
422
422
422
422
$ save a /organizer/events "BAD-$RUN" 2020-01-01T20:00 P 2 10        → 422
$ save a /organizer/events "BAD-$RUN" $F P 2147483648 10             → 422
$ save a /organizer/events "BAD-$RUN" $F P 2 "21474836,48"           → 422
$ db "SELECT count(*) FROM events WHERE name='BAD-$RUN' OR (location='P' AND name='')"
0
```

- **Veredito: APROVADO**

### F02-V03 — Edição válida persiste e inválida não altera

- **Cobre:** F02-C03.
- **Esperado:** `303`; linha com `Sala`, `3`, `12000`; seis `422`; `unchanged`.
- **Observado:** `303`; linha com `Sala`, `3`, `12000`; seis `422`; `unchanged`.
- **Evidência** (`F=2030-12-02T21:00` nas edições inválidas):

```text
$ E=$(new_event a "V03-$RUN" 2 "100,00"); echo "$E"
evt_9080ospq8gj7
$ save a "/organizer/events/$E" "V03-$RUN" 2030-12-02T21:00 Sala 3 "120,00"
303
$ before=$(row "$E"); echo "$before"
V03-1798034939-100729|2030-12-03 00:00:00+00|Sala|3|12000|draft
$ save a "/organizer/events/$E" "" $F Sala 3 10                      → 422
$ save a "/organizer/events/$E" X 2020-01-01T20:00 Sala 3 10         → 422
$ save a "/organizer/events/$E" X $F "" 3 10                         → 422
$ save a "/organizer/events/$E" X $F Sala 0 10                       → 422
$ save a "/organizer/events/$E" X $F Sala 1.5 10                     → 422
$ save a "/organizer/events/$E" X $F Sala 3 0                        → 422
$ test "$before" = "$(row "$E")" && echo unchanged
unchanged
```

- **Veredito: APROVADO**

### F02-V04 — Publicação pela URL própria de gestão

- **Cobre:** F02-C04.
- **Esperado:** `200`, `1`; `303`; status `published`; `409`.
- **Observado:** `200`, `1`; `303`; status `published`; `409`.
- **Evidência:**

```text
$ E=$(new_event a "V04-$RUN" 2 "100,00"); echo "$E"
evt_ymuddeqom06s
$ web a "/organizer/events/$E"                                       → 200
$ grep -c 'data-testid="publish-form"' "$WORK/body.html"             → 1
$ web a "/organizer/events/$E/publish" -X POST                       → 303
$ row "$E"
V04-1798034939-100729|2030-12-01 23:00:00+00|Porão|2|10000|published
$ web a "/organizer/events/$E/publish" -X POST                       → 409
```

- **Veredito: APROVADO**

### F02-V05 — Vitrine mostra publicado e não rascunho

- **Cobre:** F02-C05.
- **Esperado:** `303`; `200`, contagem maior que zero e `0`; `200`; `404`.
- **Observado:** `303`; `200`, contagens `1` e `0`; `200`; `404`.
- **Evidência:**

```text
$ E=$(new_event a "V05-$RUN" 2 "100,00"); echo "$E"
evt_azp9bjj6k9po
$ web a "/organizer/events/$E/publish" -X POST                       → 303
$ D=$(new_event a "DRAFT-$RUN" 2 10)                                 (sem saída)
$ web anon /                                                         → 200
$ grep -c "V05-$RUN" "$WORK/body.html"                               → 1
$ grep -c "DRAFT-$RUN" "$WORK/body.html"                             → 0
$ web anon "/events/$E"                                              → 200
$ web anon "/events/$D"                                              → 404
```

- **Veredito: APROVADO**

### F02-V06 — Lista e URL de gestão isoladas

- **Cobre:** F02-C06.
- **Esperado:** `303`; `200` e `0`; `404` e `0`; `403` e `0`; `303` e `0`.
- **Observado:** `303`; `200` e `0`; B `404` e `0`; participante `403` e `0`; visitante `303` e `0`.
- **Evidência:**

```text
$ E=$(new_event a "V06-$RUN" 2 "100,00"); echo "$E"
evt_q87y7sl8fkgt
$ web a "/organizer/events/$E/publish" -X POST                       → 303
$ web b /organizer                                                   → 200
$ grep -c -e "$E" -e "V06-$RUN" "$WORK/body.html"                    → 0
$ for who in b p anon; do web $who "/organizer/events/$E"; grep -c "V06-$RUN" "$WORK/body.html"; done
404
0
403
0
303
0
```

- **Veredito: APROVADO**

### F02-V07 — Requisições diretas de terceiros não alteram

- **Cobre:** F02-C07.
- **Esperado:** B `404`, `404`; participante `403`, `403`; visitante `303`, `303`; `unchanged`.
- **Observado:** B `404`, `404`; participante `403`, `403`; visitante `303`, `303`; `unchanged`.
- **Evidência:**

```text
$ D2=$(new_event a "D2-$RUN" 2 10); before=$(row "$D2")              (sem saída)
$ for who in b p anon; do
    save $who "/organizer/events/$D2" hacked 2030-12-05T20:00 X 9 1
    web $who "/organizer/events/$D2/publish" -X POST
  done
404
404
403
403
303
303
$ test "$before" = "$(row "$D2")" && echo unchanged
unchanged
```

- **Veredito: APROVADO**

### F02-V08 — Identidade e papéis de F01 isolam a gestão

- **Cobre:** X01 (critério cross-feature F01 → F02: "A gerencia E1. B, participante e visitante não obtêm dados pela gestão direta").
- **Esperado:** A recebe `200` com contagem maior que zero; dono `organizer.a@catraca.test`; `404`, `403`, `303`, todos com contagem `0`.
- **Observado:** A `200` e contagem `3`; dono `organizer.a@catraca.test`; B `404` e `0`; participante `403` e `0`; visitante `303` e `0`.
- **Evidência:**

```text
$ X=$(new_event a "X01-$RUN" 2 "100,00")                             (sem saída)
$ web a "/organizer/events/$X"                                       → 200
$ grep -c "X01-$RUN" "$WORK/body.html"                               → 3
$ db "SELECT u.email FROM events e JOIN users u ON u.id=e.owner_id WHERE e.id='$X'"
organizer.a@catraca.test
$ for who in b p anon; do web $who "/organizer/events/$X"; grep -c -e "X01-$RUN" -e "100,00" "$WORK/body.html"; done
404
0
403
0
303
0
```

- **Veredito: APROVADO**

## Verificações complementares

Feitas depois dos oito itens, no mesmo ambiente, com novo `RUN` (`1798034957-101234`; a 7 usou `1798035151-102259`). Não fazem parte do contrato e não substituem nenhum item.

1. **Motivo dos `422` na criação.** Cada um dos quinze casos de V02 devolveu a mensagem do campo inválido correspondente, por exemplo "Informe o nome do evento.", "A lotação precisa ser um número inteiro a partir de 1.", "Informe um preço em reais maior que zero." e "O início precisa estar no futuro.". Nome e local só com espaços e a data inexistente `2030-02-30T20:00` também deram `422`.
2. **Valores inválidos que V03 não testa na edição.** Início vazio; lotação vazia, `-1`, `abc` e `2147483648`; preço vazio, `-1`, `abc` e `21474836,48`: nove `422`, e a linha do evento ficou `unchanged`.
3. **Redirecionamento do visitante.** `GET` da gestão e `POST` de publicação sem sessão deram `303` para `http://localhost:3102/login`.
4. **Página de gestão.** O formulário `publish-form` aponta para `/organizer/events/{id}/publish` e deixa de aparecer depois da publicação.
5. **Vitrine.** O `<article data-event-id="...">` do evento publicado traz nome, início (`01/12/2030 às 20:00`), local e preço (`R$ 100,00`), com link para `/events/{id}`.
6. **Suíte do projeto.** `npm run gates` terminou com código 0: 14 arquivos e 178 testes Vitest, e 6 testes Playwright, todos aprovados.
7. **V07: existência de `D2` e evento publicado.** Com o ambiente religado sobre o mesmo volume, o banco mostrou que `D2` existia, pertence a A e ficou intacto, e que nenhum evento foi gravado com o nome `hacked`. A edição de um evento já publicado de A por B, participante e visitante também foi rejeitada, sem alterar a linha:

```text
$ db "SELECT e.name,e.starts_at,e.location,e.capacity,e.price_cents,e.status,u.email FROM events e JOIN users u ON u.id=e.owner_id WHERE e.name='D2-1798034939-100729'"
D2-1798034939-100729|2030-12-01 23:00:00+00|Porão|2|1000|draft|organizer.a@catraca.test
$ db "SELECT count(*) FROM events WHERE name='hacked'"
0
$ E=$(new_event a "PUB-$RUN" 2 10); echo "$E"
evt_rgxalklapt7f
$ web a "/organizer/events/$E/publish" -X POST                       → 303
$ before=$(row "$E"); echo "$before"
PUB-1798035151-102259|2030-12-01 23:00:00+00|Porão|2|1000|published
$ for who in b p anon; do save $who "/organizer/events/$E" hacked 2030-12-05T20:00 X 9 1; done
404
403
303
$ test -n "$before" && test "$before" = "$(row "$E")" && echo unchanged
unchanged
```
8. **V05: existência do rascunho `D`.** Consulta ao banco, com só o serviço `db` religado sobre o mesmo volume e encerrado às 11:19:56:

```text
$ SELECT id,name,capacity,price_cents,status FROM events WHERE name='DRAFT-1798034939-100729'
evt_ek8nuo5vxqmi|DRAFT-1798034939-100729|2|1000|draft
```

## Limitações e observações

- **Cobertura de V03.** F02-C03 fala em "qualquer valor de F02-C02", mas o item testa só seis. A verificação complementar 2 cobriu os demais, sem falha.
- **Contrato confere só o status em V02.** Um `422` pelo motivo errado passaria. A verificação complementar 1 conferiu os motivos.
- **Mensagem do limite técnico.** Lotação `2147483648` e preço `21474836,48` são rejeitados como a spec manda, mas a mensagem é a genérica ("...inteiro a partir de 1", "...maior que zero") e não informa que o valor excede o limite. Não contraria o contrato nem a spec.
- **V07 só tenta alterar um rascunho.** A edição por terceiros de um evento já publicado não está no contrato; a verificação complementar 7 a exercitou, sem falha.
- **V05, V07 e V08 não imprimem o ID criado** (`D`, `D2` e `X`). Se uma criação falhasse, o ID vazio poderia mascarar parte do resultado: em V07, `unchanged` compararia dois textos vazios, e em V05 o `404` do rascunho ocorreria de qualquer modo. Nesta execução, a existência de `D2` foi confirmada no banco (verificação complementar 7) e a de `X` pelo `200` de A e pela consulta do dono. A de `D` também foi confirmada no banco (verificação complementar 8).
- **Texto do contrato.** Em "Pré-requisitos", a frase "`limit` (`child_process`) usam apenas módulos nativos" tem erro de concordância, sem efeito na execução.
- **Construção sem cache** não foi exercitada.
- **Somente Linux (WSL2).** macOS e bash 3.2, também previstos no contrato, não foram testados.
- **Contexto lido.** Além do contrato e de `AGENTS.md`, foram lidos a spec da F02, linhas do PRD sobre F02 e X01 e o início do relatório 001 da F01, este só como referência de formato.

## Encerramento do ambiente

```text
$ docker compose down
 Container catraca_eval_f02-app-1 Removed 
 Container catraca_eval_f02-db-1 Removed 
 Network catraca_eval_f02_default Removed 
down exit=0
```

(saída resumida às linhas finais de cada recurso). O mesmo comando foi repetido após as verificações complementares 7 e 8; ao final não restou contêiner do projeto. O volume `catraca_eval_f02_dbdata` foi preservado. Nenhum recurso de outro projeto foi alterado. Antes da criação deste relatório, `git rev-parse HEAD` continuava em `3f48e337e2490c64c71f4ee2229055b199e6c12e` e `git status --porcelain` continuava vazio.

## Resumo

| Item | Cobre | Veredito |
|---|---|---|
| F02-V01 | F02-C01 | APROVADO |
| F02-V02 | F02-C02 | APROVADO |
| F02-V03 | F02-C03 | APROVADO |
| F02-V04 | F02-C04 | APROVADO |
| F02-V05 | F02-C05 | APROVADO |
| F02-V06 | F02-C06 | APROVADO |
| F02-V07 | F02-C07 | APROVADO |
| F02-V08 | X01 | APROVADO |

- Aprovados: 8. Reprovados: 0. Não executados: 0.

**Veredito geral da F02: APROVADA.**

AVALIAÇÃO F02-001 PRODUZIDA
