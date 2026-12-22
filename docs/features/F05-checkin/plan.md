# F05 — Plano

Spec: `spec.md` desta pasta. Branch `feature/check-in`, em paralelo com F04, com worktree, `COMPOSE_PROJECT_NAME` e `APP_PORT` próprios.

### F05-S01 — Regra de mensagens
- Arquivos: `src/domain/checkin/message.ts`, `tests/unit/checkin-message.test.ts`.
- Testes: as cinco regras e a ordem.
- Dependências: F03 integrada.
- Conclusão: primeiro commit funcional com testes verdes (conta para a sobreposição da W04).

### F05-S02 — Operação transacional
- Arquivos: `src/features/checkin/service.ts`, `tests/integration/checkin.test.ts` (títulos `X06 ...`, `X07 ...`).
- Testes: repetição, outro evento, concorrência.
- Dependências: F05-S01.
- Conclusão: exatamente uma liberação em tentativas simultâneas.

### F05-S03 — Rota e seção na gestão
- Arquivos: `src/features/checkin/{routes,section}.ts`, `tests/e2e/checkin.spec.ts`.
- Testes: mensagens literais e matriz de acesso.
- Dependências: F05-S02.
- Conclusão: `npm run gates` com código 0.

## Condições para entregar à próxima feature

- Contrato F05 aprovado, PR integrado por merge commit.
- No encerramento da W04, com F04 e F05 na main, executar a parte disponível de X17 (até a consulta com `checkedIn=true` e status `confirmed`). Não é item deste contrato e **não aprova X17**.
- F06 lê `checked_in_at`; F07 usa a operação e altera a seção para eventos cancelados.
