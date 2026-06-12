/**
 * OnboardingReviewPage — gestor reviews the raw submission and decides
 * Import (create/update cliente + passageiros) or Discard.
 *
 * Layout: simple top-down sections (D-19 / Claude's discretion — Mi-2 simpler
 * over diff side-by-side). `programas_declarados` rendered as a visible list
 * (D-19 + M-5: they live only in form.respostas, not in cliente.observacoes).
 *
 * Backend response shape: `{ form: { id, token, status, respostas, lgpd_*,
 * cliente_id, created_at, updated_at } }`.
 */
import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, EmptyState, Modal, useToast } from '@gestormilhas/ui';
import { ApiError } from '../../lib/api-client.js';
import { useAuth } from '../auth/useAuth.js';
import { formatDateBR } from '../../lib/format.js';
import {
  discardOnboarding,
  getOnboardingDetail,
  importOnboarding,
  type OnboardingDetailResponse,
} from './api.js';
import { OnboardingStatusBadge } from './components/OnboardingStatusBadge.js';

interface Respostas {
  dados_pessoais?: {
    nome?: string;
    sobrenome?: string;
    cpf?: string;
    data_nascimento?: string | null;
    email?: string | null;
    telefone?: string | null;
  };
  passaporte?: { numero?: string | null; validade?: string | null };
  passageiros?: Array<{
    nome?: string;
    sobrenome?: string;
    cpf?: string | null;
    data_nascimento?: string | null;
    parentesco?: string | null;
  }>;
  programas_declarados?: string[];
}

function asRespostas(v: unknown): Respostas {
  return (v && typeof v === 'object' ? v : {}) as Respostas;
}

function maskCpfDisplay(cpf: string | undefined | null): string {
  if (!cpf) return '—';
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) return cpf;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

function FieldRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs uppercase tracking-wider text-neutral-500">{label}</span>
      <span className="text-sm text-neutral-900">
        {value === '' || value === null || value === undefined ? (
          <span className="text-neutral-400">—</span>
        ) : (
          value
        )}
      </span>
    </div>
  );
}

