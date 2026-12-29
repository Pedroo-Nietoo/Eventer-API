[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=Pedroo-Nietoo_Eventer-API&metric=alert_status&token=4fb6cbaab02a304080d642a465504391ac180fd4)](https://sonarcloud.io/summary/new_code?id=Pedroo-Nietoo_Eventer-API)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=Pedroo-Nietoo_Eventer-API&metric=coverage&token=4fb6cbaab02a304080d642a465504391ac180fd4)](https://sonarcloud.io/summary/new_code?id=Pedroo-Nietoo_Eventer-API)
[![Reliability Rating](https://sonarcloud.io/api/project_badges/measure?project=Pedroo-Nietoo_Eventer-API&metric=reliability_rating&token=4fb6cbaab02a304080d642a465504391ac180fd4)](https://sonarcloud.io/summary/new_code?id=Pedroo-Nietoo_Eventer-API)
[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=Pedroo-Nietoo_Eventer-API&metric=security_rating&token=4fb6cbaab02a304080d642a465504391ac180fd4)](https://sonarcloud.io/summary/new_code?id=Pedroo-Nietoo_Eventer-API)
[![Maintainability Rating](https://sonarcloud.io/api/project_badges/measure?project=Pedroo-Nietoo_Eventer-API&metric=sqale_rating&token=4fb6cbaab02a304080d642a465504391ac180fd4)](https://sonarcloud.io/summary/new_code?id=Pedroo-Nietoo_Eventer-API)
[![MIT License](https://img.shields.io/badge/license-MIT-green.svg?style=flat)](https://github.com/Pedroo-Nietoo/Eventer-API/blob/main/LICENSE)

# Eventer API

<p>
  <img src="https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" alt="NestJS" />
  <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/redis-%23DD0031.svg?style=for-the-badge&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/-jest-%23C21325?style=for-the-badge&logo=jest&logoColor=white" alt="Jest" />
  <img src="https://img.shields.io/badge/AWS-%23FF9900.svg?style=for-the-badge&logo=amazonwebservices&logoColor=white" alt="AWS" />
  <img src="https://img.shields.io/badge/github%20actions-%232671E5.svg?style=for-the-badge&logo=githubactions&logoColor=white" alt="GitHub Actions" />
  <img src="https://img.shields.io/badge/Stripe-626CD9?style=for-the-badge&logo=Stripe&logoColor=white" alt="Stripe" />
</p>


### Descrição

API do aplicativo Eventer, que permite aos usuários criar e gerenciar eventos, além de encontrar eventos próximos com base em sua localização. A API é construída com NestJS e TypeScript, utilizando Redis para cache e BullMQ para filas de processamento assíncrono.

## Recursos

- Plataforma de eventos orientada ao domínio, cobrindo fluxos de criação, descoberta e gerenciamento, incluindo busca por geolocalização de eventos próximos.
- Ciclo de vida completo de ingressos e pedidos com orquestração assíncrona via BullMQ, garantindo processamento em segundo plano resiliente sob alta demanda.
- Consistência automatizada de reservas e pedidos por meio de Cron Jobs agendados, evitando alocações obsoletas e preservando a acurácia do estoque de ingressos.
- Modelo de autenticação seguro com JWT aliado à estratégia de **Phantom Opaque Token** armazenado no Redis, elevando a segurança e a performance na validação de sessões.
- Fluxo escalável de mídia com upload via Presigned URLs, retirando a transferência de binários da API e reduzindo o overhead entre front-end e back-end.
- Entrega de imagens via CDN (CloudFront) para carregamento rápido e de baixa latência.
- Operabilidade de produção com documentação Swagger, health checks (banco de dados, Redis, memória e disco) e painel de observabilidade de filas.
- Maturidade de engenharia com testes em camadas (unitários, integração e e2e), gates de qualidade de código e evolução do banco via migrations.

## Arquitetura

### Visão Geral do Sistema

```mermaid
flowchart LR
  Client["Cliente Web / Mobile"] -->|HTTPS REST| API["Eventer API (NestJS)"]
  Client -->|Imagens| CDN["AWS CloudFront (CDN)"]

  API -->|TypeORM| DB[("PostgreSQL + PostGIS")]
  API -->|Cache & BullMQ| Redis[("Redis")]
  API -->|Renderização PDF| Puppeteer["Puppeteer / Chromium"]
  API -->|Upload Presigned| S3["AWS S3"]
  API -->|Sessões de Checkout| Stripe["Stripe API"]
  Stripe -->|Webhooks| API
  API -->|E-mails de Ingressos| Resend["Resend API"]
```

### Fluxo de Checkout e Emissão de Ingressos

```mermaid
sequenceDiagram
  actor User as Usuário
  participant Frontend
  participant API as OrdersController
  participant CreateOrder as CreateOrderUseCase
  participant DB as PostgreSQL
  participant Stripe as Stripe API
  participant Queue as BullMQ (Redis)
  participant Mail as MailService (Puppeteer + Resend)

  User->>Frontend: Clica em "Comprar"
  Frontend->>API: POST /orders
  API->>CreateOrder: execute()
  CreateOrder->>DB: Reserva estoque (transação)
  CreateOrder->>Stripe: createCheckoutSession()
  CreateOrder-->>Frontend: URL de Checkout
  Frontend->>Stripe: Redireciona para pagamento

  Stripe->>API: POST webhook (completed | expired)
  alt checkout.session.completed
    API->>Queue: add("complete-order-job", jobId)
    Queue->>DB: Marca pedido PAID e cria ingressos
    Queue->>Mail: add("send-tickets-email")
    Mail->>Mail: Renderiza PDF e envia e-mail
  else checkout.session.expired
    API->>Queue: add("expire-order-job", jobId)
    Queue->>DB: Marca pedido EXPIRED e devolve estoque
  end
  API-->>Stripe: HTTP 201 Created
```

Diagramas detalhados em PlantUML estão disponíveis em [`docs/diagrams/`](docs/diagrams/README.md):

- [Sequência de Checkout e Emissão](docs/diagrams/checkout-and-emission-sequence.puml)
- [Arquitetura do Processo de Limpeza](docs/diagrams/cleanup-process-architecture.puml)
- [Diagrama Entidade-Relacionamento (ERD)](docs/diagrams/database-erd.puml)
- [Diagrama de Classes do Domínio](docs/diagrams/domain-class-diagram.puml)
- [Infraestrutura e Implantação](docs/diagrams/infrastructure-deployment.puml)
- [Sequência de Expiração de Pedidos](docs/diagrams/order-expiration-sequence.puml)
- [Ciclo de Vida do Pedido](docs/diagrams/order-lifecycle-status.puml)

## Pré-requisitos

Antes de começar, garanta que você tenha as seguintes ferramentas instaladas na sua máquina:

- **[Node.js](https://nodejs.org/en/download/)** (v22 ou superior) - Ambiente de execução JavaScript necessário para NestJS 11 e Jest 30.
- **[npm](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm)** - Gerenciador de pacotes padrão para instalar as dependências do projeto.
- **[Docker](https://www.docker.com/products/docker-desktop/)** - Para executar a infraestrutura conteinerizada (PostgreSQL e Redis).
- **[Docker Compose](https://docs.docker.com/compose/install/)** - Para orquestrar o ambiente local com múltiplos contêineres.
- **[Stripe CLI](https://docs.stripe.com/stripe-cli)** *(Opcional)* - Altamente recomendado para encaminhar e testar webhooks de pagamento localmente.

## Configuração do projeto

```bash
# Instalar dependências
$ npm install

# Copiar os arquivos de variáveis de ambiente
$ cp .env.example .env
$ cp .env.test.example .env.test

# Subir os contêineres
$ docker compose up -d

# Executar as migrations do banco de dados
$ npm run migration:run

# (Opcional) Popular o banco com dados de exemplo
$ npm run seed
```

## Compilar e executar o projeto

```bash
# Desenvolvimento
$ npm run start

# Modo watch
$ npm run start:dev

# Build e execução em produção
$ npm run build
$ npm run start:prod
```

## Scripts úteis

```bash
# Lint e correção automática
$ npm run lint

# Formatar código com Prettier
$ npm run format

# Popular o banco de dados
$ npm run seed

# Executar migrations do banco de dados
$ npm run migration:run
$ npm run migration:revert
```

## Executar testes

```bash
# Testes unitários
$ npm run test

# Testes de integração
$ npm run test:int

# Testes E2E
$ npm run test:e2e

# Cobertura de testes
$ npm run test:cov
```

As verificações de CI (lint, build, testes unitários e de integração) estão definidas em `.github/workflows/ci.yml`.

### Documentação
O projeto conta com duas frentes de documentação:
- A documentação **Swagger** fica disponível no endpoint `/api/docs` quando a aplicação está em execução.
- Os **diagramas do projeto** ficam na pasta `docs/diagrams`.

### Demonstração
Você pode acessar a demonstração da API em [este link](https://eventer-api-dev.onrender.com/api/docs).

> [!NOTE]  
> A demonstração está hospedada em um serviço gratuito, então pode levar alguns segundos para acordar o servidor caso ele esteja ocioso.
> Além disso, o banco de dados de demonstração é reiniciado a cada 24 horas, portanto quaisquer dados criados serão perdidos após esse período.

> [!WARNING]
> **Notas de segurança:** Nunca defina `DB_SYNC=true` em produção (utilize migrations). O painel de filas Bull Board (`/queues`) fica aberto apenas em `development`/`test` quando `BULL_BOARD_USER` e `BULL_BOARD_PASS` não estão definidos; nos demais ambientes, retorna `404` a menos que ambas as credenciais de Basic Auth estejam configuradas. `JWT_SECRET` é obrigatório na inicialização.

> [!WARNING]
> A API do Resend utilizada para o envio de e-mails na demonstração possui limite de 100 e-mails por mês, portanto a funcionalidade pode ficar indisponível após o limite ser atingido. Além disso, ela está configurada com um endereço de teste pessoal, de modo que os e-mails não serão entregues em caixas de entrada reais.

## Licença

Eventer-API está sob a licença [MIT](https://github.com/Pedroo-Nietoo/Eventer-API/blob/main/LICENSE).


<p align="center">
  Desenvolvido por <a href="https://github.com/Pedroo-Nietoo">Pedro Nieto</a>.
</p>
