# Design Técnico — c6-finance-dashboard

## 1. Visão Geral da Arquitetura

O sistema é uma SPA pessoal de gestão financeira composta por três camadas principais: frontend React/Vite, backend NestJS e banco de dados PostgreSQL. Toda a infraestrutura roda via Docker Compose, organizada como NX monorepo.

```
┌─────────────────────────────────────────────────────────┐
│                    NX Monorepo                          │
│                                                         │
│  ┌──────────────┐        ┌──────────────────────────┐  │
│  │  apps/web    │        │       apps/api           │  │
│  │  React/Vite  │◄──────►│       NestJS             │  │
│  │  Tailwind    │  HTTP  │       REST API            │  │
│  │  Highcharts  │        │       Prisma ORM          │  │
│  └──────────────┘        └────────────┬─────────────┘  │
│                                       │                 │
│  ┌──────────────┐  ┌────────────────┐ │                 │
│  │ libs/shared  │  │libs/csv-parser │ │                 │
│  │ Types/DTOs   │  │ Parser C6 Bank │ │                 │
│  └──────────────┘  └────────────────┘ │                 │
│                                       ▼                 │
│                          ┌────────────────────┐         │
│                          │    PostgreSQL       │         │
│                          └────────────────────┘         │
└─────────────────────────────────────────────────────────┘
```

**Responsabilidades por componente:**

- `apps/api` — API REST, orquestração do fluxo de importação, cálculos de analytics e projeção, persistência via Prisma
- `apps/web` — SPA com dashboard, gráficos, filtros e gestão de categorias; consome apenas a API REST
- `libs/shared` — tipos TypeScript, DTOs e interfaces compartilhados entre `api` e `web`
- `libs/csv-parser` — lógica de parsing e normalização dos CSVs do C6 Bank; sem dependências de framework, testável de forma isolada

---

## 2. Estrutura do NX Monorepo

```
c6-finance-dashboard/
├── apps/
│   ├── api/                        # NestJS backend
│   │   ├── src/
│   │   │   ├── imports/            # Módulo de upload e importação
│   │   │   ├── transactions/       # Módulo de transações
│   │   │   ├── analytics/          # Módulo de analytics e projeção
│   │   │   ├── categories/         # Módulo de categorias e regras
│   │   │   ├── prisma/             # PrismaService e migrations
│   │   │   └── main.ts
│   │   ├── project.json
│   │   └── tsconfig.json
│   │
│   └── web/                        # React + Vite frontend
│       ├── src/
│       │   ├── components/         # Componentes reutilizáveis
│       │   ├── pages/              # Páginas do dashboard
│       │   ├── hooks/              # Custom hooks (useTransactions, etc.)
│       │   ├── services/           # Clientes HTTP para a API
│       │   └── main.tsx
│       ├── index.html
│       ├── vite.config.ts
│       └── project.json
│
├── libs/
│   ├── shared/                     # Tipos e DTOs compartilhados
│   │   └── src/
│   │       ├── types/
│   │       │   ├── transaction.ts
│   │       │   ├── category.ts
│   │       │   └── import.ts
│   │       └── index.ts
│   │
│   └── csv-parser/                 # Lógica de parsing dos CSVs C6
│       └── src/
│           ├── statement-parser.ts # Parser do extrato (separador vírgula)
│           ├── invoice-parser.ts   # Parser da fatura (separador ponto-e-vírgula)
│           ├── normalizer.ts       # Normalização para modelo comum
│           ├── detector.ts         # Detecção de tipo de arquivo
│           └── index.ts
│
├── docker-compose.yml
├── docker-compose.prod.yml
├── .env.example
├── nx.json
├── package.json
└── tsconfig.base.json
```

---

## 3. Modelo de Dados

### 3.1 Tabela `import_files`

Metadados de cada arquivo CSV importado. Serve como âncora de rastreabilidade para todas as transações.

