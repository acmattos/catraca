# F07 — Plano

Spec: `spec.md` desta pasta.

### F07-S01 — Transação de cancelamento
- Arquivos: `src/features/cancellation/service.ts`, `tests/integration/cancellation.test.ts` (títulos `X12 ...`, `X13 ...`), `tests/integration/late-gateway.test.ts`.
- Testes: transições, concorrência com compra, pagamento e check-in; isolamento (cancelar um evento não altera outro do mesmo organizador nem de outro: eventos, ingressos, vendas, jobs de pagamento e indicadores); zero linhas atualizadas sem efeito. Em `tests/integration/late-gateway.test.ts`, as respostas tardias de aprovação e recusa da seção 9 da spec.
- Dependências: F06 integrada.
- Conclusão: nenhuma linha `pending` ou `confirmed` após cancelar, em rodadas repetidas.

### F07-S02 — Rota, seção e bloqueios de tela
- Arquivos: `src/features/cancellation/{routes,section}.ts`, `src/app.ts`, `src/web/management/page.ts`, `src/services/events.ts`, `src/features/checkin/section.ts`.
- Testes: `tests/integration/cancellation-access.test.ts`.
- Dependências: F07-S01.
- Conclusão: sem edição, publicação ou campo de check-in no cancelado.

### F07-S03 — Integração entre canais
- Arquivos: `tests/integration/cancellation.test.ts` (títulos `X14 ...`, `X15 ...`, `X16 ...`), `tests/e2e/cancellation.spec.ts`.
- Testes: passos 12 a 14 do Fluxo do avaliador.
- Dependências: F07-S02.
- Conclusão: `npm run gates` com código 0 e X01 a X17 presentes na saída.

## Condições para entregar à próxima feature

- Não há feature seguinte. Para a P10: contrato F07 aprovado, integrado à main, gates verdes e último relatório de cada feature sem item reprovado.
