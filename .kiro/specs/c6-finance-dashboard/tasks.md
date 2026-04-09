# Tasks de Implementação — c6-finance-dashboard

Ordem de implementação: infraestrutura base → biblioteca de parsing → banco de dados → módulos da API → frontend. Cada task principal representa uma unidade coesa e deployável. Referências aos requisitos (R1–R8) e seções do design (§2–§9) estão indicadas em cada task.

---

- [x] 1. Setup do NX monorepo e infraestrutura base
  - [x] 1.1 Inicializar NX monorepo com `nx init`, configurar `nx.json`, `tsconfig.base.json` e `package.json` com workspaces (§2)
  - [x] 1.2 Criar estrutura de projetos: `apps/api`, `apps/web`, `libs/shared`, `libs/csv-parser` com `project.json` de cada um (§2)
  - [x] 1.3 Criar `docker-compose.yml` com serviços `db` (postgres:16-alpine), `api` e `web`, com healthchecks, volumes e rede `internal` (§8.1, R7.2, R7.5)
  - [x] 1.4 Criar `docker-compose.prod.yml` para deploy em servidor próprio (R7.4)
  - [x] 1.5 Criar `.env.example` com todas as variáveis documentadas: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `PORT`, `NODE_ENV`, `API_PORT`, `WEB_PORT`, `VITE_API_URL` (§8.3, R7.3)
  - [x] 1.6 Criar `apps/api/Dockerfile` multi-stage (builder + runner node:20-alpine) (§8.2)
  - [x] 1.7 Criar `apps/web/Dockerfile` multi-stage (builder + nginx:alpine) com `apps/web/nginx.conf` (§8.2)

- [x] 2. Biblioteca `libs/csv-parser` — detector, parsers e normalizer
  - [x] 2.1 Definir tipos internos da lib: `RawStatementRow`, `RawInvoiceRow`, `ParsedStatement`, `ParsedInvoice`, `ParseWarning` em `libs/csv-parser/src/types.ts` (R1.2, R1.3, §4.1)
  - [x] 2.2 Implementar `detector.ts`: detecta tipo do arquivo pelo separador e colunas presentes (`STATEMENT_COLUMNS` / `INVOICE_COLUMNS`); retorna `'statement' | 'invoice' | 'unknown'` com mensagem descritiva de coluna ausente (R1.4, §4.1)
  - [x] 2.3 Implementar `statement-parser.ts`: ignora linhas de metadados até encontrar cabeçalho `Data Lançamento`, extrai metadados do cabeçalho (agência, conta, período, data de geração), parseia linhas de dados com separador vírgula (R1.2, R1.5, R1.6, R1.8)
  - [x] 2.4 Implementar `invoice-parser.ts`: parseia CSV com separador ponto-e-vírgula, valida colunas obrigatórias, extrai todas as linhas de dados (R1.3)
  - [x] 2.5 Implementar `normalizer.ts`: converte `RawStatementRow` e `RawInvoiceRow` para modelo `Transaction` comum; aplica lógica de `amount` (entrada/saída para extrato, valor direto para fatura); parseia parcelas (`Única` → 1/1, `N/T` → `{current, total}`); marca `is_invoice_payment` para `PGTO FAT CARTAO C6`; aplica regras de categorização recebidas como parâmetro (R2.1–R2.8, §4.2, §5.2)
  - [x] 2.6 Implementar `index.ts` exportando `detectFileType`, `parseStatement`, `parseInvoice`, `normalize`
  - [x] 2.7 Escrever testes unitários para `detector.ts`: arquivo extrato válido, fatura válida, arquivo inválido com mensagem de coluna ausente (R1.4)
  - [x] 2.8 Escrever testes unitários para `statement-parser.ts`: parsing com metadados completos, metadados ausentes (aviso), múltiplas linhas de dados (R1.5, R1.6, R1.8)
  - [x] 2.9 Escrever testes unitários para `invoice-parser.ts`: parsing de fatura com parcelas `Única`, formato `N/T`, formato inválido (R2.4, R2.5, R2.6)
  - [x] 2.10 Escrever testes unitários para `normalizer.ts`: normalização de extrato, fatura, transação USD, marcação de `is_invoice_payment`, aplicação de regras de categorização, fallback `Sem Categoria` (R2.1–R2.8, R8.1–R8.3)
  - [x] 2.11 Escrever teste de round-trip: parse → normalizar → serializar → parse produz conjunto equivalente ao original (R1.11)