| Coluna        | Tipo                          | Descrição                                              |
|---------------|-------------------------------|--------------------------------------------------------|
| `id`          | `UUID` PK                     | Identificador único                                    |
| `filename`    | `VARCHAR(255)` NOT NULL       | Nome original do arquivo                               |
| `type`        | `ENUM('statement','invoice')` | Tipo do arquivo importado                              |
| `source_hash` | `VARCHAR(64)` UNIQUE NOT NULL | SHA-256 do conteúdo do arquivo (deduplicação)          |
| `uploaded_at` | `TIMESTAMPTZ` NOT NULL        | Data/hora do upload                                    |

### 3.2 Tabela `statement_metadata`

Metadados extraídos do cabeçalho do extrato de conta corrente.

| Coluna           | Tipo              | Descrição                                        |
|------------------|-------------------|--------------------------------------------------|
| `id`             | `UUID` PK         | Identificador único                              |
| `import_file_id` | `UUID` FK NOT NULL| Referência ao `import_files`                     |
| `agency`         | `VARCHAR(20)`     | Número da agência (ex: `1`)                      |
| `account`        | `VARCHAR(20)`     | Número da conta (ex: `8379750`)                  |
| `generated_at`   | `TIMESTAMPTZ`     | Data/hora de geração do extrato                  |
| `period_start`   | `DATE`            | Início do período coberto                        |
| `period_end`     | `DATE`            | Fim do período coberto                           |

### 3.3 Tabela `transactions`

Transações normalizadas de ambas as fontes (extrato e fatura).

| Coluna                 | Tipo                              | Descrição                                                        |
|------------------------|-----------------------------------|------------------------------------------------------------------|
| `id`                   | `UUID` PK                         | Identificador único                                              |
| `import_file_id`       | `UUID` FK NOT NULL                | Referência ao arquivo de origem                                  |
| `source`               | `ENUM('statement','invoice')`     | Origem da transação                                              |
| `date`                 | `DATE` NOT NULL                   | Data de lançamento (extrato) ou data de compra (fatura)          |
| `accounting_date`      | `DATE`                            | Data contábil (apenas extrato)                                   |
| `title`                | `VARCHAR(500)`                    | Título/nome no cartão                                            |
| `description`          | `VARCHAR(500)`                    | Descrição da transação                                           |
| `amount`               | `NUMERIC(12,2)` NOT NULL          | Valor em R$ (positivo = crédito, negativo = débito)              |
| `type`                 | `ENUM('credit','debit')`          | Tipo da movimentação                                             |
| `balance`              | `NUMERIC(12,2)`                   | Saldo do dia (apenas extrato)                                    |
| `card_last4`           | `CHAR(4)`                         | Últimos 4 dígitos do cartão (apenas fatura)                      |
| `category_auto`        | `VARCHAR(255)`                    | Categoria automática (campo Categoria da fatura ou regra)        |
| `installment_current`  | `SMALLINT`                        | Número da parcela atual (N)                                      |
| `installment_total`    | `SMALLINT`                        | Total de parcelas (T)                                            |
| `amount_usd`           | `NUMERIC(12,2)`                   | Valor original em USD (quando aplicável)                         |
| `exchange_rate`        | `NUMERIC(10,4)`                   | Cotação utilizada na conversão                                   |
| `is_invoice_payment`   | `BOOLEAN` NOT NULL DEFAULT false  | Marcador de pagamento de fatura (evita dupla contagem)           |
| `is_duplicate`         | `BOOLEAN` NOT NULL DEFAULT false  | Marcador de transação duplicada detectada na importação          |

**Índices:** `(date)`, `(import_file_id)`, `(card_last4)`, `(source)`, `(is_invoice_payment)`, `(is_duplicate)`

### 3.4 Tabela `categories`

Categorias personalizadas criadas pelo usuário.

| Coluna                | Tipo              | Descrição                                                                 |
|-----------------------|-------------------|---------------------------------------------------------------------------|
| `id`                  | `UUID` PK         | Identificador único                                                       |
| `name`                | `VARCHAR(255)` UNIQUE NOT NULL | Nome da categoria personalizada                              |
| `parent_category_ids` | `TEXT[]`          | Array de nomes de categorias automáticas agrupadas nesta categoria        |
| `created_at`          | `TIMESTAMPTZ`     | Data de criação                                                           |

### 3.5 Tabela `category_rules`

Regras de categorização automática aplicadas ao campo `Título` do extrato.

