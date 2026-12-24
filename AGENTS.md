# AGENTS.md — Catraca

MVP de venda de ingressos para eventos pequenos. Leia este arquivo antes de qualquer tarefa.

**Estágio atual:** F01 (identidade e acesso) implementada e aprovada na avaliação independente 001 (SHA avaliado `7d8a5b710984967e6e3fc0372424fed632961f61`); F02 (eventos e vitrine) implementada e aprovada na avaliação independente 001 (SHA avaliado `3f48e337e2490c64c71f4ee2229055b199e6c12e`); F03 (compra, pagamento assíncrono e "Meus ingressos") implementada e aprovada na avaliação independente 001 (SHA avaliado `28bcfaffa01c6be0fa1607de2b4b41b98253d1e0`); F04 (API de parceiros e consulta multicanal) implementada e aprovada na avaliação independente 001 (SHA avaliado `bf4cfa8d1ec3c44fbb5a40a53fecc38d97d98bcd`); F05 (check-in na gestão) implementada e aprovada na avaliação independente 001 (SHA avaliado `ec8d53a0c29da02daff93408a8baf5e2d4e1a61f`); F04 e F05 integradas na `main` pelos PRs #1 e #2; F06 (painel integrado) implementada na `main` e aprovada na avaliação independente 001 (SHA avaliado `178454446dcddaebca3739a918275b3d4a28a5f4`); F07 (cancelamento, estornos e integração final) implementada na `main` e aprovada na avaliação independente 001 (SHA avaliado `ed6643fbe56cd11a11616e258234586a306c56b8`). A fonte oficial do estado das features é `docs/project-state.json`; este texto é apenas um resumo.

## Comandos

O host precisa só de Linux ou macOS, Docker com Compose, Git e Node.js LTS. Não rode `npm install` no host nem crie `.env`: as dependências são instaladas dentro das imagens.

| Comando | O que faz |
|---|---|
| `npm run up` | constrói, sobe `db`, `app` e `worker`, aplica migrações, roda a seed e confirma `GET /health` pelo host |
| `npm run down` | encerra tudo o que o projeto iniciou, **preservando** o volume do banco |
| `npm run gates` | tipos, build, Vitest (`catraca_test`) e Playwright (`catraca_e2e`), em contêineres; código diferente de zero em falha |
| `npm run test:file -- tests/(unit\|integration)/<arquivo>.test.ts` | roda um arquivo Vitest contra `catraca_test` |
| `docker compose exec -T app npm run seed` | repete a seed (projeto no ar) |

`gates` e `test:file` recriam os bancos de teste e devolvem o projeto como o encontraram. Não rode os dois ao mesmo tempo no mesmo projeto Compose.

Variáveis: `APP_PORT` (padrão `3100`), `COMPOSE_PROJECT_NAME` (padrão: nome da pasta), `PARTNER_API_KEY` (padrão `catraca-demo-partner-key`; vazia impede a subida). A aplicação é publicada só em `127.0.0.1`; o PostgreSQL não é publicado.

## Regras do projeto

- Código em inglês. Textos da interface em português, exatamente como no PRD e nas specs.
- O enunciado do desafio (não versionado neste repositório) prevalece em caso de divergência. Não altere `docs/PRD.md` nem os documentos de `docs/features/` sem autorização.
- Implemente uma feature por vez, na ordem das waves, só o que a fase liberada pede.
- Nada de Perl, Python, Ruby ou outro runtime obrigatório no host.
- Número de cartão completo e corpo de requisição nunca vão para log, banco ou evidência.
- Todo teste que comprova um critério leva o ID no título (`X01 ...`, `F03-C10 ...`).
- `docker compose down -v` só em ambiente de avaliação isolado e descartável, com `COMPOSE_PROJECT_NAME` próprio. Nenhum script do projeto remove volumes. Nunca rode `docker system prune` nem limpeza global.

## Convenções de implementação

Fonte: `docs/features/F01-identity/spec.md`, seção 9.

| Camada | Onde | Pode usar |
|---|---|---|
| Regras de domínio (funções puras) | `src/domain/` | TypeScript e módulos do Node; nunca Fastify ou `pg` |
| Casos de uso: transação e SQL | `src/services/`, `src/db/`, `src/features/*/service.ts` e `query.ts` | domínio e `pg`; nunca Fastify |
| HTTP e HTML | `src/web/`, `src/features/*/routes.ts` e `section.ts` | casos de uso, domínio e Fastify |