- [x] 3. Banco de dados — schema Prisma, migrations e seed
  - [x] 3.1 Instalar e configurar Prisma em `apps/api`; definir `DATABASE_URL` via variável de ambiente (R7.3)
  - [x] 3.2 Criar schema Prisma com modelos: `ImportFile`, `StatementMetadata`, `Transaction`, `Category`, `CategoryRule`, `TransactionCategoryOverride` conforme tabelas do design (§3.1–§3.6)
  - [x] 3.3 Adicionar índices em `Transaction`: `(date)`, `(import_file_id)`, `(card_last4)`, `(source)`, `(is_invoice_payment)`, `(is_duplicate)` (§3.3)
  - [x] 3.4 Gerar e executar migration inicial
  - [x] 3.5 Criar seed `prisma/seed.ts` que popula `category_rules` com as 11 regras padrão definidas no design (§3.5, R8.2)
  - [x] 3.6 Criar `PrismaService` em `apps/api/src/prisma/prisma.service.ts` com lifecycle hooks `onModuleInit` e `onModuleDestroy`

- [x] 4. Módulo de importação (`apps/api` — imports module)
  - [x] 4.1 Criar `ImportsModule` com `ImportsController` e `ImportsService` em `apps/api/src/imports/` (§7.1)
  - [x] 4.2 Implementar `POST /imports`: recebe arquivo via `multipart/form-data` (campo `file`), calcula SHA-256, rejeita com `409` se hash já existe em `import_files` (R1.9, §4)
  - [x] 4.3 Integrar `libs/csv-parser` no `ImportsService`: detectar tipo, parsear, normalizar; rejeitar com `422` e mensagem descritiva se formato não reconhecido (R1.4, §4)
  - [x] 4.4 Implementar deduplicação de transações: buscar por `(date + description + amount + source)`, marcar `is_duplicate = true` nas duplicatas sem rejeitar (R1.9, §4)
  - [x] 4.5 Persistir em transação de banco: `import_files` → `statement_metadata` (se extrato) → `transactions` em batch (§4)
  - [x] 4.6 Retornar resumo da importação: `{ importFileId, type, totalRows, duplicates, warnings }` (§7.1)
  - [x] 4.7 Escrever testes de integração para o fluxo completo de importação: extrato válido, fatura válida, arquivo duplicado (409), formato inválido (422)

- [x] 5. Módulo de transações (`apps/api` — transactions module)
  - [x] 5.1 Criar `TransactionsModule` com `TransactionsController` e `TransactionsService` em `apps/api/src/transactions/` (§7.2)
  - [x] 5.2 Implementar `GET /transactions` com paginação (`page`, `pageSize`) e filtros: `from`, `to`, `category`, `card`, `source`, `type` (R4.3, R4.4, §7.2)
  - [x] 5.3 Implementar lógica de categoria efetiva na query: precedência override manual → categoria personalizada por agrupamento → `category_auto` → `Sem Categoria` (R8.12, §5.1)
  - [x] 5.4 Implementar `PATCH /transactions/:id/category`: persiste override em `transaction_category_overrides` (R8.7, R8.8, §7.2)
  - [x] 5.5 Escrever testes unitários para filtros e lógica de categoria efetiva

- [x] 6. Módulo de categorias e regras (`apps/api` — categories module)
  - [x] 6.1 Criar `CategoriesModule` com `CategoriesController` e `CategoriesService` em `apps/api/src/categories/` (§7.4, §7.5)
  - [x] 6.2 Implementar `GET /categories` e `POST /categories`: listar e criar categorias personalizadas com `parentCategoryIds` (R8.4, R8.5, R8.6, §7.4)
  - [x] 6.3 Implementar `GET /category-rules`, `POST /category-rules`, `PUT /category-rules/:id` (§7.5)
  - [x] 6.4 Ao criar ou atualizar regra, recalcular `category_auto` apenas para transações sem override manual (R8.9, §5.3)
  - [x] 6.5 Escrever testes unitários para recálculo de `category_auto` preservando overrides manuais (R8.9)

- [x] 7. Módulo de analytics (`apps/api` — analytics module)
  - [x] 7.1 Criar `AnalyticsModule` com `AnalyticsController` e `AnalyticsService` em `apps/api/src/analytics/` (§7.3)
  - [x] 7.2 Implementar `GET /analytics/monthly`: totais de crédito e débito agrupados por mês, excluindo `is_invoice_payment` e `is_duplicate` (R4.1, §6.1)
  - [x] 7.3 Implementar `GET /analytics/by-category`: distribuição de gastos por categoria efetiva com filtros de período, source e card (R4.2, §7.3)
  - [x] 7.4 Implementar `GET /analytics/future-commitments`: calcular parcelas restantes por mês de vencimento estimado para transações com `installment_current < installment_total` (R3.1–R3.5, §6.3)
  - [x] 7.5 Implementar `GET /analytics/projection`: projeção baseada na média dos últimos 3 meses completos (mínimo 1), separada por source (`invoice` / `statement`), incluindo compromissos futuros, percentual realizado e flag `alertThresholdReached` (R5.1–R5.6, §6.1–§6.4)
  - [x] 7.6 Implementar `GET /health`: retorna `{ status: "ok", db: "ok" }` (§7.6, R7.5)
  - [x] 7.7 Escrever testes unitários para cálculo de projeção: 3 meses disponíveis, menos de 3 meses, alerta de 90%, compromissos futuros somados ao mês correto (R5.1–R5.6)
  - [x] 7.8 Escrever testes unitários para cálculo de compromissos futuros: parcela única (N=T, não conta), múltiplas parcelas, múltiplos cartões (R3.1–R3.5)