| Coluna          | Tipo                                      | Descrição                                              |
|-----------------|-------------------------------------------|--------------------------------------------------------|
| `id`            | `UUID` PK                                 | Identificador único                                    |
| `pattern`       | `VARCHAR(255)` NOT NULL                   | Padrão a ser comparado com o título                    |
| `match_type`    | `ENUM('prefix','contains','exact')`       | Tipo de correspondência                                |
| `category_name` | `VARCHAR(255)` NOT NULL                   | Categoria atribuída quando o padrão corresponde        |
| `priority`      | `INTEGER` NOT NULL DEFAULT 0              | Prioridade de aplicação (maior = aplicado primeiro)    |
| `created_at`    | `TIMESTAMPTZ`                             | Data de criação                                        |

**Regras padrão pré-populadas:**

| pattern                | match_type  | category_name               | priority |
|------------------------|-------------|-----------------------------|----------|
| `C6TAG PEDAGIO`        | `prefix`    | `Transporte/Pedágio`        | 100      |
| `C6TAG ESTACIONAMENTO` | `prefix`    | `Transporte/Estacionamento` | 100      |
| `PGTO FAT CARTAO`      | `prefix`    | `Pagamento de Fatura`       | 100      |
| `Pix enviado`          | `prefix`    | `Transferência/Pix`         | 50       |
| `Pix recebido`         | `prefix`    | `Receita/Pix`               | 50       |
| `Boleto`               | `exact`     | `Pagamento/Boleto`          | 50       |
| `RECEBIMENTO DE TED`   | `prefix`    | `Receita/TED`               | 50       |
| `ENVIO DE TED`         | `prefix`    | `Transferência/TED`         | 50       |
| `JUROS`                | `prefix`    | `Encargos/Juros`            | 50       |
| `IOF`                  | `prefix`    | `Encargos/IOF`              | 50       |
| `SEGURO`               | `prefix`    | `Serviços/Seguro`           | 50       |

### 3.6 Tabela `transaction_category_overrides`

Categorizações manuais feitas pelo usuário para transações individuais.

| Coluna           | Tipo              | Descrição                                        |
|------------------|-------------------|--------------------------------------------------|
| `id`             | `UUID` PK         | Identificador único                              |
| `transaction_id` | `UUID` FK UNIQUE  | Referência à transação (1:1)                     |
| `category_name`  | `VARCHAR(255)` NOT NULL | Categoria atribuída manualmente             |
| `overridden_at`  | `TIMESTAMPTZ`     | Data/hora da edição manual                       |

---

## 4. Fluxo de Importação de CSV

```
Upload (multipart/form-data)
        │
        ▼
┌───────────────────┐
│  Hash SHA-256     │  ──► Se hash já existe em import_files → rejeita com 409
│  do arquivo       │
└────────┬──────────┘
         │
         ▼
┌───────────────────┐
│  Detecção de tipo │  ──► Tenta parse com separador vírgula (extrato)
│  (detector.ts)    │       Se falhar, tenta ponto-e-vírgula (fatura)
└────────┬──────────┘       Se ambos falharem → rejeita com 422 + mensagem descritiva
         │
         ▼
┌───────────────────┐
│  Parsing          │  ──► statement-parser.ts ou invoice-parser.ts
│  (csv-parser lib) │       Extrai metadados do cabeçalho (extrato)
└────────┬──────────┘       Valida colunas obrigatórias
         │
         ▼
┌───────────────────┐
│  Normalização     │  ──► normalizer.ts
│                   │       Converte para modelo Transaction comum
│                   │       Aplica regras de categorização automática
│                   │       Marca is_invoice_payment para PGTO FAT CARTAO C6
└────────┬──────────┘       Parseia parcelas (Única → 1/1, N/T → {current, total})
         │
         ▼
┌───────────────────┐
│  Deduplicação     │  ──► Busca transações existentes com mesmo
│  de transações    │       (date + description + amount + source)
│                   │       Marca is_duplicate = true nas duplicatas
└────────┬──────────┘       (não rejeita, apenas sinaliza)
         │
         ▼
┌───────────────────┐
│  Persistência     │  ──► Transação de banco de dados:
│                   │       1. INSERT import_files
│                   │       2. INSERT statement_metadata (se extrato)
│                   │       3. INSERT transactions (batch)
└───────────────────┘       Retorna resumo: total importado, duplicatas, avisos
```

