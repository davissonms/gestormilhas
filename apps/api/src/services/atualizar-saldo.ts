/**
 * Conferência mensal de saldo (Plan 03-04, PROG-03/04, D-09/D-10/D-11).
 *
 * Fluxo:
 *   1. Carrega conta (404 inexistente / cross-tenant; 410 arquivada;
 *      400 CONTA_INATIVA).
 *   2. Lê saldo derivado via v_saldo_conta (queryViewSaldosByContaIds — único
 *      ponto autorizado, services/contas.ts).
 *   3. Compara saldo_informado (BigInt) com saldo_calculado:
 *      - **Igual** → $transaction: update conta.saldo_atualizado_em +
 *        proximo_lembrete_saldo (= data + 1 mês via addMonths) + upsert
 *        lembrete saldo_mensal. Audit `saldo_confirmado` POST-commit.
 *      - **Divergente** → NENHUMA mutação de estado. Audit
 *        `saldo_divergencia_detectada` com payload do diff. Retorna sugestão
 *        de ajuste para o frontend (Fase 5 vai usar para pré-popular o modal
 *        de ajuste).
 *
 * Invariantes de auditoria (T-03-09/T-03-10/T-03-14):
 *   - atualizar-saldo NUNCA insere movimentação. Reconciliação exige chamada
 *     explícita a POST /movimentacoes (03-03) para preservar trilha limpa.
 *   - Confirmação só ocorre se saldo_informado === saldo_calculado_da_view;
 *     gestor não consegue "forçar" um saldo_atualizado_em sem que a soma do
 *     livro-caixa bata exatamente.
 *
 * Mi-#3 (plan-check 03-04): addMonths trata fim de mês (31/jan → 28-29/fev)
 * via clamp em packages/shared/src/dates.ts.
 */
import { Prisma } from '@prisma/client';
import { addMonths } from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';
import { audit, AUDIT_ACTIONS } from '../lib/audit.js';
import { ServiceError } from '../lib/service-error.js';
import { queryViewSaldosByContaIds } from './contas.js';
import { upsertLembreteSaldoMensal } from './lembretes.js';

export type ConferirSaldoResult =
  | {
      status: 'igual';
      saldo_calculado: number;
      saldo_informado: number;
      saldo_atualizado_em: Date;
      proximo_lembrete_saldo: Date;
    }
  | {
      status: 'divergente';
      saldo_calculado: number;
      saldo_informado: number;
      diferenca: number;
      sugestao_ajuste: {
        tipo: 'ajuste_positivo' | 'ajuste_negativo';
        quantidade: number;
      };
    };

export async function conferirSaldoManual(input: {
  contaId: string;
  saldoInformado: number;
  data: Date;
  tenantId: string;
  userId: string;
}): Promise<ConferirSaldoResult> {
  // 1) Conta existe + mesmo tenant + viva?
  const conta = await prismaBase.contaPrograma.findFirst({
    where: {
      id: input.contaId,
      tenant_id: input.tenantId,
      deleted_at: null,
    },
    select: {
      id: true,
      cliente_id: true,
      status: true,
    },
  });
  if (!conta) {
    throw new ServiceError('NOT_FOUND', 'Conta não encontrada', 'id');
  }
  if (conta.status === 'inativa') {
    throw new ServiceError(
      'CONTA_INATIVA',
      'Conta inativa não aceita conferência de saldo',
      'status',
    );
  }

  // 2) Saldo derivado (BigInt do Postgres).
  const saldosMap = await queryViewSaldosByContaIds(
    [input.contaId],
    input.tenantId,
  );
  const saldoCalc = saldosMap.get(input.contaId)?.saldo ?? 0;

  // 3) Comparação inteira — saldoInformado é integer JSON, saldoCalc serializado
  // como number (queryViewSaldosByContaIds via serializeSaldo retorna number).
  if (saldoCalc !== input.saldoInformado) {
    const diferenca = input.saldoInformado - saldoCalc;
    // NÃO altera estado da conta nem do lembrete. Audit registra a divergência.
    await audit({
      action: AUDIT_ACTIONS.SALDO_DIVERGENCIA_DETECTADA,
      tenant_id: input.tenantId,
      user_id: input.userId,
      entity_type: 'ContaPrograma',
      entity_id: input.contaId,
      payload: {
        saldo_calculado: saldoCalc,
        saldo_informado: input.saldoInformado,
        diferenca,
      },
    });
    return {
      status: 'divergente',
      saldo_calculado: saldoCalc,
      saldo_informado: input.saldoInformado,
      diferenca,
      sugestao_ajuste: {
        tipo: diferenca > 0 ? 'ajuste_positivo' : 'ajuste_negativo',
        quantidade: Math.abs(diferenca),
      },
    };
  }

  // 4) Igual → atualiza conta + upsert lembrete em $transaction única.
  const proximo = addMonths(input.data, 1);
  await prismaBase.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.contaPrograma.update({
      where: { id: input.contaId },
      data: {
        saldo_atualizado_em: input.data,
        proximo_lembrete_saldo: proximo,
        updated_by: input.userId,
      },
    });
    await upsertLembreteSaldoMensal(
      {
        contaId: input.contaId,
        clienteId: conta.cliente_id,
        tenantId: input.tenantId,
        userId: input.userId,
        dispararEm: proximo,
      },
      tx,
    );
  });

  // Audit FORA da $transaction (audit nunca rola back — D-20).
  await audit({
    action: AUDIT_ACTIONS.SALDO_CONFIRMADO,
    tenant_id: input.tenantId,
    user_id: input.userId,
    entity_type: 'ContaPrograma',
    entity_id: input.contaId,
    payload: {
      saldo: saldoCalc,
      data: input.data.toISOString().slice(0, 10),
      proximo_lembrete_saldo: proximo.toISOString().slice(0, 10),
    },
  });

  return {
    status: 'igual',
    saldo_calculado: saldoCalc,
    saldo_informado: input.saldoInformado,
    saldo_atualizado_em: input.data,
    proximo_lembrete_saldo: proximo,
  };
}
