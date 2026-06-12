/**
 * OnboardingSuccessPage — terminal screen after a public submit (Plan 02-06).
 * No actions besides a softly-styled confirmation. Uses PublicLayout (no auth).
 */
import { PublicLayout } from '@gestormilhas/ui';

export function OnboardingSuccessPage() {
  return (
    <PublicLayout>
      <div className="flex flex-col gap-4 text-center" data-testid="onboarding-success">
        <h1 className="font-display text-3xl text-neutral-900">
          Obrigado pelo envio!
        </h1>
        <p className="text-base text-neutral-700">
          Recebemos suas informações com segurança. O gestor entrará em contato em breve.
        </p>
        <p className="text-sm text-neutral-500">
          Você já pode fechar esta página.
        </p>
      </div>
    </PublicLayout>
  );
}
