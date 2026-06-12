/**
 * OnboardingPublicPage — public, un-authenticated onboarding form (Plan 02-06).
 *
 * Renders inside <PublicLayout> (NO AppShell). Loads the form schema by token,
 * shows friendly screens for invalid/expired/finished tokens, then renders:
 *   - Dados pessoais (nome, sobrenome, CPF, data nascimento, e-mail, telefone)
 *   - Passaporte (número, validade)
 *   - Passageiros familiares (lista dinâmica add/remove)
 *   - Programas declarados (checkboxes + "outro")
 *   - Aceite LGPD (checkbox obrigatório — bloqueia submit client-side)
 *
 * Client-side validation espelha o schema do back (`submitOnboardingSchema`
 * via `@gestormilhas/shared`); o servidor é a autoridade final. Submit chama
 * publicApiClient (NUNCA envia cookies do gestor — T-02-32).
 */
import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  MaskedInput,
  PublicLayout,
  TextField,
  useToast,
} from '@gestormilhas/ui';
import {
  submitOnboardingSchema,
  validarCPF,
  normalizarCPF,
  type SubmitOnboardingInput,
} from '@gestormilhas/shared';
import { ApiError } from '../../lib/api-client.js';
import { getPublicForm, submitPublicForm } from './api.js';
import { PassageirosFieldArray, type PassageiroDraft } from './components/PassageirosFieldArray.js';
import { ProgramasField } from './components/ProgramasField.js';
import { LgpdCheckbox } from './components/LgpdCheckbox.js';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; tenantNome: string }
  | { kind: 'gone'; message: string }
  | { kind: 'not_found'; message: string };

const RESERVED_TOKENS = new Set(['links', 'respostas', 'novo', 'novo-link', 'sucesso']);