- [x] 8. Frontend base (`apps/web` — setup, roteamento e layout)
  - [x] 8.1 Configurar Vite + React + TypeScript em `apps/web`; instalar Tailwind CSS e configurar `tailwind.config.ts` e `postcss.config.js` (§2)
  - [x] 8.2 Instalar Highcharts e `highcharts-react-official` para os gráficos do dashboard (§1)
  - [x] 8.3 Configurar React Router com rotas: `/` (dashboard), `/upload`, `/transactions`, `/categories` (§2)
  - [x] 8.4 Criar layout base com sidebar/navbar de navegação entre as páginas
  - [x] 8.5 Criar camada de serviços HTTP em `apps/web/src/services/`: `api.ts` (cliente base com `VITE_API_URL`), `imports.service.ts`, `transactions.service.ts`, `analytics.service.ts`, `categories.service.ts` (§9.2)
  - [x] 8.6 Definir tipos e DTOs compartilhados em `libs/shared/src/`: `transaction.ts`, `category.ts`, `import.ts` e `index.ts` (§2)

- [x] 9. Página de upload de CSVs
  - [x] 9.1 Criar página `/upload` com componente de drag-and-drop para seleção de arquivo `.csv` (R1.1)
  - [x] 9.2 Exibir feedback de progresso durante o upload e resultado da importação: total importado, duplicatas e avisos (R1.9, §7.1)
  - [x] 9.3 Exibir mensagem de erro descritiva quando o arquivo for rejeitado (409 ou 422) (R1.4)

- [x] 10. Dashboard principal
  - [x] 10.1 Criar página `/` com gráfico de barras/linha de total de saídas por mês usando Highcharts (R4.1)
  - [x] 10.2 Adicionar gráfico de distribuição de gastos por categoria (pizza ou donut) com dados de `GET /analytics/by-category` (R4.2, R8.10)
  - [x] 10.3 Exibir card de saldo atual com o saldo do dia mais recente disponível no extrato (R4.5)
  - [x] 10.4 Exibir card de projeção do mês corrente: valor projetado, percentual realizado e indicador visual de alerta quando ≥ 90% (R5.4, R5.6)
  - [x] 10.5 Exibir card de compromissos futuros do mês corrente separado dos gastos realizados (R3.3)
  - [x] 10.6 Exibir totais de gastos por cartão (7092, 7698) e total consolidado (R6.2)

- [x] 11. Página de transações com filtros e edição de categoria
  - [x] 11.1 Criar página `/transactions` com tabela paginada consumindo `GET /transactions` (R4.3)
  - [x] 11.2 Implementar filtros: período (mês/ano), categoria, cartão (7092, 7698, conta corrente) e tipo (entrada/saída) (R4.4, §7.2)
  - [x] 11.3 Exibir valor em USD e cotação para transações internacionais (R4.6)
  - [x] 11.4 Implementar edição inline de categoria por transação via `PATCH /transactions/:id/category` (R8.7)
  - [x] 11.5 Ao selecionar um mês no gráfico do dashboard, navegar para `/transactions` pré-filtrado pelo mês selecionado (R4.3)

- [x] 12. Projeção do mês corrente com alerta de 90%
  - [x] 12.1 Criar componente `ProjectionCard` que consome `GET /analytics/projection` e exibe projeção separada por fonte (cartão e conta corrente) (R5.2, §6.2)
  - [x] 12.2 Exibir indicador de quantos meses foram usados no cálculo quando menos de 3 meses disponíveis (R5.3)
  - [x] 12.3 Implementar indicador visual de alerta (cor/ícone) quando `alertThresholdReached = true` (R5.6)
  - [x] 12.4 Exibir compromissos futuros de parcelas somados à projeção do mês de vencimento correspondente (R5.5)

- [x] 13. Gestão de categorias personalizadas e regras de categorização
  - [x] 13.1 Criar página `/categories` com listagem de categorias personalizadas existentes (R8.4)
  - [x] 13.2 Implementar formulário para criar categoria personalizada com seleção de categorias automáticas a agrupar (`parentCategoryIds`) (R8.5, R8.6)
  - [x] 13.3 Implementar listagem e formulário de criação/edição de regras de categorização: padrão, tipo de correspondência (`prefix`, `contains`, `exact`), categoria e prioridade (R8.2, §7.5)
  - [x] 13.4 Exibir feedback ao usuário após salvar regra, indicando quantas transações foram recategorizadas (R8.9)