- `tests/unit/architecture.test.ts` faz essas fronteiras valerem.
- Transação: `withTransaction` (`src/db/tx.ts`), aberta no caso de uso, Read Committed.
- Migrações: arquivos `db/migrations/NNN_nome.sql`, aplicados em ordem na subida e registrados em `schema_migrations`. Um arquivo aplicado não é editado.
- Venda só por `purchaseTicket` (`src/services/purchase.ts`). Tudo que aumente a ocupação ou mude estado ou lotação bloqueia primeiro a linha do evento e conta em comando posterior (`docs/features/F03-purchase/spec.md`, seção 8).
- Seed: acrescente um passo idempotente em `seedSteps` (`src/db/seed.ts`).
- Configuração só por `src/config.ts`. `GATEWAY_TEST_DELAY_SCALE` existe apenas com `NODE_ENV=test`.
- Imports TypeScript relativos com extensão `.js` (ESM, NodeNext).
- Dependências com versão exata. Atualize o `package-lock.json` dentro de um contêiner (`node:26-alpine`, `npm install --package-lock-only`).
- A versão de `@playwright/test` é a mesma da imagem no `Dockerfile`.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD (features, grafo, waves, critérios) | `docs/PRD.md` |
| Estado do projeto | `docs/project-state.json` |
| Convenções globais | `docs/features/F01-identity/spec.md`, seção 9 |
| Spec, plano e contrato por feature | `docs/features/F0N-*/{spec,plan,contract}.md` |
| Relatórios de avaliação | `docs/features/F0N-*/evaluations/evaluation-NNN.md` (criados a partir de P04) |
| Avaliação 001 da F01 (aprovada) | [docs/features/F01-identity/evaluations/evaluation-001.md](docs/features/F01-identity/evaluations/evaluation-001.md) |
| Avaliação 001 da F02 (aprovada) | [docs/features/F02-events/evaluations/evaluation-001.md](docs/features/F02-events/evaluations/evaluation-001.md) |
| Avaliação 001 da F03 (aprovada) | [docs/features/F03-purchase/evaluations/evaluation-001.md](docs/features/F03-purchase/evaluations/evaluation-001.md) |
| Avaliação 001 da F04 (aprovada) | [docs/features/F04-partner-api/evaluations/evaluation-001.md](docs/features/F04-partner-api/evaluations/evaluation-001.md) |
| Avaliação 001 da F05 (aprovada) | [docs/features/F05-checkin/evaluations/evaluation-001.md](docs/features/F05-checkin/evaluations/evaluation-001.md) |
| Avaliação 001 da F06 (aprovada) | [docs/features/F06-dashboard/evaluations/evaluation-001.md](docs/features/F06-dashboard/evaluations/evaluation-001.md) |
| Avaliação 001 da F07 (aprovada) | [docs/features/F07-cancellation/evaluations/evaluation-001.md](docs/features/F07-cancellation/evaluations/evaluation-001.md) |
| Aplicação | `src/`, `db/migrations/` |
| Testes | `tests/{unit,integration,e2e}/` |
| Orquestração | `scripts/`, `docker-compose.yml`, `Dockerfile` |

Pastas: `F01-identity`, `F02-events`, `F03-purchase`, `F04-partner-api`, `F05-checkin`, `F06-dashboard`, `F07-cancellation`.

## Waves e paralelismo

| Wave | Features | Execução |
|---|---|---|
| W01 | F01 | sequencial |
| W02 | F02 | sequencial |
| W03 | F03 | sequencial |
| W04 | F04 e F05 | **paralela** |
| W05 | F06 | sequencial |
| W06 | F07 | sequencial |

- Uma wave só começa com a anterior aprovada e integrada.
- Na W04, cada feature tem branch, worktree, `COMPOSE_PROJECT_NAME` e `APP_PORT` próprios, partindo do mesmo SHA. A integração é por Pull Request com merge commit, sem squash nem rebase.
- A W04 foi integrada pelos PRs [#1](https://github.com/acmattos/catraca/pull/1) e [#2](https://github.com/acmattos/catraca/pull/2).

## Avaliação independente

1. Quem implementou não avalia. A avaliação roda em outra sessão ou subagente de contexto vazio, que recebe o SHA completo, o caminho do contrato e este arquivo, sem a conclusão do implementador.
2. O avaliador usa checkout limpo do SHA e ambiente isolado, executa **todos** os itens do contrato e não corrige a implementação.
3. Cada avaliação cria um relatório novo em `evaluations/evaluation-NNN.md` com data, SHA, ferramenta, modelo efetivo e, por item: esperado, observado, veredito e evidência. Item não executado não é aprovado.
4. **Relatórios são imutáveis** depois de commitados, inclusive nome e caminho, mesmo quando reprovam. Correção gera novo commit e nova avaliação integral, com outro relatório.
5. O estado aponta sempre para o relatório mais recente.

## Git e GitHub

- Peça autorização expressa e individual antes de cada `git add`, commit, push, merge, rebase, tag, abertura e merge de Pull Request, e antes de qualquer operação destrutiva. Uma autorização vale só para aquela operação.
- Nunca force push. Nunca coautoria nem atribuição de ferramenta em commits ou Pull Requests.
- Pull Requests são criados e integrados pelo responsável, na interface web.
- Preserve alterações preexistentes e não avance de fase sem autorização.
