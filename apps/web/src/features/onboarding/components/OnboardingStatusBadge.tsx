/**
 * OnboardingStatusBadge — Badge variant mapping for the 4 form statuses
 * (enviado / respondido / importado / descartado).
 */
import { Badge, type BadgeVariant } from '@gestormilhas/ui';
import type { OnboardingStatusValue } from '@gestormilhas/shared';

const VARIANTS: Record<OnboardingStatusValue, BadgeVariant> = {
  enviado: 'neutral',
  respondido: 'warning',
  importado: 'success',
  descartado: 'danger',
};

const LABELS: Record<OnboardingStatusValue, string> = {
  enviado: 'Aguardando',
  respondido: 'Respondido',
  importado: 'Importado',
  descartado: 'Descartado',
};

export interface OnboardingStatusBadgeProps {
  status: OnboardingStatusValue;
}

export function OnboardingStatusBadge({ status }: OnboardingStatusBadgeProps) {
  return <Badge variant={VARIANTS[status]}>{LABELS[status]}</Badge>;
}
