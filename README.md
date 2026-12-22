# catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups).

## Estágio atual

Só a infraestrutura está pronta: aplicação mínima com `GET /health`, PostgreSQL, mecanismos de migração e seed, e os gates. **Nenhuma funcionalidade do produto foi implementada ainda** (cadastro, eventos, compra, API de parceiros, check-in, painel e cancelamento).

## Como rodar

Pré-requisitos: Linux ou macOS com Docker (com Compose), Git e Node.js LTS. Não é preciso `npm install` nem arquivo `.env`.

```bash
npm run up     # constrói, sobe, migra, executa a seed e espera o /health
npm run gates  # tipos, build, Vitest e Playwright, em contêineres
npm run down   # encerra, preservando os dados do banco
```

Um arquivo de teste: `npm run test:file -- tests/unit/config.test.ts`.

A primeira execução baixa as imagens (a do Playwright tem alguns gigabytes).

Outra porta: `APP_PORT=3200 npm run up`. Para manter duas cópias lado a lado, dê a cada uma um `COMPOSE_PROJECT_NAME` e uma porta.

## Endereços

| O quê | Endereço |
|---|---|
| Aplicação (`$WEB`) | http://localhost:3100 |
| Verificação de saúde | http://localhost:3100/health |
| API de parceiros (`$API`) | http://localhost:3100 (rotas `/api/partner/...`, **ainda não implementadas**) |

## Credenciais

- Chave de parceiro de demonstração: `catraca-demo-partner-key` (variável `PARTNER_API_KEY`).
- Contas de organizadores e de participante: ainda não existem; serão criadas pela seed na feature F01.
- O pagamento será simulado. Nenhuma chave de pagamento é necessária.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD | [docs/PRD.md](docs/PRD.md) |
| Estado do projeto | [docs/project-state.json](docs/project-state.json) |
| Spec, plano e contrato das sete features | [docs/features/](docs/features/) |
| Instruções para agentes | [AGENTS.md](AGENTS.md) |

Relatórios de avaliação e links dos Pull Requests da wave paralela serão listados quando existirem.