### 4.1 Detecção de Tipo de Arquivo

O `detector.ts` identifica o tipo pelo separador e pelas colunas presentes:

```typescript
// Extrato: separador vírgula, primeira linha de dados após cabeçalho
const STATEMENT_COLUMNS = [
  'Data Lançamento', 'Data Contábil', 'Título',
  'Descrição', 'Entrada(R$)', 'Saída(R$)', 'Saldo do Dia(R$)'
];

// Fatura: separador ponto-e-vírgula
const INVOICE_COLUMNS = [
  'Data de Compra', 'Nome no Cartão', 'Final do Cartão',
  'Categoria', 'Descrição', 'Parcela',
  'Valor (em US$)', 'Cotação (em R$)', 'Valor (em R$)'
];
```

O extrato possui linhas de metadados antes do cabeçalho das colunas. O parser ignora linhas até encontrar a linha que contém `Data Lançamento` como primeira coluna.

### 4.2 Normalização de Valores

- **Extrato:** `amount = Entrada(R$) > 0 ? +Entrada : -Saída`, `type = Entrada > 0 ? 'credit' : 'debit'`
- **Fatura:** `amount = Valor(R$)` (valores negativos na fatura representam estornos/pagamentos), `type = amount >= 0 ? 'debit' : 'credit'`
- **Parcelas:** `"Única"` → `{installment_current: 1, installment_total: 1}`, `"N/T"` → `{installment_current: N, installment_total: T}`

---

## 5. Lógica de Categorização

### 5.1 Precedência da Categoria Efetiva

```
categoria_efetiva =
  transaction_category_overrides.category_name   (1º — override manual)
  ?? categories onde name IN parent_category_ids  (2º — categoria personalizada por agrupamento)
  ?? transactions.category_auto                   (3º — regra automática ou campo Categoria da fatura)
  ?? 'Sem Categoria'                              (4º — fallback)
```

Esta lógica é implementada como uma função pura em `libs/shared` e reutilizada tanto na API (para cálculos) quanto no frontend (para exibição).

### 5.2 Aplicação de Regras no Normalizer

Durante a normalização do extrato, as regras são aplicadas em ordem decrescente de `priority`. A primeira regra que corresponder ao `Título` define o `category_auto`. Para a fatura, o `category_auto` é preenchido diretamente do campo `Categoria` do CSV.

```typescript
function applyRules(title: string, rules: CategoryRule[]): string {
  const sorted = rules.sort((a, b) => b.priority - a.priority);
  for (const rule of sorted) {
    if (matches(title, rule)) return rule.category_name;
  }
  return 'Sem Categoria';
}
```

### 5.3 Atualização de Regras

Quando uma regra é criada ou atualizada via `POST/PUT /category-rules`, o sistema recalcula o `category_auto` apenas para transações que **não possuem** entrada em `transaction_category_overrides`. Isso é feito via job síncrono na mesma requisição (volume de dados pessoal, sem necessidade de fila).

---

## 6. Lógica de Projeção de Gastos

### 6.1 Cálculo da Projeção Base

```
meses_completos = últimos N meses anteriores ao mês corrente com dados
                  (máximo 3, mínimo 1)

gastos_por_mes[m] = SUM(amount) WHERE
  date BETWEEN início_do_mês AND fim_do_mês
  AND is_invoice_payment = false
  AND type = 'debit'
  AND is_duplicate = false

projeção_base = AVG(gastos_por_mes) dos meses disponíveis
```

### 6.2 Projeção por Fonte

A projeção é calculada separadamente para:
- **Cartão de crédito:** `source = 'invoice'`
- **Conta corrente:** `source = 'statement' AND is_invoice_payment = false`

### 6.3 Compromissos Futuros de Parcelas

```
compromissos_futuros = para cada transação com installment_current < installment_total:
  parcelas_restantes = installment_total - installment_current
  valor_por_parcela  = amount
  mes_vencimento     = date + (parcelas_restantes × 1 mês)  // estimativa mensal
  total_por_mes[mes_vencimento] += valor_por_parcela × parcelas_restantes
```

