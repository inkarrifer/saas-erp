import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type AuthLoginResponse,
  type LoginInput,
  loginSchema,
} from '@saas-erp/shared';
import { Eye, EyeOff, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { resolvedTheme, setTheme } = useTheme();

  const user = useAuthStore((s) => s.user);
  const setLoginSession = useAuthStore((s) => s.setLoginSession);

  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  if (user) {
    const from =
      (location.state as { from?: { pathname?: string } } | null)?.from
        ?.pathname || '/';
    return <Navigate to={from} replace />;
  }

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const { data } = await apiClient.post<AuthLoginResponse>(
        '/auth/login',
        values,
      );
      setLoginSession(data);
      toast({
        title: `Bienvenido, ${data.user.nombre}`,
        description: data.empresa
          ? `Conectado a ${data.empresa.nombre}`
          : 'Sesión de Super Administrador',
        variant: 'success',
      });
      const from =
        (location.state as { from?: { pathname?: string } } | null)?.from
          ?.pathname || '/';
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Credenciales inválidas'));
    }
  };

  return (
    <div className="min-h-screen h-screen overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-[#090e1a] text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-extrabold shadow-sm">
            S
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight">SaaS ERP Modular</p>
            <p className="text-[11px] text-muted-foreground">
              POS &amp; Gestión MYPE Multi-Sucursal
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          className="p-2 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Cambiar tema"
        >
          {resolvedTheme === 'dark' ? (
            <Sun className="w-5 h-5" />
          ) : (
            <Moon className="w-5 h-5" />
          )}
        </button>
      </div>

      <div className="w-full max-w-md mx-auto my-8">
        <Card className="relative overflow-hidden border-slate-200/90 dark:border-slate-800/80 shadow-lg">
          <div className="absolute top-0 left-0 right-0 h-[3px] bg-primary" />
          <CardContent className="p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5 text-center">
              <div className="mx-auto w-11 h-11 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight">
                Iniciar Sesión
              </h1>
              <p className="text-xs text-muted-foreground">
                Ingresa con tus credenciales corporativas para acceder a tu
                empresa y sucursales.
              </p>
            </div>

            {serverError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="email"
                  className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="admin@demomype.local"
                    className="pl-9"
                    {...register('email')}
                  />
                </div>
                {errors.email && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="password"
                  className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="pl-9 pr-10"
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                    aria-label={
                      showPassword ? 'Ocultar contraseña' : 'Ver contraseña'
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Verificando sesión...' : 'Ingresar al Sistema'}
              </Button>
            </form>

            {import.meta.env.DEV && (
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center">
                  Cuentas Demo (Solo Desarrollo)
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: 'Admin', email: 'admin@demomype.local' },
                    { label: 'Cajero', email: 'cajero@demomype.local' },
                    { label: 'SuperAdmin', email: 'superadmin@saas-erp.local' },
                  ].map((demo) => (
                    <button
                      key={demo.email}
                      type="button"
                      onClick={() => {
                        setValue('email', demo.email, { shouldValidate: true });
                        setValue('password', 'Demo1234!', {
                          shouldValidate: true,
                        });
                      }}
                      className="px-2 py-1.5 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      {demo.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-center text-[11px] text-muted-foreground">
        Multi-Tenant Seguro · Offline-First Ready · Familia C UI
      </p>
    </div>
  );
}
