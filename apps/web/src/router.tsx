import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { LoginPage } from './features/auth/LoginPage.js';
import { LogoutAction } from './features/auth/LogoutAction.js';
import { RequireAuth } from './features/auth/RequireAuth.js';
import { AuthenticatedLayout } from './features/layout/AuthenticatedLayout.js';
import { ClientesPage } from './features/clientes/ClientesPage.js';
import { ClienteFormPage } from './features/clientes/ClienteFormPage.js';
import { ClienteDetailPage } from './features/clientes/ClienteDetailPage.js';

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
  { path: '*', element: <Navigate to="/clientes" replace /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
