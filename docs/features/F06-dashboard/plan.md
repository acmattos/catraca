# F06 — Plano

Spec: `spec.md` desta pasta. Só começa com F04 e F05 integradas e a W04 encerrada.

### F06-S01 — Consulta agregada
- Arquivos: `src/features/dashboard/query.ts`, `tests/integration/dashboard-query.test.ts` (títulos `X08 ...`, `X09 ...`, `X10 ...`, `X11 ...`).
- Testes: todos os status, dois canais, preços distintos, evento sem vendas.
- Dependências: F04 e F05 integradas.
- Conclusão: valores exatos em todos os casos.

### F06-S02 — Seção na gestão
- Arquivos: `src/features/dashboard/section.ts`.
- Testes: `tests/integration/dashboard-access.test.ts`.
- Dependências: F06-S01.
- Conclusão: seis indicadores para o dono; nada para terceiros.

### F06-S03 — Cenário E1, rajadas e X17
- Arquivos: `tests/e2e/dashboard.spec.ts` (título `X17 ...`).
- Testes: E1, E4/E5 e API → check-in → API → painel.
- Dependências: F06-S02.
- Conclusão: `npm run gates` com código 0.

## Condições para entregar à próxima feature

- Contrato F06 aprovado (inclusive X17 completo) e integrado à main.
- F07 encontra o painel já com Estornados e com Vagas zero em `cancelled`.
