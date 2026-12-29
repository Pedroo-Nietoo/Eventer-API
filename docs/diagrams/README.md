# Diagramas de Arquitetura e Domínio

Este diretório contém diagramas em PlantUML (`.puml`) que documentam o modelo de domínio, o esquema do banco de dados, os fluxos de checkout e pagamento, os jobs de limpeza em segundo plano e a arquitetura de implantação da **Eventer API**.

## Ordem de Leitura Recomendada

| # | Diagrama | Descrição |
| - | -------- | --------- |
| 1 | [infrastructure-deployment.puml](./infrastructure-deployment.puml) | Visão geral de infraestrutura e implantação exibindo a API NestJS, PostgreSQL + PostGIS, Redis (cache e BullMQ), Puppeteer/Chromium, AWS (S3 + CloudFront), Stripe e Resend. |
| 2 | [domain-class-diagram.puml](./domain-class-diagram.puml) | Diagrama de classes de domínio com as entidades principais (`User`, `Event`, `TicketType`, `Ticket`, `Order`), enums (`UserRole`, `TicketStatus`, `OrderStatus`) e seus relacionamentos. |
| 3 | [database-erd.puml](./database-erd.puml) | Diagrama entidade-relacionamento (ERD) detalhando tabelas, colunas, tipos de dados (incluindo `geography(Point, 4326)` do PostGIS) e chaves estrangeiras. |
| 4 | [order-lifecycle-status.puml](./order-lifecycle-status.puml) | Diagrama de estados ilustrando o ciclo de vida de um `Order` (`PENDING`, `PAID`, `FAILED`, `EXPIRED`, `REFUNDED`) e os efeitos colaterais de cada transição. |
| 5 | [checkout-and-emission-sequence.puml](./checkout-and-emission-sequence.puml) | Diagrama de sequência ponta a ponta da criação do pedido, reserva de estoque, redirecionamento para o Stripe Checkout, processamento de webhooks via BullMQ, emissão de ingressos em lote, geração de PDF (Puppeteer) e envio de e-mail (Resend). |
| 6 | [order-expiration-sequence.puml](./order-expiration-sequence.puml) | Diagrama de sequência do Cron Job agendado que identifica pedidos `PENDING` antigos (> 15 min), marca-os como `EXPIRED` em transação, devolve o estoque e expira a sessão no Stripe Checkout. |
| 7 | [cleanup-process-architecture.puml](./cleanup-process-architecture.puml) | Arquitetura de componentes do fluxo de limpeza de pedidos (`OrderExpirationCron`, `OrderExpirationService`, `DataSource`, `TicketTypesRepository` e `StripeService`). |

## Como Renderizar os Diagramas

Você pode visualizar ou exportar qualquer arquivo `.puml` usando:

- A extensão **PlantUML** no VS Code.
- A CLI do PlantUML (`plantuml docs/diagrams/*.puml`).
- O [servidor online do PlantUML](https://www.plantuml.com/plantuml/).
