-- CreateEnum
CREATE TYPE "TipoPrograma" AS ENUM ('aereo', 'banco', 'coalizao');

-- CreateEnum
CREATE TYPE "StatusContaPrograma" AS ENUM ('ativa', 'inativa');

-- CreateEnum
CREATE TYPE "MovimentacaoTipo" AS ENUM ('entrada_transferencia', 'entrada_compra', 'entrada_compra_carrinho', 'entrada_clube', 'entrada_bonus', 'saida_emissao', 'saida_transferencia', 'saida_expiracao', 'ajuste_positivo', 'ajuste_negativo');

-- CreateEnum
CREATE TYPE "LembreteCanal" AS ENUM ('painel', 'email', 'whatsapp');

-- CreateEnum
CREATE TYPE "LembreteStatus" AS ENUM ('pendente', 'disparado', 'resolvido', 'ignorado');

-- CreateTable
CREATE TABLE "conta_programa" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "programa" VARCHAR(80) NOT NULL,
    "tipo_programa" "TipoPrograma" NOT NULL,
    "numero_conta" VARCHAR(60),
    "saldo_atualizado_em" DATE,
    "proximo_lembrete_saldo" DATE,
    "status" "StatusContaPrograma" NOT NULL DEFAULT 'ativa',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ,
    "deleted_by" UUID,

    CONSTRAINT "conta_programa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimentacao_milha" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "conta_programa_id" UUID NOT NULL,
    "data_movimento" DATE NOT NULL,
    "tipo" "MovimentacaoTipo" NOT NULL,
    "quantidade" BIGINT NOT NULL,
    "sinal" SMALLINT NOT NULL,
    "custo_total_brl" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cpm_brl" DECIMAL(10,4),
    "referencia_tipo" VARCHAR(30),
    "referencia_id" UUID,
    "descricao" VARCHAR(255),
    "motivo_exclusao" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ,
    "deleted_by" UUID,

    CONSTRAINT "movimentacao_milha_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lembretes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "entidade_tipo" VARCHAR(40) NOT NULL,
    "entidade_id" UUID NOT NULL,
    "cliente_id" UUID,
    "disparar_em" TIMESTAMPTZ NOT NULL,
    "canal" "LembreteCanal" NOT NULL DEFAULT 'painel',
    "status" "LembreteStatus" NOT NULL DEFAULT 'pendente',
    "mensagem" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ,
    "deleted_by" UUID,

    CONSTRAINT "lembretes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "conta_programa_tenant_id_idx" ON "conta_programa"("tenant_id");

-- CreateIndex
CREATE INDEX "movimentacao_milha_tenant_id_idx" ON "movimentacao_milha"("tenant_id");

-- CreateIndex
CREATE INDEX "lembretes_tenant_id_idx" ON "lembretes"("tenant_id");

-- NOTE: The "user_tenant_email_unique" index already exists as a
-- partial functional index `(tenant_id, LOWER(email)) WHERE deleted_at IS NULL`
-- from migration 20260612000001_lower_email_index. The diff incorrectly
-- proposed recreating it as a naive `(tenant_id, email)` unique — intentionally
-- omitted here so we don't regress Phase 1's case-insensitive partial unique.

-- AddForeignKey
ALTER TABLE "conta_programa" ADD CONSTRAINT "conta_programa_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conta_programa" ADD CONSTRAINT "conta_programa_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_milha" ADD CONSTRAINT "movimentacao_milha_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_milha" ADD CONSTRAINT "movimentacao_milha_conta_programa_id_fkey" FOREIGN KEY ("conta_programa_id") REFERENCES "conta_programa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lembretes" ADD CONSTRAINT "lembretes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ── Phase 3 raw SQL additions ────────────────────────────────────────────────
-- The blocks below cannot be expressed via the Prisma schema language.

-- D-03: cpm_brl is a STORED generated column. Prisma created it as nullable
-- DECIMAL(10,4); drop & re-add as GENERATED ALWAYS STORED. Postgres will
-- recompute on every INSERT/UPDATE and reject any explicit write attempt.
ALTER TABLE "movimentacao_milha" DROP COLUMN "cpm_brl";
ALTER TABLE "movimentacao_milha"
  ADD COLUMN "cpm_brl" DECIMAL(10,4)
  GENERATED ALWAYS AS ((custo_total_brl / NULLIF(quantidade, 0)) * 1000) STORED;

-- M-1 pattern (Phase 2): partial unique declared ONLY here, NOT via @@unique.
-- Permits re-cadastro after soft-delete. COALESCE keeps two NULL-numero_conta
-- accounts from colliding only when (cliente_id, programa) already differ.
CREATE UNIQUE INDEX "conta_tenant_programa_numero_unique_alive"
  ON "conta_programa" ("tenant_id", "cliente_id", "programa", COALESCE("numero_conta", ''))
  WHERE "deleted_at" IS NULL;

-- D-07 indexes (partial, alive rows only).
CREATE INDEX "idx_mov_conta_data"
  ON "movimentacao_milha" ("conta_programa_id", "data_movimento" DESC)
  WHERE "deleted_at" IS NULL;

CREATE INDEX "idx_mov_referencia"
  ON "movimentacao_milha" ("referencia_tipo", "referencia_id")
  WHERE "deleted_at" IS NULL;

CREATE INDEX "idx_conta_cliente"
  ON "conta_programa" ("cliente_id")
  WHERE "deleted_at" IS NULL;

CREATE INDEX "idx_conta_lembrete"
  ON "conta_programa" ("proximo_lembrete_saldo")
  WHERE "deleted_at" IS NULL AND "status" = 'ativa';

CREATE INDEX "idx_lembretes_tenant_status_disparar"
  ON "lembretes" ("tenant_id", "status", "disparar_em")
  WHERE "deleted_at" IS NULL;

-- D-05: v_saldo_conta — saldo derivado SEMPRE (regra inegociável do PRD §3).
-- View NÃO carrega tenant_id; consumo APENAS via JOIN com conta_programa
-- filtrando cp.tenant_id (ESLint allowlist em apps/api/src/services/contas.ts).
CREATE VIEW v_saldo_conta AS
SELECT conta_programa_id,
       COALESCE(SUM(quantidade * sinal), 0)::BIGINT AS saldo,
       COALESCE(SUM(CASE WHEN sinal = 1 THEN custo_total_brl ELSE 0 END), 0)::DECIMAL(14,2) AS custo_acumulado_entradas,
       COALESCE(SUM(CASE WHEN sinal = 1 THEN quantidade ELSE 0 END), 0)::BIGINT AS milhas_acumuladas_entradas,
       MAX(data_movimento) AS data_ultima_movimentacao
FROM movimentacao_milha
WHERE deleted_at IS NULL
GROUP BY conta_programa_id;
