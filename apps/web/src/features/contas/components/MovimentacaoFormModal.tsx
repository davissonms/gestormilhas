import * as React from 'react';
import { Button, DatePicker, Form, Modal, TextField } from '@gestormilhas/ui';
import type { CreateMovimentacaoInput } from '@gestormilhas/shared';

type TipoManual = 'entrada_compra' | 'ajuste_positivo' | 'ajuste_negativo';

export interface MovimentacaoFormModalProps {
  open: boolean;
  onClose: () => void;
  initialTipo?: TipoManual;
  initialQuantidade?: number;
  initialDescricao?: string;
  submitting?: boolean;
  onSubmit: (payload: CreateMovimentacaoInput) => void;
}

export function MovimentacaoFormModal({
  open,
  onClose,
  initialTipo = 'entrada_compra',
  initialQuantidade,
  initialDescricao,
  submitting,
  onSubmit,
}: MovimentacaoFormModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [tipo, setTipo] = React.useState<TipoManual>(initialTipo);
  const [data, setData] = React.useState(today);
  const [quantidade, setQuantidade] = React.useState(
    initialQuantidade ? String(initialQuantidade) : '',
  );
  const [custo, setCusto] = React.useState('');
  const [descricao, setDescricao] = React.useState(initialDescricao ?? '');
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (open) {
      setTipo(initialTipo);
      setData(today);
      setQuantidade(initialQuantidade ? String(initialQuantidade) : '');
      setCusto('');
      setDescricao(initialDescricao ?? '');
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTipo, initialQuantidade, initialDescricao]);

  const requiresCusto = tipo === 'entrada_compra';
  const requiresDescricao = tipo === 'ajuste_positivo' || tipo === 'ajuste_negativo';

  function handleSubmit() {
    const next: Record<string, string> = {};
    const q = Number(quantidade);
    if (!quantidade || !Number.isFinite(q) || q <= 0) next.quantidade = 'Quantidade > 0';
    if (requiresCusto) {
      const c = Number(custo);
      if (!custo || !Number.isFinite(c) || c <= 0) next.custo = 'Custo obrigatório para entrada de compra';
    }
    if (requiresDescricao && descricao.trim().length < 1) {
      next.descricao = 'Descrição obrigatória para ajustes';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const payload: CreateMovimentacaoInput = {
      data_movimento: new Date(data),
      tipo,
      quantidade: q,
      custo_total_brl: requiresCusto ? Number(custo) : 0,
      descricao: descricao.trim() || null,
    };
    onSubmit(payload);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lançar movimentação"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} loading={submitting}>
            Lançar
          </Button>
        </>
      }
    >
      <Form onSubmit={handleSubmit}>
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="text-sm font-medium text-neutral-900">Tipo</legend>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="tipo"
              value="entrada_compra"
              checked={tipo === 'entrada_compra'}
              onChange={() => setTipo('entrada_compra')}
            />
            Entrada de compra
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="tipo"
              value="ajuste_positivo"
              checked={tipo === 'ajuste_positivo'}
              onChange={() => setTipo('ajuste_positivo')}
            />
            Ajuste positivo (+)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="tipo"
              value="ajuste_negativo"
              checked={tipo === 'ajuste_negativo'}
              onChange={() => setTipo('ajuste_negativo')}
            />
            Ajuste negativo (-)
          </label>
        </fieldset>
        <DatePicker
          label="Data"
          value={data}
          onChange={(e) => setData(e.target.value)}
        />
        <TextField
          label="Quantidade (milhas)"
          type="number"
          min={1}
          value={quantidade}
          onChange={(e) => setQuantidade(e.target.value)}
          placeholder="ex: 50000"
          error={errors.quantidade}
        />
        {requiresCusto && (
          <TextField
            label="Custo total (R$)"
            type="number"
            step="0.01"
            min={0}
            value={custo}
            onChange={(e) => setCusto(e.target.value)}
            placeholder="ex: 1200.00"
            error={errors.custo}
          />
        )}
        <TextField
          label="Descrição"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder={requiresDescricao ? 'motivo do ajuste' : 'opcional'}
          error={errors.descricao}
        />
      </Form>
    </Modal>
  );
}