Os compromissos futuros são somados à projeção do mês de vencimento correspondente.

### 6.4 Alerta de 90%

O endpoint `GET /analytics/projection` retorna o campo `alertThresholdReached: boolean` calculado como:

```
realizado_mes_corrente / projecao_base >= 0.90
  AND dia_atual < último_dia_do_mês
```

---

## 7. API REST

Todos os endpoints retornam `Content-Type: application/json`. Erros seguem o formato `{ statusCode, message, error }`.

### 7.1 Importação

| Método | Endpoint  | Descrição                                                                 |
|--------|-----------|---------------------------------------------------------------------------|
| `POST` | `/imports`| Upload de CSV via `multipart/form-data` (campo `file`). Retorna resumo da importação: `{ importFileId, type, totalRows, duplicates, warnings }` |

**Respostas de erro:**
- `409 Conflict` — arquivo já importado (mesmo hash)
- `422 Unprocessable Entity` — formato não reconhecido, com detalhes da coluna ausente

### 7.2 Transações

| Método  | Endpoint                          | Descrição                                                    |
|---------|-----------------------------------|--------------------------------------------------------------|
| `GET`   | `/transactions`                   | Listagem paginada com filtros                                |
| `PATCH` | `/transactions/:id/category`      | Override manual de categoria                                 |

**Query params de `/transactions`:**

| Parâmetro    | Tipo     | Descrição                                          |
|--------------|----------|----------------------------------------------------|
| `from`       | `string` | Data início (ISO 8601, ex: `2025-01-01`)           |
| `to`         | `string` | Data fim (ISO 8601)                                |
| `category`   | `string` | Nome da categoria (automática ou personalizada)    |
| `card`       | `string` | Últimos 4 dígitos do cartão (`7092`, `7698`)       |
| `source`     | `string` | `statement` ou `invoice`                           |
| `type`       | `string` | `credit` ou `debit`                                |
| `page`       | `number` | Página (default: 1)                                |
| `pageSize`   | `number` | Itens por página (default: 50, max: 200)           |

**Body de `PATCH /transactions/:id/category`:**
```json
{ "categoryName": "Alimentação" }
```

### 7.3 Analytics

| Método | Endpoint                          | Descrição                                                         |
|--------|-----------------------------------|-------------------------------------------------------------------|
| `GET`  | `/analytics/monthly`              | Totais de crédito e débito agrupados por mês                      |
| `GET`  | `/analytics/by-category`          | Distribuição de gastos por categoria (com filtros de período)     |
| `GET`  | `/analytics/projection`           | Projeção do mês corrente com percentual realizado e alerta        |
| `GET`  | `/analytics/future-commitments`   | Compromissos futuros de parcelas agrupados por mês de vencimento  |

**Query params comuns de analytics:** `from`, `to`, `source`, `card`

**Resposta de `/analytics/projection`:**
```json
{
  "projectedTotal": 8500.00,
  "realizedTotal": 7800.00,
  "percentRealized": 91.76,
  "alertThresholdReached": true,
  "monthsUsed": 3,
  "bySource": {
    "invoice": { "projected": 6000.00, "realized": 5500.00 },
    "statement": { "projected": 2500.00, "realized": 2300.00 }
  }
}
```

### 7.4 Categorias

| Método | Endpoint          | Descrição                                      |
|--------|-------------------|------------------------------------------------|
| `GET`  | `/categories`     | Lista todas as categorias personalizadas       |
| `POST` | `/categories`     | Cria categoria personalizada                   |

**Body de `POST /categories`:**
```json
{
  "name": "Alimentação",
  "parentCategoryIds": [
    "Restaurante / Lanchonete / Bar",
    "Supermercados / Mercearia / Padarias / Lojas de Conveniência"
  ]
}
```

### 7.5 Regras de Categorização

| Método  | Endpoint                  | Descrição                                      |
|---------|---------------------------|------------------------------------------------|
| `GET`   | `/category-rules`         | Lista todas as regras ordenadas por prioridade |
| `POST`  | `/category-rules`         | Cria nova regra                                |
| `PUT`   | `/category-rules/:id`     | Atualiza regra existente                       |

