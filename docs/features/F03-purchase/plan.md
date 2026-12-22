# F03 — Plano

Spec: `spec.md` desta pasta.

### F03-S01 — Esquema e compra atômica
- Arquivos: `db/migrations/003_tickets.sql`, `src/db/{tx,tickets}.ts`, `src/services/purchase.ts`, `src/domain/tickets/{occupancy,code,validation}.ts`.
- Testes: `tests/integration/purchase.test.ts`, `tests/integration/purchase-concurrency.test.ts`.
- Dependências: F02 integrada.
- Conclusão: 10 rodadas com exatamente 5 sucessos e 25 `sold_out`.

### F03-S02 — Gateway, aplicação do resultado e worker
- Arquivos: `src/domain/payments/gateway.ts`, `src/services/payments.ts`, `src/worker.ts`, `src/config.ts`, `docker-compose.yml`.
- Testes: `tests/unit/gateway.test.ts` (intervalos, agendamento, recusa da variável fora de `test`), `tests/integration/payments.test.ts` (repetição, ordem rápido/lento, job vencido após reinício).
- Dependências: F03-S01.
- Conclusão: testes verdes sem esperar os prazos padrão; serviço `worker` sobe com `npm run up`.

### F03-S03 — Limite de lotação na edição
- Arquivos: `src/services/events.ts`.
- Testes: `tests/integration/capacity.test.ts` (inclui concorrência com compra; título `X03 ...`).
- Dependências: F03-S01.
- Conclusão: redução abaixo das ocupadas retorna `409` sem alterar.

### F03-S04 — Compra na vitrine e Meus ingressos
- Arquivos: `src/web/storefront-routes.ts`, `src/web/ticket-routes.ts`, `src/app.ts`.
- Testes: `tests/e2e/purchase.spec.ts` (título `X02 ...`, ambiente com atraso reduzido).
- Dependências: F03-S01, F03-S02.
- Conclusão: fluxos de sucesso, recusa e esgotado verdes.

### F03-S05 — Pontos de extensão da W04
- Arquivos: `src/features/partner-api/routes.ts`, `src/features/checkin/routes.ts` (vazios), `src/app.ts`.
- Testes: `npm run gates`.
- Dependências: F03-S04.
- Conclusão: plugins registrados e gates com código 0.

## Condições para entregar à próxima feature

- Contrato F03 aprovado, integrado e publicado na main (com autorização).
- `feature/partner-api` e `feature/check-in` partem do mesmo SHA.
- F04 usa só `src/features/partner-api/`, `scripts/` e testes próprios; F05 usa só `src/features/checkin/`, `src/domain/checkin/` e testes próprios. Nenhuma das duas cria migração.
