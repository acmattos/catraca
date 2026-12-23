# catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups).

## Estágio atual

Infraestrutura pronta e F01 (identidade e acesso) implementada e **aprovada na avaliação independente 001** (SHA avaliado `7d8a5b710984967e6e3fc0372424fed632961f61`): cadastro de participante, login, logout, papéis e contas de demonstração. F02 (criação, edição e publicação de eventos, vitrine pública e página de gestão) está implementada e **aprovada na avaliação independente 001** (SHA avaliado `3f48e337e2490c64c71f4ee2229055b199e6c12e`). F03 (compra na vitrine, reserva, preço histórico, pagamento simulado assíncrono e "Meus ingressos") está implementada e **aprovada na avaliação independente 001** (SHA avaliado `28bcfaffa01c6be0fa1607de2b4b41b98253d1e0`). **F04 a F07 não foram implementadas (API de parceiros, check-in, painel e cancelamento).**

## Como rodar

Pré-requisitos: Linux ou macOS com Docker (com Compose), Git e Node.js LTS. Não é preciso `npm install` nem arquivo `.env`.

```bash
npm run up     # constrói, sobe, migra, executa a seed e espera o /health
npm run gates  # tipos, build, Vitest e Playwright, em contêineres
npm run down   # encerra, preservando os dados do banco
```

Repetir a seed com o projeto no ar: `docker compose exec -T app npm run seed`.

Um arquivo de teste: `npm run test:file -- tests/unit/config.test.ts`.

A primeira execução baixa as imagens (a do Playwright tem alguns gigabytes).

Outra porta: `APP_PORT=3200 npm run up`. Para manter duas cópias lado a lado, dê a cada uma um `COMPOSE_PROJECT_NAME` e uma porta.

## Endereços

| O quê | Endereço |
|---|---|
| Aplicação (`$WEB`) | http://localhost:3100 |
| Vitrine de eventos | http://localhost:3100/ |
| Meus ingressos (participante) | http://localhost:3100/my-tickets |
| Criar conta de participante | http://localhost:3100/signup |
| Entrar | http://localhost:3100/login |
| Minha conta | http://localhost:3100/account |
| Área do organizador | http://localhost:3100/organizer |
| Verificação de saúde | http://localhost:3100/health |
| API de parceiros (`$API`) | http://localhost:3100 (rotas `/api/partner/...`, **ainda não implementadas**) |

## Credenciais

- Chave de parceiro de demonstração: `catraca-demo-partner-key` (variável `PARTNER_API_KEY`).
- Contas criadas pela seed (não há cadastro público de organizador):

| Papel | E-mail | Senha |
|---|---|---|
| Organizador A | `organizer.a@catraca.test` | `organizer-a-password` |
| Organizador B | `organizer.b@catraca.test` | `organizer-b-password` |
| Participante | `participant@catraca.test` | `participant-password` |

## Pagamento simulado

Nenhuma chave de pagamento é necessária. A compra responde na hora, com o ingresso `pendente` e a vaga já reservada; o serviço `worker` aplica a resposta depois (recarregue "Meus ingressos"). O número do cartão tem 16 dígitos, e o final decide:

| Final | Resultado | Prazo |
|---|---|---|
| `0001` | aprovado | 2 a 5 s |
| `0002` | recusado | 2 a 5 s |
| `0003` | aprovado | 30 a 40 s |
| `0004` | recusado | 30 a 40 s |
| outro | recusado | 2 a 5 s |

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD | [docs/PRD.md](docs/PRD.md) |
| Estado do projeto | [docs/project-state.json](docs/project-state.json) |
| Spec, plano e contrato das sete features | [docs/features/](docs/features/) |
| Instruções para agentes | [AGENTS.md](AGENTS.md) |
| Avaliação 001 da F01 (aprovada) | [docs/features/F01-identity/evaluations/evaluation-001.md](docs/features/F01-identity/evaluations/evaluation-001.md) |
| Avaliação 001 da F02 (aprovada) | [docs/features/F02-events/evaluations/evaluation-001.md](docs/features/F02-events/evaluations/evaluation-001.md) |
| Avaliação 001 da F03 (aprovada) | [docs/features/F03-purchase/evaluations/evaluation-001.md](docs/features/F03-purchase/evaluations/evaluation-001.md) |

Novos relatórios de avaliação e os links dos Pull Requests da wave paralela serão listados quando existirem.