**Body de `POST/PUT /category-rules`:**
```json
{
  "pattern": "RECORRENCIA PIX",
  "matchType": "prefix",
  "categoryName": "Transferência/Recorrente",
  "priority": 80
}
```

### 7.6 Health Check

| Método | Endpoint   | Descrição                                      |
|--------|------------|------------------------------------------------|
| `GET`  | `/health`  | Retorna `{ status: "ok", db: "ok" }`           |

---

## 8. Docker Compose

### 8.1 Estrutura de Serviços

```yaml
# docker-compose.yml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: ${POSTGRES_DB}
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    networks:
      - internal
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}"]
      interval: 10s
      timeout: 5s
      retries: 5

  api:
    build:
      context: .
      dockerfile: apps/api/Dockerfile
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB}
      PORT: 3000
      NODE_ENV: ${NODE_ENV:-production}
    ports:
      - "${API_PORT:-3000}:3000"
    networks:
      - internal
    depends_on:
      db:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  web:
    build:
      context: .
      dockerfile: apps/web/Dockerfile
    ports:
      - "${WEB_PORT:-8080}:80"
    networks:
      - internal
    depends_on:
      - api

volumes:
  postgres_data:

networks:
  internal:
    driver: bridge
```

### 8.2 Dockerfiles

**`apps/api/Dockerfile`** — build multi-stage:
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx nx build api --prod

FROM node:20-alpine AS runner
WORKDIR /app
COPY --from=builder /app/dist/apps/api ./
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 3000
CMD ["node", "main.js"]
```

**`apps/web/Dockerfile`** — build com Nginx:
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx nx build web --prod

FROM nginx:alpine AS runner
COPY --from=builder /app/dist/apps/web /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

### 8.3 Variáveis de Ambiente (`.env.example`)

```env
# Banco de dados
POSTGRES_DB=c6finance
POSTGRES_USER=c6user
POSTGRES_PASSWORD=changeme

# API
DATABASE_URL=postgresql://c6user:changeme@db:5432/c6finance
PORT=3000
NODE_ENV=production

# Portas expostas no host
API_PORT=3000
WEB_PORT=8080
```

---

## 9. Considerações para Migração Futura para Kubernetes

As seguintes práticas são adotadas desde o início para facilitar a migração sem reescrita de lógica:

### 9.1 Sem Estado em Memória

- Nenhum dado de sessão, cache ou estado de aplicação é armazenado em memória do processo
- Uploads de arquivo são processados em stream e descartados após persistência — sem armazenamento local em disco
- Múltiplas réplicas da API podem rodar simultaneamente sem conflito

### 9.2 Configuração via Variáveis de Ambiente

- Toda configuração sensível ou de ambiente é lida de `process.env`
- `DATABASE_URL`, `PORT`, `NODE_ENV` são as únicas variáveis necessárias para a API
- O frontend consome a API via variável `VITE_API_URL` injetada no build

### 9.3 Health Check Endpoints

- `GET /health` retorna `200 OK` com status do banco de dados
- Compatível com `livenessProbe` e `readinessProbe` do Kubernetes
- O serviço `db` usa `pg_isready` como healthcheck, padrão compatível com init containers

### 9.4 Imagens sem Bind Mounts

- Os Dockerfiles usam build multi-stage e copiam apenas artefatos necessários
- Nenhum volume de código-fonte é montado em produção
- As imagens são auto-suficientes e podem ser publicadas em qualquer registry (Docker Hub, ECR, GCR)

### 9.5 O que Será Necessário na Migração

Ao migrar para Kubernetes, as seguintes adaptações serão necessárias (fora do escopo atual):

- Criar `Deployment`, `Service` e `Ingress` para `api` e `web`
- Criar `StatefulSet` ou usar RDS/Cloud SQL para o PostgreSQL
- Mover segredos para `Secret` do Kubernetes (atualmente em `.env`)
- Configurar `PersistentVolumeClaim` para o volume do PostgreSQL
- Adicionar `HorizontalPodAutoscaler` se necessário
