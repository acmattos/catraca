# F01 — Plano

Base: harness da P03 aprovado. Spec: `spec.md` desta pasta.

### F01-S01 — Migração de identidade e hash de senha
- Arquivos: `db/migrations/001_identity.sql`, `src/domain/identity/password.ts`, `src/db/users.ts`, `tests/unit/architecture.test.ts`.
- Testes: `tests/unit/password.test.ts`; `tests/integration/users.test.ts` (e-mail duplicado concorrente).
- Dependências: harness da P03.
- Conclusão: migração aplicada em banco vazio e testes verdes.

### F01-S02 — Seed das três contas
- Arquivos: `src/db/seed.ts`.
- Testes: `tests/integration/seed.test.ts` (executar duas vezes, três usuários).
- Dependências: F01-S01.
- Conclusão: `npm run seed` repetido sai com código 0 sem duplicar.

### F01-S03 — Sessão, login e logout
- Arquivos: `src/web/session.ts`, `src/web/layout.ts`, `src/web/auth-routes.ts`, `src/app.ts`.
- Testes: `tests/integration/auth.test.ts`.
- Dependências: F01-S01.
- Conclusão: cookie criado no login, inválido após logout; credencial errada sem cookie.

### F01-S04 — Cadastro de participante
- Arquivos: `src/web/auth-routes.ts`.
- Testes: `tests/integration/signup.test.ts` (inválidos, duplicado, `role` ignorado).
- Dependências: F01-S03.
- Conclusão: testes de F01-C01, C02 e C05 verdes.

### F01-S05 — Guarda por papel, área de organizador e conta
- Arquivos: `src/web/guards.ts`, `src/web/organizer-routes.ts`, `src/web/account-routes.ts`.
- Testes: `tests/e2e/identity.spec.ts`.
- Dependências: F01-S03.
- Conclusão: matriz de acesso da spec (seção 7) verde e `npm run gates` com código 0.

## Condições para entregar à próxima feature

- Contrato F01 aprovado por avaliador independente e integrado à main.
- `request.user`, `requireRole`, `GET /organizer` e as três contas da seed disponíveis para F02.
- Arquivos compartilhados que F02 altera: `src/app.ts`, `src/web/layout.ts`, `src/web/organizer-routes.ts`.
