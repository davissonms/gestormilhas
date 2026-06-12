import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth.js';

export function LogoutAction() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const ranRef = React.useRef(false);

  React.useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    (async () => {
      await logout();
      navigate('/login', { replace: true });
    })();
  }, [logout, navigate]);

  return (
    <div
      role="status"
      aria-label="Saindo"
      className="min-h-screen flex items-center justify-center bg-neutral-50 text-neutral-500"
    >
      Saindo...
    </div>
  );
}
