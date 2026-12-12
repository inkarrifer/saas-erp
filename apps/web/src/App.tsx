import { useMemo } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from 'next-themes';
import { CodigoModulo, PERMISSIONS, RolUsuario } from '@saas-erp/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  BarChart3,
  Boxes,
  Building2,
  Calculator,
  LayoutDashboard,
  type LucideIcon,
  Package,
  Settings,
  Shield,
  ShoppingCart,
  UserCog,
  Users,
} from 'lucide-react';
import AppLayout, { type NavGroup } from '@/components/AppLayout';
import AuthBootstrap from '@/components/auth/AuthBootstrap';
import BranchSelector from '@/components/auth/BranchSelector';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { ToastProvider, useToast } from '@/components/ui/toast';
import LoginPage from '@/features/auth/LoginPage';
import CajaPage from '@/features/caja/CajaPage';
import ProductosPage from '@/features/catalogo/ProductosPage';
import ClientesPage from '@/features/clientes/ClientesPage';
import ConfiguracionPage from '@/features/configuracion/ConfiguracionPage';
import DashboardPage from '@/features/dashboard/DashboardPage';
import InventarioPage from '@/features/inventario/InventarioPage';
import PosPage from '@/features/pos/PosPage';
import ReportesPage from '@/features/reportes/ReportesPage';
import SucursalesPage from '@/features/sucursales/SucursalesPage';
import SuperAdminPage from '@/features/superadmin/SuperAdminPage';
import UsuariosPage from '@/features/usuarios/UsuariosPage';
import { apiClient } from '@/lib/api-client';
import {
  hasModule,
  hasPermission,
  hasRole,
  useAuthStore,
} from '@/stores/auth.store';

interface NavRuleItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles?: RolUsuario[];
  permissions?: string[];
  modules?: CodigoModulo[];
}

interface NavRuleGroup {
  title?: string;
  items: NavRuleItem[];
}

const NAV_RULES: NavRuleGroup[] = [
  {
    title: 'Operación',
    items: [
      { to: '/', label: 'Resumen', icon: LayoutDashboard },
      {
        to: '/pos',
        label: 'Punto de Venta',
        icon: ShoppingCart,
        modules: [CodigoModulo.POS_CORE],
        permissions: [PERMISSIONS.POS_VENDER],
      },
      {
        to: '/caja',
        label: 'Caja y Turnos',
        icon: Calculator,
        modules: [CodigoModulo.CAJA_TURNOS],
        permissions: [PERMISSIONS.CAJA_ABRIR],
      },
    ],
  },
  {
    title: 'Catálogo & Stock',
    items: [
      {
        to: '/productos',
        label: 'Productos',
        icon: Package,
        modules: [CodigoModulo.INVENTARIO_BASE],
        permissions: [PERMISSIONS.CATALOGO_VER],
      },
      {
        to: '/inventario',
        label: 'Inventario',
        icon: Boxes,
        modules: [CodigoModulo.INVENTARIO_BASE],
        permissions: [PERMISSIONS.INVENTARIO_VER],
      },
    ],
  },
  {
    title: 'Gestión',
    items: [
      {
        to: '/reportes',
        label: 'Reportes',
        icon: BarChart3,
        modules: [CodigoModulo.REPORTES_CORE],
        permissions: [PERMISSIONS.REPORTES_VER],
      },
      {
        to: '/clientes',
        label: 'Clientes',
        icon: Users,
        permissions: [PERMISSIONS.CLIENTES_VER],
      },
      {
        to: '/sucursales',
        label: 'Sucursales',
        icon: Building2,
        permissions: [PERMISSIONS.ADMIN_SUCURSALES],
      },
      {
        to: '/usuarios',
        label: 'Usuarios',
        icon: UserCog,
        permissions: [PERMISSIONS.ADMIN_USUARIOS],
      },
      {
        to: '/configuracion',
        label: 'Configuración',
        icon: Settings,
        permissions: [PERMISSIONS.ADMIN_CONFIGURACION],
      },
      {
        to: '/superadmin',
        label: 'Plataforma SaaS',
        icon: Shield,
        roles: [RolUsuario.SUPER_ADMIN],
      },
    ],
  },
];

