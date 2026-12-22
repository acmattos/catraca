# F02 — Plano

Spec: `spec.md` desta pasta.

### F02-S01 — Tabela, validação e serviço de eventos
- Arquivos: `db/migrations/002_events.sql`, `src/domain/events/validation.ts`, `src/db/events.ts`, `src/services/events.ts`.
- Testes: `tests/unit/event-validation.test.ts`, `tests/integration/events.test.ts`.
- Dependências: F01 integrada.
- Conclusão: testes de R01 e de publicação verdes.

### F02-S02 — Área do organizador e página de gestão
- Arquivos: `src/web/organizer-routes.ts`, `src/web/management/{ownership,page,sections,routes}.ts`, stubs em `src/features/{checkin,dashboard,cancellation}/section.ts`, `src/app.ts`.
- Testes: `tests/integration/management-access.test.ts` (título `X01 ...`).
- Dependências: F02-S01.
- Conclusão: A opera E1; B recebe `404`, participante `403`, visitante `303`.

### F02-S03 — Vitrine e página pública
- Arquivos: `src/web/storefront-routes.ts`, `src/web/layout.ts`.
- Testes: `tests/e2e/events.spec.ts`.
- Dependências: F02-S01.
- Conclusão: publicado visível, rascunho ausente e `404`; `npm run gates` com código 0.

## Condições para entregar à próxima feature

- Contrato F02 aprovado e integrado à main.
- F03 altera `updateEvent` (limite de ocupação), a vitrine e a página pública, e registra em `src/app.ts` os stubs de rota de F04 e F05.
- A lista de seções e os três stubs existem e são chamados pela página de gestão.
