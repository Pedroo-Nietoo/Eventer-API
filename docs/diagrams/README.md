# Architecture & Domain Diagrams

This directory contains PlantUML (`.puml`) diagrams documenting the domain model, database schema, checkout/payment flows, background cleanup jobs, and deployment architecture of **Eventer API**.

## Recommended Reading Order

| # | Diagram | Description |
| - | ------- | ----------- |
| 1 | [infrastructure-deployment.puml](./infrastructure-deployment.puml) | High-level deployment and infrastructure overview showing the NestJS API, PostgreSQL + PostGIS, Redis (cache & BullMQ), Puppeteer/Chromium, AWS (S3 + CloudFront), Stripe, and Resend. |
| 2 | [domain-class-diagram.puml](./domain-class-diagram.puml) | Domain class diagram with core entities (`User`, `Event`, `TicketType`, `Ticket`, `Order`), enums (`UserRole`, `TicketStatus`, `OrderStatus`), and their relationships. |
| 3 | [database-erd.puml](./database-erd.puml) | Entity-relationship diagram (ERD) detailing database tables, columns, data types (including PostGIS `geography(Point, 4326)`), and foreign-key relationships. |
| 4 | [order-lifecycle-status.puml](./order-lifecycle-status.puml) | State diagram illustrating the lifecycle of an `Order` (`PENDING`, `PAID`, `FAILED`, `EXPIRED`, `REFUNDED`) and the side effects of each transition. |
| 5 | [checkout-and-emission-sequence.puml](./checkout-and-emission-sequence.puml) | End-to-end sequence diagram for order creation, stock reservation, Stripe Checkout redirection, webhook handling via BullMQ, batch ticket issuance, PDF generation (Puppeteer), and email delivery (Resend). |
| 6 | [order-expiration-sequence.puml](./order-expiration-sequence.puml) | Sequence diagram for the scheduled cron job that finds stale `PENDING` orders (> 15 min), marks them `EXPIRED` inside a transaction, restores ticket stock, and expires the Stripe Checkout session. |
| 7 | [cleanup-process-architecture.puml](./cleanup-process-architecture.puml) | Component architecture of the order cleanup pipeline (`OrderExpirationCron`, `OrderExpirationService`, `DataSource`, `TicketTypesRepository`, and `StripeService`). |

## Rendering the Diagrams

You can view or export any `.puml` file using:

- The **PlantUML** extension in VS Code.
- The PlantUML CLI (`plantuml docs/diagrams/*.puml`).
- The [PlantUML online server](https://www.plantuml.com/plantuml/).