function ProtectedShell() {
  const { toast } = useToast();
  const user = useAuthStore((s) => s.user);
  const empresa = useAuthStore((s) => s.empresa);
  const configuracion = useAuthStore((s) => s.configuracion);
  const modulosActivos = useAuthStore((s) => s.modulosActivos);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const clearSession = useAuthStore((s) => s.clearSession);

  const navGroups: NavGroup[] = useMemo(() => {
    return NAV_RULES.map((group) => ({
      title: group.title,
      items: group.items
        .filter(
          (item) =>
            hasRole(user, item.roles) &&
            hasPermission(user, item.permissions) &&
            hasModule(user, modulosActivos, item.modules),
        )
        .map(({ to, label, icon }) => ({ to, label, icon })),
    })).filter((group) => group.items.length > 0);
  }, [user, modulosActivos]);

  const handleLogout = async () => {
    try {
      await apiClient.post('/auth/logout', {
        refreshToken: refreshToken ?? undefined,
      });
    } catch {
      // Limpiar sesión local incluso si la red falló
    } finally {
      clearSession();
      toast({
        title: 'Sesión cerrada',
        variant: 'info',
      });
    }
  };

  const initials = (user?.nombre ?? 'U')
    .split(' ')
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

  return (
    <AppLayout
      brandName={configuracion?.nombreComercial || empresa?.nombre || 'SaaS ERP'}
      navGroups={navGroups}
      sidebarHex={configuracion?.colorPrimario || '#4f46e5'}
      onLogout={handleLogout}
      branchSlot={<BranchSelector />}
      userSlot={
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <div className="hidden sm:flex flex-col items-end leading-tight">
            <span className="text-foreground font-semibold">
              {user?.nombre}
            </span>
            <span className="text-[10px]">{user?.rol}</span>
          </div>
          <div className="w-8 h-8 rounded-full bg-primary/15 text-primary flex items-center justify-center font-bold">
            {initials}
          </div>
        </div>
      }
    />
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <ToastProvider>
          <AuthBootstrap>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />

                <Route
                  element={
                    <ProtectedRoute>
                      <ProtectedShell />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/" element={<DashboardPage />} />

                  <Route
                    path="/pos"
                    element={
                      <ProtectedRoute
                        modules={[CodigoModulo.POS_CORE]}
                        permissions={[PERMISSIONS.POS_VENDER]}
                      >
                        <PosPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/caja"
                    element={
                      <ProtectedRoute
                        modules={[CodigoModulo.CAJA_TURNOS]}
                        permissions={[PERMISSIONS.CAJA_ABRIR]}
                      >
                        <CajaPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/productos"
                    element={
                      <ProtectedRoute
                        modules={[CodigoModulo.INVENTARIO_BASE]}
                        permissions={[PERMISSIONS.CATALOGO_VER]}
                      >
                        <ProductosPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/inventario"
                    element={
                      <ProtectedRoute
                        modules={[CodigoModulo.INVENTARIO_BASE]}
                        permissions={[PERMISSIONS.INVENTARIO_VER]}
                      >
                        <InventarioPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/reportes"
                    element={
                      <ProtectedRoute
                        modules={[CodigoModulo.REPORTES_CORE]}
                        permissions={[PERMISSIONS.REPORTES_VER]}
                      >
                        <ReportesPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/clientes"
                    element={
                      <ProtectedRoute permissions={[PERMISSIONS.CLIENTES_VER]}>
                        <ClientesPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/sucursales"
                    element={
                      <ProtectedRoute
                        permissions={[PERMISSIONS.ADMIN_SUCURSALES]}
                      >
                        <SucursalesPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/usuarios"
                    element={
                      <ProtectedRoute permissions={[PERMISSIONS.ADMIN_USUARIOS]}>
                        <UsuariosPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/configuracion"
                    element={
                      <ProtectedRoute
                        permissions={[PERMISSIONS.ADMIN_CONFIGURACION]}
                      >
                        <ConfiguracionPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/superadmin"
                    element={
                      <ProtectedRoute roles={[RolUsuario.SUPER_ADMIN]}>
                        <SuperAdminPage />
                      </ProtectedRoute>
                    }
                  />
                </Route>
              </Routes>
            </BrowserRouter>
          </AuthBootstrap>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
