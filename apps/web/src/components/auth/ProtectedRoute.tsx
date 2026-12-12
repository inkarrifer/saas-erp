import { type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { CodigoModulo, RolUsuario } from '@saas-erp/shared';
import { ShieldAlert } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  hasModule,
  hasPermission,
  hasRole,
  useAuthStore,
} from '@/stores/auth.store';

export interface ProtectedRouteProps {
  children: ReactNode;
  roles?: RolUsuario[];
  permissions?: string[];
  modules?: CodigoModulo[];
}

export default function ProtectedRoute({
  children,
  roles,
  permissions,
  modules,
}: ProtectedRouteProps) {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const modulosActivos = useAuthStore((s) => s.modulosActivos);
  const isBootstrapping = useAuthStore((s) => s.isBootstrapping);

  if (isBootstrapping) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#090e1a] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-xs font-medium text-muted-foreground">
            Cargando sesión y módulos...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const roleOk = hasRole(user, roles);
  const permOk = hasPermission(user, permissions);
  const modOk = hasModule(user, modulosActivos, modules);

  if (!roleOk || !permOk || !modOk) {
    const reason = !modOk
      ? 'Este módulo no está habilitado en el plan actual de tu empresa.'
      : 'No cuentas con los roles o permisos necesarios para acceder a esta vista.';

    return (
      <div className="space-y-6">
        <PageHeader
          title="Acceso Restringido"
          subtitle={reason}
          icon={ShieldAlert}
          badge="403"
          variant="purple"
        />
        <Card>
          <CardContent className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">{reason}</p>
            <Button asChild variant="outline" size="sm">
              <Link to="/">Volver al inicio</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
