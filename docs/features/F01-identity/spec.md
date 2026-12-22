# F01 — Identidade, sessão, papéis e seed: spec

Fontes: `docs/PRD.md` (F01) e o enunciado. Este arquivo também define as **convenções globais** usadas pelas sete features.

## 1. Fronteiras

- Dentro: cadastro de participante, login, logout, sessão, papéis, proteção por papel, entrada da área de organizador, página da conta e contas da seed.
- Fora: cadastro de organizador, recuperação ou troca de senha, eventos (F02), ingressos (F03).
- Pré-existente: o harness da P03 (compose, `npm run up|down|gates`, executor de migrações, mecanismo de seed), construído segundo a seção 9.

## 2. Interfaces fornecidas

- **F01.P1** — identidade autenticada: decorator `request.user: { id, name, email, role } | null`, preenchido por hook em `src/web/session.ts`.
- **F01.P2** — `requireRole('organizer' | 'participant')` em `src/web/guards.ts` (preHandler) e a rota `GET /organizer`.
- **F01.P3** — rotas web:
  - `GET /signup`, `POST /signup` (campos `name`, `email`, `password`): sucesso `303 /login`;
  - `GET /login`, `POST /login` (`email`, `password`): sucesso `303` para `/organizer` (organizador) ou `/account` (participante);
  - `POST /logout`: `303 /`;
  - `GET /account`: nome, e-mail e papel do usuário autenticado, em `<dd data-field="role">participant</dd>`.
- **F01.P4** — `npm run seed` (`src/db/seed.ts`) cria as três contas da seção 7.

## 3. Interfaces consumidas

Nenhuma de outra feature. O PRD não define dependência de entrada para F01.

## 4. Persistência

Migração `db/migrations/001_identity.sql`:

- `users(id text PK, name text NOT NULL, email text NOT NULL UNIQUE, password_hash text NOT NULL, role text NOT NULL CHECK (role IN ('organizer','participant')), created_at timestamptz NOT NULL DEFAULT clock_timestamp())`
- `sessions(token_hash text PK, user_id text NOT NULL REFERENCES users, expires_at timestamptz NOT NULL)`

O e-mail é gravado sem espaços nas pontas e em minúsculas; login compara do mesmo modo.

## 5. Erros

- Cadastro com campo vazio, e-mail mal formado ou já usado: `422` com o formulário e a mensagem; nada é criado. A duplicidade é decidida pela restrição `UNIQUE`, inclusive sob concorrência.
- Login inválido: `401`, mensagem `E-mail ou senha inválidos` (igual para e-mail inexistente e senha errada), sem `Set-Cookie`.

## 6. Invariantes

- Cadastro pelo produto cria sempre `participant`; o campo `role` enviado é ignorado.
- Organizadores só nascem da seed.
- Nenhuma senha é persistida ou registrada em log em texto claro.
- A seed é idempotente (`INSERT ... ON CONFLICT (email) DO NOTHING`).

## 7. Autorização e contas da seed

| Situação | Resposta |
|---|---|
| visitante em rota protegida | `303 /login` |
| autenticado com papel errado | `403` |
| papel correto | segue |

Contas (também documentadas no README):

- Organizador A: `organizer.a@catraca.test` / `organizer-a-password`
- Organizador B: `organizer.b@catraca.test` / `organizer-b-password`
- Participante: `participant@catraca.test` / `participant-password`

## 8. Decisões técnicas

- **Hash:** `crypto.scrypt` do Node, sal aleatório de 16 bytes, formato `scrypt$<sal hex>$<hash hex>`; comparação com `timingSafeEqual`. Evita dependência nativa.
- **Sessão no servidor:** token aleatório de 32 bytes no cookie `catraca_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`, sem `Secure` porque o ambiente é HTTP local), validade de 7 dias; o banco guarda só o SHA-256 do token. Permite invalidar no logout e sobrevive a reinícios.
- **CSRF:** `SameSite=Lax` impede o envio do cookie em `POST` vindo de outro site; suficiente para o MVP local.
- **HTML:** funções TypeScript que devolvem texto, com escape obrigatório de todo dado dinâmico (`src/web/layout.ts`). Formulários `application/x-www-form-urlencoded` (`@fastify/formbody`, `@fastify/cookie`).

## 9. Convenções globais

### 9.1 Stack e processos

- TypeScript, Node.js 26 LTS (imagem `node:26-alpine`), Fastify, HTML no servidor, PostgreSQL 19 (imagem `postgres:19-alpine`), driver `pg` com SQL explícito, Vitest e Playwright.
- Monólito modular: `src/app.ts`, `src/server.ts`, `src/worker.ts`, `src/config.ts`, `src/db/`, `src/domain/<área>/`, `src/services/`, `src/features/<feature>/`, `src/web/`.
- Serviços do compose: `db` (volume nomeado com escopo do projeto, sem nome fixo; porta não publicada no host), `app` e `worker` (a partir de F03). Banco `catraca`, usuário `catraca`.
- Perfil de testes, sem tocar no banco `catraca`:
  - `test` (`node:26-alpine`): tipos, build e Vitest, no banco `catraca_test`, sem worker em execução contra ele;
  - `app-test` e `worker-test`: a aplicação com `NODE_ENV=test` e atraso reduzido, no banco `catraca_e2e`;
  - `e2e`: imagem oficial do Playwright `mcr.microsoft.com/playwright:v1.66.1-noble`, que já traz os navegadores, contra `app-test`. `@playwright/test` é fixado em `1.66.1`, a mesma versão da imagem.