export function OnboardingReviewPage() {
  const params = useParams<{ id: string }>();
  const id = params.id!;
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [importOpen, setImportOpen] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);

  const query = useQuery<OnboardingDetailResponse, ApiError>({
    queryKey: ['onboarding-detail', id],
    queryFn: () => getOnboardingDetail(id),
  });

  const importMut = useMutation({
    mutationFn: () => importOnboarding(id),
    onSuccess: (data) => {
      toast.success(data.created ? 'Cliente criado a partir do formulário' : 'Cliente atualizado');
      void qc.invalidateQueries({ queryKey: ['onboarding-list'] });
      void qc.invalidateQueries({ queryKey: ['clientes'] });
      setImportOpen(false);
      navigate(`/clientes/${data.cliente_id}`);
    },
    onError: (err: ApiError) => {
      setImportOpen(false);
      toast.error(err.message ?? 'Não foi possível importar');
    },
  });

  const discardMut = useMutation({
    mutationFn: () => discardOnboarding(id),
    onSuccess: () => {
      toast.success('Formulário descartado');
      void qc.invalidateQueries({ queryKey: ['onboarding-list'] });
      setDiscardOpen(false);
      navigate('/onboarding');
    },
    onError: (err: ApiError) => {
      setDiscardOpen(false);
      toast.error(err.message ?? 'Não foi possível descartar');
    },
  });

  if (query.isLoading) {
    return (
      <div role="status" className="text-sm text-neutral-500">
        Carregando…
      </div>
    );
  }

  if (query.isError) {
    return (
      <EmptyState
        title="Não foi possível carregar"
        description={query.error?.message ?? 'Tente novamente.'}
        action={<Button onClick={() => query.refetch()}>Tentar novamente</Button>}
      />
    );
  }

  const form = query.data!.form;
  const respostas = asRespostas(form.respostas);
  const dp = respostas.dados_pessoais ?? {};
  const passaporte = respostas.passaporte ?? {};
  const passageiros = respostas.passageiros ?? [];
  const programas = respostas.programas_declarados ?? [];

  const canAct = form.status === 'respondido' || form.status === 'enviado';

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl text-neutral-900">
              Revisão de onboarding
            </h1>
            <OnboardingStatusBadge status={form.status} />
          </div>
          <p className="text-sm text-neutral-500">
            Token <code className="text-xs">{form.token.slice(0, 12)}…</code> · recebido em{' '}
            {formatDateBR(form.lgpd_aceite_em ?? form.created_at)}
          </p>
        </div>
        {canAct && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => setImportOpen(true)}
              data-testid="open-import"
              disabled={importMut.isPending}
            >
              Importar
            </Button>
            {isAdmin && (
              <Button
                variant="ghost"
                onClick={() => setDiscardOpen(true)}
                data-testid="open-discard"
                disabled={discardMut.isPending}
              >
                Descartar
              </Button>
            )}
          </div>
        )}
      </header>

      <section
        className="rounded-md border border-neutral-200 bg-neutral-0 p-6 flex flex-col gap-4"
        data-testid="section-dados-pessoais"
      >
        <h2 className="font-display text-lg text-neutral-900">Dados pessoais</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <FieldRow label="Nome" value={dp.nome} />
          <FieldRow label="Sobrenome" value={dp.sobrenome} />
          <FieldRow label="CPF" value={maskCpfDisplay(dp.cpf)} />
          <FieldRow label="Data de nascimento" value={dp.data_nascimento} />
          <FieldRow label="E-mail" value={dp.email} />
          <FieldRow label="Telefone" value={dp.telefone} />
        </div>
      </section>

      <section className="rounded-md border border-neutral-200 bg-neutral-0 p-6 flex flex-col gap-4">
        <h2 className="font-display text-lg text-neutral-900">Passaporte</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <FieldRow label="Número" value={passaporte.numero} />
          <FieldRow label="Validade" value={passaporte.validade} />
        </div>
      </section>

      <section
        className="rounded-md border border-neutral-200 bg-neutral-0 p-6 flex flex-col gap-4"
        data-testid="section-passageiros"
      >
        <h2 className="font-display text-lg text-neutral-900">
          Passageiros declarados ({passageiros.length})
        </h2>
        {passageiros.length === 0 && (
          <p className="text-sm text-neutral-500">Nenhum passageiro adicional.</p>
        )}
        <div className="flex flex-col gap-3">
          {passageiros.map((p, idx) => (
            <div
              key={idx}
              className="rounded-md border border-neutral-100 bg-neutral-50 p-3 grid gap-2 md:grid-cols-3"
              data-testid={`review-passageiro-${idx}`}
            >
              <FieldRow label="Nome" value={`${p.nome ?? ''} ${p.sobrenome ?? ''}`.trim()} />
              <FieldRow label="CPF" value={maskCpfDisplay(p.cpf)} />
              <FieldRow label="Parentesco" value={p.parentesco} />
            </div>
          ))}
        </div>
      </section>

      <section
        className="rounded-md border border-neutral-200 bg-neutral-0 p-6 flex flex-col gap-3"
        data-testid="section-programas"
      >
        <h2 className="font-display text-lg text-neutral-900">
          Programas declarados pelo cliente
        </h2>
        <p className="text-xs text-neutral-500">
          O cliente declarou estes programas. Crie as contas correspondentes em
          uma fase posterior — nada é criado automaticamente.
        </p>
        {programas.length === 0 ? (
          <p className="text-sm text-neutral-500">Nenhum programa declarado.</p>
        ) : (
          <ul className="flex flex-wrap gap-2" data-testid="programas-list">
            {programas.map((p) => (
              <li
                key={p}
                className="inline-flex items-center px-2.5 py-1 rounded-md bg-neutral-100 text-neutral-700 text-sm"
              >
                {p}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-md border border-neutral-200 bg-neutral-0 p-4 flex flex-col gap-2 text-xs text-neutral-500">
        <span>
          <strong>LGPD:</strong> aceite em{' '}
          {form.lgpd_aceite_em ? formatDateBR(form.lgpd_aceite_em) : '—'} · IP{' '}
          {form.lgpd_aceite_ip ?? '—'} · UA{' '}
          {form.lgpd_aceite_user_agent
            ? `${form.lgpd_aceite_user_agent.slice(0, 60)}${form.lgpd_aceite_user_agent.length > 60 ? '…' : ''}`
            : '—'}
        </span>
      </section>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Importar formulário?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setImportOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => importMut.mutate()}
              disabled={importMut.isPending}
              data-testid="confirm-import"
            >
              {importMut.isPending ? 'Importando…' : 'Importar'}
            </Button>
          </>
        }
      >
        <p>
          Vamos criar (ou atualizar, se já existir) o cliente e seus passageiros
          com base nestas respostas. Esta ação é registrada em auditoria.
        </p>
      </Modal>

      <Modal
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Descartar formulário?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setDiscardOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => discardMut.mutate()}
              disabled={discardMut.isPending}
              data-testid="confirm-discard"
            >
              {discardMut.isPending ? 'Descartando…' : 'Descartar'}
            </Button>
          </>
        }
      >
        <p>
          O formulário será marcado como descartado e não poderá mais ser importado.
        </p>
      </Modal>
    </div>
  );
}