export function OnboardingPublicPage() {
  const params = useParams<{ token: string }>();
  const token = params.token!;
  const toast = useToast();
  const navigate = useNavigate();

  const [state, setState] = React.useState<LoadState>({ kind: 'loading' });
  const [submitting, setSubmitting] = React.useState(false);

  // Form state
  const [nome, setNome] = React.useState('');
  const [sobrenome, setSobrenome] = React.useState('');
  const [cpfRaw, setCpfRaw] = React.useState('');
  const [dataNascimento, setDataNascimento] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [telefoneRaw, setTelefoneRaw] = React.useState('');
  const [passaporteNumero, setPassaporteNumero] = React.useState('');
  const [passaporteValidade, setPassaporteValidade] = React.useState('');
  const [passageiros, setPassageiros] = React.useState<PassageiroDraft[]>([]);
  const [programas, setProgramas] = React.useState<string[]>([]);
  const [lgpdChecked, setLgpdChecked] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (RESERVED_TOKENS.has(token)) {
      setState({ kind: 'not_found', message: 'Link inválido ou expirado.' });
      return;
    }
    let cancelled = false;
    getPublicForm(token)
      .then((res) => {
        if (cancelled) return;
        if (res.status !== 'enviado') {
          setState({
            kind: 'gone',
            message: 'Este formulário já foi processado. Entre em contato com o gestor.',
          });
          return;
        }
        setState({ kind: 'ready', tenantNome: res.tenant_nome });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError) {
          if (err.status === 404) {
            setState({ kind: 'not_found', message: 'Link inválido ou expirado.' });
            return;
          }
          if (err.status === 410) {
            setState({
              kind: 'gone',
              message: 'Este formulário já foi processado. Entre em contato com o gestor.',
            });
            return;
          }
          if (err.status === 429) {
            setState({
              kind: 'not_found',
              message: 'Muitas tentativas. Tente novamente em alguns instantes.',
            });
            return;
          }
        }
        setState({
          kind: 'not_found',
          message: 'Não foi possível carregar o formulário. Tente novamente.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const cpfLiveError =
    cpfRaw.length === 11 && !validarCPF(cpfRaw) ? 'CPF inválido' : undefined;
  const cpfReady = cpfRaw.length === 11 && validarCPF(cpfRaw);
  const canSubmit = !submitting && cpfReady && lgpdChecked && nome.trim().length >= 2;

  const handleSubmit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setErrors({});

    const payload: SubmitOnboardingInput = {
      dados_pessoais: {
        nome: nome.trim(),
        sobrenome: sobrenome.trim() || undefined,
        cpf: normalizarCPF(cpfRaw),
        data_nascimento: dataNascimento || null,
        email: email.trim() || null,
        telefone: telefoneRaw || null,
      },
      passaporte:
        passaporteNumero || passaporteValidade
          ? {
              numero: passaporteNumero || null,
              validade: passaporteValidade || null,
            }
          : undefined,
      passageiros: passageiros.map((p) => ({
        nome: p.nome.trim(),
        sobrenome: p.sobrenome.trim(),
        cpf: p.cpfRaw ? normalizarCPF(p.cpfRaw) : null,
        data_nascimento: p.data_nascimento || null,
        passaporte_numero: null,
        passaporte_validade: null,
        parentesco: p.parentesco || null,
      })),
      programas_declarados: programas,
      aceite_lgpd: { aceito: true },
    };

    const parsed = submitOnboardingSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.');
        next[key] = issue.message;
      }
      setErrors(next);
      toast.error('Corrija os campos destacados antes de enviar.');
      return;
    }

    setSubmitting(true);
    try {
      await submitPublicForm(token, parsed.data);
      navigate('/onboarding/sucesso');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 410) {
          setState({
            kind: 'gone',
            message: 'Este formulário já foi processado. Entre em contato com o gestor.',
          });
          return;
        }
        if (err.status === 429) {
          toast.error('Muitas tentativas. Aguarde alguns instantes e tente novamente.');
          return;
        }
        toast.error(err.message ?? 'Não foi possível enviar. Tente novamente.');
        if (err.fieldErrors?.length) {
          const next: Record<string, string> = {};
          for (const e of err.fieldErrors) {
            if (e.field) next[e.field] = e.message ?? e.code;
          }
          setErrors((prev) => ({ ...prev, ...next }));
        }
        return;
      }
      toast.error('Erro inesperado. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  if (state.kind === 'loading') {
    return (
      <PublicLayout>
        <div role="status" className="text-center text-sm text-neutral-500">
          Carregando formulário…
        </div>
      </PublicLayout>
    );
  }

  if (state.kind === 'not_found') {
    return (
      <PublicLayout>
        <div className="flex flex-col gap-3 text-center" data-testid="onboarding-not-found">
          <h1 className="font-display text-2xl text-neutral-900">Link não disponível</h1>
          <p className="text-sm text-neutral-700">{state.message}</p>
        </div>
      </PublicLayout>
    );
  }

  if (state.kind === 'gone') {
    return (
      <PublicLayout>
        <div className="flex flex-col gap-3 text-center" data-testid="onboarding-gone">
          <h1 className="font-display text-2xl text-neutral-900">Formulário encerrado</h1>
          <p className="text-sm text-neutral-700">{state.message}</p>
        </div>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout tenantNome={state.tenantNome}>
      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col gap-8"
        data-testid="onboarding-form"
      >
        <header className="flex flex-col gap-2">
          <h1 className="font-display text-2xl text-neutral-900">
            Cadastro de cliente
          </h1>
          <p className="text-sm text-neutral-500">
            Preencha com cuidado — esses dados são usados para emitir suas passagens.
          </p>
        </header>

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-lg text-neutral-900">Dados pessoais</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <TextField
              label="Nome*"
              name="nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              error={errors['dados_pessoais.nome']}
            />
            <TextField
              label="Sobrenome"
              name="sobrenome"
              value={sobrenome}
              onChange={(e) => setSobrenome(e.target.value)}
            />
            <MaskedInput
              label="CPF*"
              name="cpf"
              mask="cpf"
              value={cpfRaw}
              onChange={(_, raw) => setCpfRaw(raw)}
              required
              error={cpfLiveError ?? errors['dados_pessoais.cpf']}
            />
            <TextField
              label="Data de nascimento"
              name="data_nascimento"
              type="date"
              value={dataNascimento}
              onChange={(e) => setDataNascimento(e.target.value)}
            />
            <TextField
              label="E-mail"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors['dados_pessoais.email']}
            />
            <MaskedInput
              label="Telefone"
              name="telefone"
              mask="telefone"
              value={telefoneRaw}
              onChange={(_, raw) => setTelefoneRaw(raw)}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-lg text-neutral-900">Passaporte (opcional)</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <TextField
              label="Número do passaporte"
              name="passaporte_numero"
              value={passaporteNumero}
              onChange={(e) => setPassaporteNumero(e.target.value)}
            />
            <TextField
              label="Validade"
              name="passaporte_validade"
              type="date"
              value={passaporteValidade}
              onChange={(e) => setPassaporteValidade(e.target.value)}
            />
          </div>
        </section>

        <PassageirosFieldArray value={passageiros} onChange={setPassageiros} />

        <ProgramasField value={programas} onChange={setProgramas} />

        <LgpdCheckbox checked={lgpdChecked} onChange={setLgpdChecked} />

        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-end">
          <Button
            type="submit"
            data-testid="onboarding-submit"
            disabled={!canSubmit}
          >
            {submitting ? 'Enviando…' : 'Enviar cadastro'}
          </Button>
        </div>
      </form>
    </PublicLayout>
  );
}