### 9.1.1 Fronteiras de código

| Camada | Onde | Pode usar |
|---|---|---|
| Regras de domínio (funções puras) | `src/domain/` | só TypeScript e módulos padrão do Node; **nunca** Fastify ou `pg` |
| Casos de uso: transação e SQL | `src/services/`, `src/db/`, `src/features/*/service.ts` e `query.ts` | domínio e `pg`; nunca Fastify |
| HTTP e HTML | `src/web/`, `src/features/*/routes.ts` e `section.ts` | casos de uso, domínio e Fastify |

A transação é aberta e encerrada no caso de uso (`withTransaction`, `src/db/tx.ts`). Não há interfaces de repositório, injeção de dependência nem outras camadas. `tests/unit/architecture.test.ts` falha se `src/domain/` importar `fastify` ou `pg`.
- O `app` aplica migrações (tabela `schema_migrations`), roda a seed e só então passa em `GET /health` (`200`).

### 9.2 Comandos (entregues pela P03)

- `npm run up`: constrói, sobe e aguarda a prontidão, sem `npm install` nem `.env` no host.
- `npm run down`: encerra tudo, **preservando** o volume do banco. É o único encerramento dos fluxos normais.
- `docker compose down -v` (ou qualquer descarte de volume) é permitido **somente** em ambiente de avaliação isolado e descartável, com `COMPOSE_PROJECT_NAME` próprio (`catraca_eval_...`). Nenhum script do projeto o executa.
- `npm run gates`: verificação de tipos, build, testes Vitest (unidade e integração com banco real, no `test`) e Playwright (no `e2e`), em contêineres, com saída verbosa e código de saída diferente de zero em falha.
- `npm run test:file -- <caminho>`: roda um arquivo de teste em contêiner contra `catraca_test`.
- `docker compose exec -T app npm run seed`: repete a seed.

Todo teste que comprova um critério tem o ID no título (ex.: `X01 organizer B cannot read event`, `F03-C10 ...`).

### 9.3 Variáveis de ambiente

| Variável | Padrão | Uso |
|---|---|---|
| `APP_PORT` | `3100` | porta publicada no host |
| `DATABASE_URL` | definido no compose | conexão com o PostgreSQL |
| `PARTNER_API_KEY` | `catraca-demo-partner-key` | chave da API de parceiros (documentada no README) |
| `NODE_ENV` | `production` | `test` apenas no perfil de testes |
| `GATEWAY_TEST_DELAY_SCALE` | **ausente** | só testes: fator em (0,1] aplicado aos atrasos do gateway; com `NODE_ENV` diferente de `test`, o processo recusa iniciar se ela existir |

Nenhuma chave de pagamento existe.

### 9.4 Modelo de erros

- Web: `303` após `POST` bem-sucedido (exceto check-in, que responde `200`); `422` entrada inválida; `401` credencial errada; `403` papel errado; `404` inexistente ou de outro proprietário (não revela a existência); `409` conflito de estado ou lotação.
- API: corpo `{"error":"<código>"}` (F04). Falha inesperada: `500` `{"error":"internal_error"}` na API e página genérica na web.
- Corpos de requisição e números de cartão nunca vão para log.

### 9.5 Formatos

- IDs: prefixo (`usr_`, `evt_`, `tkt_`) mais 12 caracteres `[a-z0-9]` aleatórios.
- Dinheiro: inteiro em centavos; na tela `R$ 350,00`, com espaço comum (U+0020).
- Tempo: `timestamptz`; fuso único do produto `-03:00`.

### 9.6 Esquema-base

Cada tabela é criada pela migração da feature indicada.

- `users`, `sessions` — F01, `001_identity.sql` (seção 4).
- `events(id text PK, owner_id text NOT NULL REFERENCES users, name text NOT NULL, starts_at timestamptz NOT NULL, location text NOT NULL, capacity integer NOT NULL CHECK (capacity >= 1), price_cents integer NOT NULL CHECK (price_cents > 0), status text NOT NULL CHECK (status IN ('draft','published','cancelled')), created_at timestamptz NOT NULL DEFAULT clock_timestamp())` — F02, `002_events.sql`.
- `tickets(id text PK, code text NOT NULL UNIQUE, event_id text NOT NULL REFERENCES events, channel text NOT NULL CHECK (channel IN ('web','partner')), participant_id text REFERENCES users, buyer_email text, price_cents integer NOT NULL CHECK (price_cents > 0), status text NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','refunded')), checked_in_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp())`, com `CHECK ((channel='web' AND participant_id IS NOT NULL AND buyer_email IS NULL) OR (channel='partner' AND participant_id IS NULL AND buyer_email IS NOT NULL))` e `CHECK (checked_in_at IS NULL OR status IN ('confirmed','refunded'))`; índice `(event_id, status)` — F03, `003_tickets.sql`.
- `payment_jobs(ticket_id text PK REFERENCES tickets, outcome text NOT NULL CHECK (outcome IN ('approved','declined')), due_at timestamptz NOT NULL, processed_at timestamptz)`, índice parcial em `due_at WHERE processed_at IS NULL` — F03, `003_tickets.sql`.

F04 a F07 não criam migrações.
