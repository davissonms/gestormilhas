import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { LoginPage } from './features/auth/LoginPage.js';
import { LogoutAction } from './features/auth/LogoutAction.js';
import { RequireAuth } from './features/auth/RequireAuth.js';
import { AuthenticatedLayout } from './features/layout/AuthenticatedLayout.js';
import { ClientesPage } from './features/clientes/ClientesPage.js';
import { ClienteFormPage } from './features/clientes/ClienteFormPage.js';
import { ClienteDetailPage } from './features/clientes/ClienteDetailPage.js';
import { OnboardingQueuePage } from './features/onboarding/OnboardingQueuePage.js';
import { OnboardingLinkPage } from './features/onboarding/OnboardingLinkPage.js';
import { OnboardingReviewPage } from './features/onboarding/OnboardingReviewPage.js';
import { OnboardingPublicPage } from './features/onboarding-public/OnboardingPublicPage.js';
import { OnboardingSuccessPage } from './features/onboarding-public/components/OnboardingSuccessPage.js';
import { ContaDetailPage } from './features/contas/ContaDetailPage.js';

const authed = (el: React.ReactNode) => (
  <RequireAuth>
    <AuthenticatedLayout>{el}</AuthenticatedLayout>
  </RequireAuth>
);

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/logout', element: <LogoutAction /> },
  { path: '/', element: <Navigate to="/clientes" replace /> },
  { path: '/clientes', element: authed(<ClientesPage />) },
  { path: '/clientes/novo', element: authed(<ClienteFormPage mode="create" />) },
  { path: '/clientes/:id', element: authed(<ClienteDetailPage />) },
  { path: '/clientes/:id/editar', element: authed(<ClienteFormPage mode="edit" />) },
  { path: '/contas/:id', element: authed(<ContaDetailPage />) },
  // Authenticated onboarding routes — placed BEFORE the public catch-all so
  // react-router-v6 prefers the static segments (`links`, `respostas`).
  { path: '/onboarding', element: authed(<OnboardingQueuePage />) },
  { path: '/onboarding/links', element: authed(<OnboardingLinkPage />) },
  { path: '/onboarding/respostas/:id', element: authed(<OnboardingReviewPage />) },
  // Public surface (sem RequireAuth / AuthenticatedLayout — usa PublicLayout):
  { path: '/onboarding/sucesso', element: <OnboardingSuccessPage /> },
  // The token route MUST come last among `/onboarding/*` so its dynamic
  // segment doesn't shadow the static ones above. Backend already emits
  // `${WEB_ORIGIN}/onboarding/${token}` (apps/api/src/services/onboarding.ts).
  { path: '/onboarding/:token', element: <OnboardingPublicPage /> },
  { path: '*', element: <Navigate to="/clientes" replace /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
