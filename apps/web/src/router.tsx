import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { LoginPage } from './features/auth/LoginPage.js';
import { LogoutAction } from './features/auth/LogoutAction.js';
import { RequireAuth } from './features/auth/RequireAuth.js';
import { AuthenticatedLayout } from './features/layout/AuthenticatedLayout.js';
import { ClientesPage } from './features/clientes/ClientesPage.js';

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/logout', element: <LogoutAction /> },
  { path: '/', element: <Navigate to="/clientes" replace /> },
  {
    path: '/clientes',
    element: (
      <RequireAuth>
        <AuthenticatedLayout>
          <ClientesPage />
        </AuthenticatedLayout>
      </RequireAuth>
    ),
  },
  { path: '*', element: <Navigate to="/clientes" replace /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
