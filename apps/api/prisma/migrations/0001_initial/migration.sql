-- Migration inicial — c6-finance-dashboard
-- Cria todos os enums, tabelas e índices do schema Prisma

-- ─── Enums ────────────────────────────────────────────────────────────────────

CREATE TYPE "FileType" AS ENUM ('statement', 'invoice');
CREATE TYPE "TransactionSource" AS ENUM ('statement', 'invoice');
CREATE TYPE "TransactionType" AS ENUM ('credit', 'debit');
CREATE TYPE "MatchType" AS ENUM ('prefix', 'contains', 'exact');

-- ─── Tabelas ──────────────────────────────────────────────────────────────────

CREATE TABLE "import_files" (
    "id"          UUID         NOT NULL DEFAULT gen_random_uuid(),
    "filename"    VARCHAR(255) NOT NULL,
    "type"        "FileType"   NOT NULL,
    "sourceHash"  VARCHAR(64)  NOT NULL,
    "uploadedAt"  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT "import_files_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "import_files_sourceHash_key" ON "import_files"("sourceHash");

-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE "statement_metadata" (
    "id"           UUID        NOT NULL DEFAULT gen_random_uuid(),
    "importFileId" UUID        NOT NULL,
    "agency"       VARCHAR(20),
    "account"      VARCHAR(20),
    "generatedAt"  TIMESTAMPTZ,
    "periodStart"  DATE,
    "periodEnd"    DATE,

    CONSTRAINT "statement_metadata_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "statement_metadata_importFileId_key" ON "statement_metadata"("importFileId");

ALTER TABLE "statement_metadata"
    ADD CONSTRAINT "statement_metadata_importFileId_fkey"
    FOREIGN KEY ("importFileId") REFERENCES "import_files"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE "transactions" (
    "id"                 UUID                NOT NULL DEFAULT gen_random_uuid(),
    "importFileId"       UUID                NOT NULL,
    "source"             "TransactionSource" NOT NULL,
    "date"               DATE                NOT NULL,
    "accountingDate"     DATE,
    "title"              VARCHAR(500),
    "description"        VARCHAR(500),
    "amount"             NUMERIC(12, 2)      NOT NULL,
    "type"               "TransactionType"   NOT NULL,
    "balance"            NUMERIC(12, 2),
    "cardLast4"          CHAR(4),
    "categoryAuto"       VARCHAR(255),
    "installmentCurrent" SMALLINT,
    "installmentTotal"   SMALLINT,
    "amountUsd"          NUMERIC(12, 2),
    "exchangeRate"       NUMERIC(10, 4),
    "isInvoicePayment"   BOOLEAN             NOT NULL DEFAULT false,
    "isDuplicate"        BOOLEAN             NOT NULL DEFAULT false,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "transactions_date_idx"             ON "transactions"("date");
CREATE INDEX "transactions_importFileId_idx"     ON "transactions"("importFileId");
CREATE INDEX "transactions_cardLast4_idx"        ON "transactions"("cardLast4");
CREATE INDEX "transactions_source_idx"           ON "transactions"("source");
CREATE INDEX "transactions_isInvoicePayment_idx" ON "transactions"("isInvoicePayment");
CREATE INDEX "transactions_isDuplicate_idx"      ON "transactions"("isDuplicate");

ALTER TABLE "transactions"
    ADD CONSTRAINT "transactions_importFileId_fkey"
    FOREIGN KEY ("importFileId") REFERENCES "import_files"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE "categories" (
    "id"                UUID         NOT NULL DEFAULT gen_random_uuid(),
    "name"              VARCHAR(255) NOT NULL,
    "parentCategoryIds" TEXT[]       NOT NULL DEFAULT '{}',
    "createdAt"         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "categories_name_key" ON "categories"("name");

-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE "category_rules" (
    "id"           UUID         NOT NULL DEFAULT gen_random_uuid(),
    "pattern"      VARCHAR(255) NOT NULL,
    "matchType"    "MatchType"  NOT NULL,
    "categoryName" VARCHAR(255) NOT NULL,
    "priority"     INTEGER      NOT NULL DEFAULT 0,
    "createdAt"    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT "category_rules_pkey" PRIMARY KEY ("id")
);

-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE "transaction_category_overrides" (
    "id"            UUID         NOT NULL DEFAULT gen_random_uuid(),
    "transactionId" UUID         NOT NULL,
    "categoryName"  VARCHAR(255) NOT NULL,
    "overriddenAt"  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT "transaction_category_overrides_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "transaction_category_overrides_transactionId_key"
    ON "transaction_category_overrides"("transactionId");

ALTER TABLE "transaction_category_overrides"
    ADD CONSTRAINT "transaction_category_overrides_transactionId_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "transactions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
