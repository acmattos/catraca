# F04 — Plano

Spec: `spec.md` desta pasta. Branch `feature/partner-api`, em paralelo com F05, com worktree, `COMPOSE_PROJECT_NAME` e `APP_PORT` próprios.

### F04-S01 — Testes de contrato e autenticação
- Arquivos: `src/features/partner-api/{routes,auth,errors}.ts`, `tests/integration/partner-contract.test.ts`.
- Testes: `401` nas três rotas; precedência dos erros.
- Dependências: F03 integrada.
- Conclusão: primeiro commit funcional com autenticação verde (conta para a sobreposição da W04).

### F04-S02 — Listagem e consulta
- Arquivos: `src/features/partner-api/{events,tickets}.ts`.
- Testes: `tests/integration/partner-read.test.ts` (título `X04 ...`).
- Dependências: F04-S01.
- Conclusão: formatos exatos, incluindo `checkedIn` falso e `ticket_not_found`.

### F04-S03 — Compra
- Arquivos: `src/features/partner-api/purchases.ts`.
- Testes: `tests/integration/partner-purchase.test.ts`, `tests/e2e/partner-burst.spec.ts` (duas rajadas de 30).
- Dependências: F04-S01.
- Conclusão: `202`, `422`, `404`, `409` e 5/25 em duas rodadas.

### F04-S04 — Script código → ID e disputa multicanal
- Arquivos: `scripts/ticket-id-by-code.sh`, `tests/integration/multichannel.test.ts` (título `X05 ...`).
- Testes: o arquivo acima e execução manual do script.
- Dependências: F04-S02, F04-S03.
- Conclusão: script com os três códigos de saída e `npm run gates` com código 0.

## Condições para entregar à próxima feature

- Contrato F04 aprovado, PR integrado por merge commit.
- No encerramento da W04, com F04 e F05 na main e gates verdes, executar a parte disponível de X17 (compra pela API → confirmação → consulta `checkedIn=false` → check-in na gestão → consulta `checkedIn=true`, status `confirmed`). Não é item deste contrato e **não aprova X17**.
- F06 encontra as vendas do canal `partner` em `tickets`; F07, as três rotas.
