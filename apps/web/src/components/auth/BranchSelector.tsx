import { RolUsuario } from '@saas-erp/shared';
import { Building2, Shield } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { useAuthStore } from '@/stores/auth.store';

export default function BranchSelector() {
  const { toast } = useToast();
  const user = useAuthStore((s) => s.user);
  const sucursalesPermitidas = useAuthStore((s) => s.sucursalesPermitidas);
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);
  const setSucursalActivaId = useAuthStore((s) => s.setSucursalActivaId);

  if (!user) return null;

  if (user.rol === RolUsuario.SUPER_ADMIN) {
    return (
      <Badge variant="outline" className="hidden sm:inline-flex gap-1.5">
        <Shield className="w-3.5 h-3.5 text-primary" />
        Plataforma SaaS
      </Badge>
    );
  }

  if (sucursalesPermitidas.length === 0) {
    return (
      <Badge variant="destructive" className="hidden sm:inline-flex gap-1.5">
        <Building2 className="w-3.5 h-3.5" />
        Sin sucursal asignada
      </Badge>
    );
  }

  if (sucursalesPermitidas.length === 1) {
    return (
      <Badge variant="outline" className="hidden sm:inline-flex gap-1.5">
        <Building2 className="w-3.5 h-3.5 text-primary" />
        {sucursalesPermitidas[0].nombre}
      </Badge>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <Building2 className="w-4 h-4 text-primary shrink-0 hidden sm:block" />
      <select
        aria-label="Sucursal activa"
        value={sucursalActivaId ?? ''}
        onChange={(e) => {
          const nextId = e.target.value;
          const target = sucursalesPermitidas.find((s) => s.id === nextId);
          setSucursalActivaId(nextId);
          if (target) {
            toast({
              title: 'Sucursal cambiada',
              description: `Operando ahora en ${target.nombre}`,
              variant: 'info',
            });
          }
        }}
        className="h-8 max-w-[200px] sm:max-w-[240px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
      >
        {sucursalesPermitidas.map((sucursal) => (
          <option key={sucursal.id} value={sucursal.id}>
            {sucursal.nombre}
            {sucursal.esMatriz ? ' (Matriz)' : ''}
          </option>
        ))}
      </select>
    </div>
  );
}
