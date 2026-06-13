import * as React from 'react';
import { Button, DatePicker, Form, Modal, TextField } from '@gestormilhas/ui';
import { formatMilhas } from '../../../lib/format.js';

interface DivergenciaPayload {
  saldo_calculado: number;
  saldo_informado: number;
  diferenca: number;
  sugestao_ajuste: {
    tipo: 'ajuste_positivo' | 'ajuste_negativo';
    quantidade: number;
  };
}

export interface AtualizarSaldoModalProps {
  open: boolean;
  onClose: () => void;
  submitting?: boolean;
  divergencia?: DivergenciaPayload | null;
  onSubmitConferencia: (payload: { saldo_informado: number; data: string }) => void;
  onLancarAjuste: (sugestao: DivergenciaPayload['sugestao_ajuste']) => void;
}

export function AtualizarSaldoModal({
  open,
  onClose,
  submitting,
  divergencia,
  onSubmitConferencia,
  onLancarAjuste,
}: AtualizarSaldoModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [data, setData] = React.useState(today);
  const [saldoInformado, setSaldoInformado] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setData(today);
      setSaldoInformado('');
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleSubmit() {
    const n = Number(saldoInformado);
    if (!saldoInformado || !Number.isFinite(n) || n < 0) {
      setError('Saldo precisa ser ≥ 0');
      return;
    }
    setError(null);
    onSubmitConferencia({ saldo_informado: n, data });
  }

  const inDivergencia = !!divergencia;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={inDivergencia ? 'Saldo divergente — lance ajuste' : 'Atualizar saldo'}
      actions={
        inDivergencia ? (
          <>
            <Button variant="ghost" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              onClick={() => onLancarAjuste(divergencia!.sugestao_ajuste)}
            >
              Lançar {divergencia!.sugestao_ajuste.tipo === 'ajuste_positivo' ? 'ajuste +' : 'ajuste -'}{' '}
              {formatMilhas(divergencia!.sugestao_ajuste.quantidade)}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            <Button onClick={handleSubmit} loading={submitting}>
              Conferir
            </Button>
          </>
        )
      }
    >
      {inDivergencia && divergencia ? (
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-neutral-700">
            O saldo calculado pelo livro-caixa difere do que você informou. Para registrar
            essa diferença, lance um ajuste:
          </p>
          <dl className="grid grid-cols-2 gap-2 rounded-md bg-neutral-50 p-3">
            <dt className="text-neutral-500">Saldo calculado:</dt>
            <dd className="font-mono">{formatMilhas(divergencia.saldo_calculado)}</dd>
            <dt className="text-neutral-500">Saldo informado:</dt>
            <dd className="font-mono">{formatMilhas(divergencia.saldo_informado)}</dd>
            <dt className="text-neutral-500">Diferença:</dt>
            <dd className="font-mono">{formatMilhas(divergencia.diferenca, { sign: true })}</dd>
          </dl>
        </div>
      ) : (
        <Form onSubmit={handleSubmit}>
          <DatePicker
            label="Data da conferência"
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
          <TextField
            label="Saldo informado pelo programa"
            type="number"
            min={0}
            value={saldoInformado}
            onChange={(e) => setSaldoInformado(e.target.value)}
            placeholder="ex: 125000"
            error={error ?? undefined}
          />
        </Form>
      )}
    </Modal>
  );
}
