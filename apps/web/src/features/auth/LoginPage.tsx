import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { loginSchema, type LoginInput } from '@gestormilhas/shared';
import { AuthLayout, Button, TextField, useToast } from '@gestormilhas/ui';
import { ApiError } from '../../lib/api-client.js';
import { useAuth } from './useAuth.js';

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const toast = useToast();
  const [rootError, setRootError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const mutation = useMutation({
    mutationFn: async (values: LoginInput) => login(values.email, values.password),
    onSuccess: () => {
      setRootError(null);
      navigate('/clientes', { replace: true });
    },
    onError: (err: unknown) => {
      const message =
        err instanceof ApiError
          ? (err.fieldErrors?.[0]?.message ?? err.message)
          : err instanceof Error
            ? err.message
            : 'Erro ao entrar';
      setRootError(message);
      toast.error(message);
    },
  });

  const onSubmit = handleSubmit((values) => mutation.mutate(values));

  return (
    <AuthLayout title="Entrar">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField
          label="E-mail"
          type="email"
          autoComplete="email"
          {...register('email')}
          error={errors.email?.message}
        />
        <TextField
          label="Senha"
          type="password"
          autoComplete="current-password"
          {...register('password')}
          error={errors.password?.message}
        />
        {rootError && (
          <p role="alert" className="text-sm text-danger-500" data-testid="login-root-error">
            {rootError}
          </p>
        )}
        <Button type="submit" variant="primary" size="md" loading={mutation.isPending}>
          Entrar
        </Button>
      </form>
    </AuthLayout>
  );
}
