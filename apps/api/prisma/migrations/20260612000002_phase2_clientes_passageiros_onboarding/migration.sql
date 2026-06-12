-- Phase 2 plan 01: Cliente, Passageiro, FormularioOnboarding + cpf_hash
-- + drop Phase1PiiSmoke. Partial unique indexes defined via raw SQL because
-- Prisma's `@@unique` is full-row only and would conflict with our partial
-- (deleted_at IS NULL / is_titular = true) semantics.

-- ── Drop Phase 1 smoke table (D-20 locked) ─────────────────────────────
ALTER TABLE "phase1_pii_smoke" DROP CONSTRAINT IF EXISTS "phase1_pii_smoke_tenant_id_fkey";
DROP TABLE IF EXISTS "phase1_pii_smoke";

-- ── Enums ───────────────────────────────────────────────────────────────
CREATE TYPE "ClienteStatus" AS ENUM ('ativo', 'inativo', 'pausado');
CREATE TYPE "OnboardingStatus" AS ENUM ('enviado', 'respondido', 'importado', 'descartado');

-- ── clientes ────────────────────────────────────────────────────────────
CREATE TABLE "clientes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "sobrenome" VARCHAR(120),
    "cpf_enc" BYTEA,
    "cpf_hash" BYTEA,
    "data_nascimento_enc" BYTEA,
    "email" VARCHAR(160),
    "telefone" VARCHAR(30),
    "passaporte_numero_enc" BYTEA,
    "passaporte_validade" DATE,
    "data_adesao" DATE NOT NULL,
    "data_renovacao" DATE,
    "origem_indicacao" VARCHAR(160),
    "status" "ClienteStatus" NOT NULL DEFAULT 'ativo',
    "observacoes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ,
    "deleted_by" UUID,
    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- ── passageiros ─────────────────────────────────────────────────────────
CREATE TABLE "passageiros" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "sobrenome" VARCHAR(120),
    "data_nascimento_enc" BYTEA,
    "cpf_enc" BYTEA,
    "cpf_hash" BYTEA,
    "passaporte_numero_enc" BYTEA,
    "passaporte_validade" DATE,
    "parentesco" VARCHAR(40),
    "is_titular" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ,
    "deleted_by" UUID,
    CONSTRAINT "passageiros_pkey" PRIMARY KEY ("id")
);

-- ── formularios_onboarding ──────────────────────────────────────────────
CREATE TABLE "formularios_onboarding" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "token" VARCHAR(64) NOT NULL,
    "respostas" JSONB DEFAULT '{}',
    "status" "OnboardingStatus" NOT NULL DEFAULT 'enviado',
    "cliente_id" UUID,
    "lgpd_aceite_em" TIMESTAMPTZ,
    "lgpd_aceite_ip" VARCHAR(45),
    "lgpd_aceite_user_agent" VARCHAR(400),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    CONSTRAINT "formularios_onboarding_pkey" PRIMARY KEY ("id")
);

-- ── Indexes (model-side @@index translates to standard CREATE INDEX) ────
CREATE INDEX "clientes_tenant_id_idx" ON "clientes"("tenant_id");
CREATE INDEX "passageiros_cliente_id_idx" ON "passageiros"("cliente_id");
CREATE INDEX "passageiros_tenant_id_idx" ON "passageiros"("tenant_id");
CREATE UNIQUE INDEX "formularios_onboarding_token_key" ON "formularios_onboarding"("token");
CREATE INDEX "formularios_onboarding_tenant_id_status_idx" ON "formularios_onboarding"("tenant_id", "status");

-- ── Foreign keys ────────────────────────────────────────────────────────
ALTER TABLE "clientes"
    ADD CONSTRAINT "clientes_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "passageiros"
    ADD CONSTRAINT "passageiros_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "passageiros"
    ADD CONSTRAINT "passageiros_cliente_id_fkey"
    FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "formularios_onboarding"
    ADD CONSTRAINT "formularios_onboarding_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "formularios_onboarding"
    ADD CONSTRAINT "formularios_onboarding_cliente_id_fkey"
    FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Partial unique indexes (M-1 — declared ONLY here, NOT in schema.prisma) ──
-- Reason: Prisma's @@unique would generate a full-row unique that disagrees
-- with the partial WHERE clause below (which permits re-cadastro after
-- soft-delete and tolerates NULL cpf_hash for clients without CPF on file).
CREATE UNIQUE INDEX "cliente_tenant_cpf_unique_alive"
    ON "clientes" ("tenant_id", "cpf_hash")
    WHERE "deleted_at" IS NULL AND "cpf_hash" IS NOT NULL;

CREATE UNIQUE INDEX "passageiro_titular_unique"
    ON "passageiros" ("cliente_id")
    WHERE "is_titular" = true AND "deleted_at" IS NULL;

-- ── Renewal-date index (partial; live rows only) ────────────────────────
CREATE INDEX "idx_clientes_renovacao"
    ON "clientes" ("data_renovacao")
    WHERE "deleted_at" IS NULL;
