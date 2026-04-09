# c6-finance-dashboard

Plataforma pessoal de gestão financeira para dados do C6 Bank. Ingere arquivos CSV de extrato de conta corrente e fatura de cartão de crédito, normaliza as transações e as apresenta em um dashboard interativo com gráficos, filtros, projeção de gastos e gestão de categorias.

## Funcionalidades

- Upload de CSVs do C6 Bank (extrato e fatura) com detecção automática de formato
- Deduplicação automática de transações reimportadas
- Dashboard com gráficos de gastos mensais e distribuição por categoria (Highcharts)
- Projeção de gastos do mês corrente baseada na média dos últimos 3 meses, com alerta visual ao atingir 90%
- Cálculo de compromissos futuros de parcelas por mês de vencimento
- Tabela de transações com filtros por período, categoria, cartão e tipo
- Edição inline de categoria por transação
- Gestão de categorias personalizadas (agrupamento de categorias automáticas)
- Regras de categorização configuráveis com recálculo automático

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | React 18 + Vite + TypeScript + Tailwind CSS + Highcharts |
| Backend | NestJS + Prisma ORM |
| Banco de dados | PostgreSQL 16 |
| Monorepo | NX |
| Infraestrutura | Docker Compose |

## Estrutura do projeto

```
c6-finance-dashboard/
├── apps/
│   ├── api/          # Backend NestJS (REST API + Prisma)
│   └── web/          # Frontend React/Vite
├── libs/
│   ├── shared/       # Tipos e DTOs compartilhados
│   └── csv-parser/   # Parser e normalizador dos CSVs do C6 Bank
├── docker-compose.yml
├── docker-compose.prod.yml
└── .env.example
```

## Pré-requisitos

- [Node.js](https://nodejs.org/) 20+
- [Docker](https://www.docker.com/) e Docker Compose

## Início rápido

### 1. Configurar variáveis de ambiente

```bash
cp .env.example .env
```

Edite o `.env` conforme necessário. Os valores padrão funcionam para desenvolvimento local.

### 2. Subir com Docker Compose

```bash
docker compose up --build
```

Isso inicializa o banco de dados, a API e o frontend. Aguarde o healthcheck da API ficar verde.

| Serviço | URL |
|---|---|
| Frontend | http://localhost:8080 |
| API | http://localhost:3000 |

### 3. Executar seed (opcional)

Popula as regras de categorização padrão do C6 Bank:

```bash
npm run prisma:seed
# ou diretamente:
npx ts-node apps/api/prisma/seed.ts
```

## Desenvolvimento local

### Instalar dependências

```bash
npm install
```

### Subir apenas o banco de dados

```bash
docker compose up db -d
```

### Rodar API e frontend em modo dev

```bash
npm run dev
```

Isso executa `nx run-many --target=serve --all`, iniciando a API na porta `3000` e o frontend na porta `5173` (Vite dev server).

### Rodar testes

```bash
npm test
# ou para um projeto específico:
npx nx test csv-parser
npx nx test api
```

### Build de produção

```bash
npm run build
```

## Variáveis de ambiente

| Variável | Descrição | Padrão |
|---|---|---|
| `POSTGRES_DB` | Nome do banco de dados | `c6finance` |
| `POSTGRES_USER` | Usuário do PostgreSQL | `c6user` |
| `POSTGRES_PASSWORD` | Senha do PostgreSQL | `changeme` |
| `DATABASE_URL` | URL de conexão Prisma | `postgresql://c6user:changeme@db:5432/c6finance` |
| `PORT` | Porta da API | `3000` |
| `NODE_ENV` | Ambiente (`development` / `production`) | `development` |
| `API_PORT` | Porta exposta da API no host | `3000` |
| `WEB_PORT` | Porta exposta do frontend no host | `8080` |
| `VITE_API_URL` | URL da API consumida pelo frontend | `http://localhost:3000` |

## API

Todos os endpoints retornam `application/json`. Erros seguem o formato `{ statusCode, message, error }`.

### Importação

| Método | Endpoint | Descrição |
|---|---|---|
| `POST` | `/imports` | Upload de CSV via `multipart/form-data` (campo `file`) |

Respostas de erro: `409` arquivo já importado · `422` formato não reconhecido

### Transações

| Método | Endpoint | Descrição |
|---|---|---|
| `GET` | `/transactions` | Listagem paginada com filtros |
| `PATCH` | `/transactions/:id/category` | Override manual de categoria |

Filtros disponíveis: `from`, `to`, `category`, `card`, `source`, `type`, `page`, `pageSize`

### Analytics

| Método | Endpoint | Descrição |
|---|---|---|
| `GET` | `/analytics/monthly` | Totais de crédito e débito por mês |
| `GET` | `/analytics/by-category` | Distribuição de gastos por categoria |
| `GET` | `/analytics/projection` | Projeção do mês corrente com alerta |
| `GET` | `/analytics/future-commitments` | Compromissos futuros de parcelas |

### Categorias e Regras

| Método | Endpoint | Descrição |
|---|---|---|
| `GET` | `/categories` | Lista categorias personalizadas |
| `POST` | `/categories` | Cria categoria personalizada |
| `GET` | `/category-rules` | Lista regras de categorização |
| `POST` | `/category-rules` | Cria nova regra |
| `PUT` | `/category-rules/:id` | Atualiza regra existente |
| `GET` | `/health` | Health check (`{ status: "ok", db: "ok" }`) |

## Formatos de CSV suportados

### Extrato de conta corrente

Separador: vírgula (`,`)

Colunas: `Data Lançamento`, `Data Contábil`, `Título`, `Descrição`, `Entrada(R$)`, `Saída(R$)`, `Saldo do Dia(R$)`

O arquivo pode conter linhas de metadados antes do cabeçalho (agência, conta, período) — o parser as ignora automaticamente.

### Fatura de cartão de crédito

Separador: ponto-e-vírgula (`;`)

Colunas: `Data de Compra`, `Nome no Cartão`, `Final do Cartão`, `Categoria`, `Descrição`, `Parcela`, `Valor (em US$)`, `Cotação (em R$)`, `Valor (em R$)`

## Deploy em servidor próprio

Use o `docker-compose.prod.yml` para deploy em produção:

```bash
cp .env.example .env
# edite .env com as credenciais de produção

docker compose -f docker-compose.prod.yml up -d --build
```

A arquitetura foi projetada para facilitar migração futura para Kubernetes: sem estado em memória, configuração via variáveis de ambiente, health checks compatíveis com `livenessProbe`/`readinessProbe` e imagens Docker auto-suficientes.
