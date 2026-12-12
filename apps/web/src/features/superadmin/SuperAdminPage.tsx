import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CodigoModulo,
  type CreateEmpresaInput,
  createEmpresaSchema,
  type CreatePlanInput,
  createPlanSchema,
  type EmpresaListItemDto,
  EstadoEmpresa,
  type PaginatedResponse,
  type PlanDto,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Layers,
  PauseCircle,
  Plus,
  Search,
  Settings2,
  Shield,
  Sparkles,
} from 'lucide-react';
import KpiCard from '@/components/KpiCard';
import PageHeader from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';

interface SuperAdminMetrics {
  totalEmpresas: number;
  activas: number;
  trial: number;
  suspendidas: number;
  planesActivos: number;
}

const ALL_MODULES = Object.values(CodigoModulo);

const ESTADO_BADGE_VARIANT: Record<
  EstadoEmpresa,
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  [EstadoEmpresa.ACTIVA]: 'default',
  [EstadoEmpresa.TRIAL]: 'secondary',
  [EstadoEmpresa.SUSPENDIDA]: 'destructive',
  [EstadoEmpresa.CANCELADA]: 'outline',
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export default function SuperAdminPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'empresas' | 'planes'>('empresas');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [estadoFilter, setEstadoFilter] = useState<string>('');

  const [createEmpresaOpen, setCreateEmpresaOpen] = useState(false);
  const [modulesModalEmpresa, setModulesModalEmpresa] =
    useState<EmpresaListItemDto | null>(null);
  const [moduleDraft, setModuleDraft] = useState<Record<CodigoModulo, boolean>>(
    () =>
      Object.fromEntries(ALL_MODULES.map((m) => [m, false])) as Record<
        CodigoModulo,
        boolean
      >,
  );

  const [statusModalEmpresa, setStatusModalEmpresa] =
    useState<EmpresaListItemDto | null>(null);
  const [statusDraft, setStatusDraft] = useState<EstadoEmpresa>(
    EstadoEmpresa.ACTIVA,
  );
  const [planDraft, setPlanDraft] = useState<string>('');

  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlanDto | null>(null);

  const metricsQuery = useQuery({
    queryKey: ['superadmin', 'metrics'],
    queryFn: async () => {
      const { data } = await apiClient.get<SuperAdminMetrics>(
        '/superadmin/metrics',
      );
      return data;
    },
  });

  const plansQuery = useQuery({
    queryKey: ['superadmin', 'plans'],
    queryFn: async () => {
      const { data } = await apiClient.get<PlanDto[]>('/superadmin/plans');
      return data;
    },
  });

  const empresasQuery = useQuery({
    queryKey: ['superadmin', 'empresas', page, search, estadoFilter],
    queryFn: async () => {
      const { data } = await apiClient.get<
        PaginatedResponse<EmpresaListItemDto>
      >('/superadmin/empresas', {
        params: {
          page,
          limit: 10,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(estadoFilter ? { estado: estadoFilter } : {}),
        },
      });
      return data;
    },
  });

  const empresaForm = useForm<CreateEmpresaInput>({
    resolver: zodResolver(createEmpresaSchema),
    defaultValues: {
      nombre: '',
      ruc: '',
      slug: '',
      estado: EstadoEmpresa.TRIAL,
      planId: '',
      nombreComercial: '',
      sucursalNombre: 'Sucursal Principal',
      adminNombre: '',
      adminEmail: '',
      adminPassword: '',
    },
  });

  const planForm = useForm<CreatePlanInput>({
    resolver: zodResolver(createPlanSchema),
    defaultValues: {
      codigo: '',
      nombre: '',
      precioMensual: 49,
      maxSucursales: 1,
      maxUsuarios: 3,
      modulosBase: [
        CodigoModulo.POS_CORE,
        CodigoModulo.INVENTARIO_BASE,
        CodigoModulo.CAJA_TURNOS,
      ],
      activo: true,
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['superadmin'] });
  };

  const createEmpresaMutation = useMutation({
    mutationFn: (input: CreateEmpresaInput) =>
      apiClient.post('/superadmin/empresas', input),
    onSuccess: () => {
      invalidateAll();
      setCreateEmpresaOpen(false);
      empresaForm.reset();
      toast({
        title: 'Empresa creada',
        description: 'Tenant, sucursal matriz y administrador inicial listos.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'No se pudo crear la empresa',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const updateModulesMutation = useMutation({
    mutationFn: ({
      id,
      modulos,
    }: {
      id: string;
      modulos: Array<{ modulo: CodigoModulo; activo: boolean }>;
    }) => apiClient.put(`/superadmin/empresas/${id}/modulos`, { modulos }),
    onSuccess: () => {
      invalidateAll();
      setModulesModalEmpresa(null);
      toast({
        title: 'Módulos actualizados',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error actualizando módulos',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const updateEstadoMutation = useMutation({
    mutationFn: ({
      id,
      estado,
      planId,
    }: {
      id: string;
      estado: EstadoEmpresa;
      planId: string | null;
    }) => apiClient.patch(`/superadmin/empresas/${id}/estado`, { estado, planId }),
    onSuccess: () => {
      invalidateAll();
      setStatusModalEmpresa(null);
      toast({
        title: 'Estado de empresa actualizado',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error al actualizar estado',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const savePlanMutation = useMutation({
    mutationFn: (input: CreatePlanInput) =>
      editingPlan
        ? apiClient.patch(`/superadmin/plans/${editingPlan.id}`, input)
        : apiClient.post('/superadmin/plans', input),
    onSuccess: () => {
      invalidateAll();
      setPlanModalOpen(false);
      setEditingPlan(null);
      planForm.reset();
      toast({
        title: editingPlan ? 'Plan actualizado' : 'Plan creado',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error guardando plan',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const openModulesModal = (empresa: EmpresaListItemDto) => {
    const activeMap = new Map(empresa.modulos.map((m) => [m.modulo, m.activo]));
    setModuleDraft(
      Object.fromEntries(
        ALL_MODULES.map((mod) => [mod, activeMap.get(mod) ?? false]),
      ) as Record<CodigoModulo, boolean>,
    );
    setModulesModalEmpresa(empresa);
  };

  const openStatusModal = (empresa: EmpresaListItemDto) => {
    setStatusDraft(empresa.estado);
    setPlanDraft(empresa.planId ?? '');
    setStatusModalEmpresa(empresa);
  };

  const openCreatePlan = () => {
    setEditingPlan(null);
    planForm.reset({
      codigo: '',
      nombre: '',
      precioMensual: 49,
      maxSucursales: 1,
      maxUsuarios: 3,
      modulosBase: [
        CodigoModulo.POS_CORE,
        CodigoModulo.INVENTARIO_BASE,
        CodigoModulo.CAJA_TURNOS,
      ],
      activo: true,
    });
    setPlanModalOpen(true);
  };

  const openEditPlan = (plan: PlanDto) => {
    setEditingPlan(plan);
    planForm.reset({
      codigo: plan.codigo,
      nombre: plan.nombre,
      precioMensual: Number(plan.precioMensual),
      maxSucursales: plan.maxSucursales,
      maxUsuarios: plan.maxUsuarios,
      modulosBase: plan.modulosBase,
      activo: plan.activo,
    });
    setPlanModalOpen(true);
  };

  const selectedPlanMods = planForm.watch('modulosBase') ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plataforma SaaS"
        subtitle="Administración multi-tenant de empresas clientes, planes y módulos activables"
        icon={Shield}
        badge="SuperAdmin"
        variant="purple"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={openCreatePlan}>
              <Layers className="w-4 h-4" />
              Nuevo Plan
            </Button>
            <Button
              size="sm"
              onClick={() => {
                empresaForm.reset();
                setCreateEmpresaOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              Nueva Empresa
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Empresas Totales"
          value={metricsQuery.data?.totalEmpresas ?? 0}
          hint={`${metricsQuery.data?.planesActivos ?? 0} planes activos`}
          icon={Building2}
          accent="purple"
        />
        <KpiCard
          label="Empresas Activas"
          value={metricsQuery.data?.activas ?? 0}
          hint="En producción"
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          label="En Trial"
          value={metricsQuery.data?.trial ?? 0}
          hint="Evaluación activa"
          icon={Sparkles}
          accent="indigo"
        />
        <KpiCard
          label="Suspendidas"
          value={metricsQuery.data?.suspendidas ?? 0}
          hint="Acceso bloqueado"
          icon={PauseCircle}
          accent="amber"
        />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <Button
          size="sm"
          variant={activeTab === 'empresas' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('empresas')}
        >
          <Building2 className="w-4 h-4" />
          Empresas ({empresasQuery.data?.meta.total ?? 0})
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'planes' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('planes')}
        >
          <Layers className="w-4 h-4" />
          Planes ({plansQuery.data?.length ?? 0})
        </Button>
      </div>

      {activeTab === 'empresas' && (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row gap-3 justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Buscar por nombre, slug o RUC..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="pl-9"
                />
              </div>

              <select
                value={estadoFilter}
                onChange={(e) => {
                  setEstadoFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Todos los estados</option>
                {Object.values(EstadoEmpresa).map((est) => (
                  <option key={est} value={est}>
                    {est}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Módulos Activos</TableHead>
                  <TableHead>Recursos</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {empresasQuery.isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                      Cargando empresas...
                    </TableCell>
                  </TableRow>
                ) : empresasQuery.data?.items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                      No se encontraron empresas con los filtros actuales.
                    </TableCell>
                  </TableRow>
                ) : (
                  empresasQuery.data?.items.map((emp) => {
                    const activeMods = emp.modulos.filter((m) => m.activo);
                    return (
                      <TableRow key={emp.id}>
                        <TableCell>
                          <div className="font-semibold text-foreground">
                            {emp.nombre}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            /{emp.slug} {emp.ruc ? `· RUC ${emp.ruc}` : ''}
                          </div>
                        </TableCell>
                        <TableCell>
                          {emp.plan ? (
                            <Badge variant="outline">{emp.plan.nombre}</Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Sin plan
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={ESTADO_BADGE_VARIANT[emp.estado]}>
                            {emp.estado}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {activeMods.map((m) => (
                              <Badge
                                key={m.modulo}
                                variant="secondary"
                                className="text-[10px]"
                              >
                                {m.modulo}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {emp._count.sucursales} suc. · {emp._count.usuarios}{' '}
                          usr.
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openModulesModal(emp)}
                            >
                              Módulos
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openStatusModal(emp)}
                            >
                              <Settings2 className="w-4 h-4" />
                              Estado
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>

            {empresasQuery.data && empresasQuery.data.meta.totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-muted-foreground">
                <span>
                  Página {empresasQuery.data.meta.page} de{' '}
                  {empresasQuery.data.meta.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= empresasQuery.data.meta.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'planes' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {plansQuery.data?.map((plan) => (
            <Card key={plan.id} className="relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-[3px] bg-purple-600" />
              <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
                <div>
                  <Badge variant="outline" className="mb-1.5">
                    {plan.codigo}
                  </Badge>
                  <CardTitle className="text-lg">{plan.nombre}</CardTitle>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => openEditPlan(plan)}
                >
                  Editar
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-2xl font-extrabold">
                  S/ {plan.precioMensual}
                  <span className="text-xs font-normal text-muted-foreground">
                    {' '}
                    / mes
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Hasta {plan.maxSucursales} sucursales · {plan.maxUsuarios}{' '}
                  usuarios · {plan._count?.empresas ?? 0} empresas
                </p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {plan.modulosBase.map((mod) => (
                    <Badge key={mod} variant="secondary" className="text-[10px]">
                      {mod}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal: Nueva Empresa */}
      <ModalPortal
        open={createEmpresaOpen}
        onClose={() => setCreateEmpresaOpen(false)}
        title="Registrar Nueva Empresa (Tenant)"
        description="Crea la empresa, su configuración inicial, sucursal matriz, módulos del plan y usuario ADMIN."
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={empresaForm.handleSubmit((values) =>
            createEmpresaMutation.mutate(values),
          )}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Nombre / Razón Social</label>
              <Input
                {...empresaForm.register('nombre', {
                  onChange: (e) => {
                    if (!empresaForm.getFieldState('slug').isDirty) {
                      empresaForm.setValue('slug', slugify(e.target.value));
                    }
                  },
                })}
                placeholder="Bodega San Martín S.A.C."
              />
              {empresaForm.formState.errors.nombre && (
                <p className="text-xs text-red-600">
                  {empresaForm.formState.errors.nombre.message}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Slug único</label>
              <Input
                {...empresaForm.register('slug')}
                placeholder="bodega-san-martin"
              />
              {empresaForm.formState.errors.slug && (
                <p className="text-xs text-red-600">
                  {empresaForm.formState.errors.slug.message}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">RUC (opcional)</label>
              <Input {...empresaForm.register('ruc')} placeholder="2060..." />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Plan Base</label>
              <select
                {...empresaForm.register('planId')}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Módulos V1 por defecto</option>
                {plansQuery.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre} (S/ {p.precioMensual})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Estado inicial</label>
              <select
                {...empresaForm.register('estado')}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value={EstadoEmpresa.TRIAL}>TRIAL</option>
                <option value={EstadoEmpresa.ACTIVA}>ACTIVA</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Sucursal Matriz</label>
              <Input {...empresaForm.register('sucursalNombre')} />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              Administrador Inicial del Tenant
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Nombre</label>
                <Input
                  {...empresaForm.register('adminNombre')}
                  placeholder="Carlos Pérez"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Correo</label>
                <Input
                  type="email"
                  {...empresaForm.register('adminEmail')}
                  placeholder="admin@empresa.com"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Contraseña</label>
                <Input
                  type="password"
                  {...empresaForm.register('adminPassword')}
                  placeholder="Mín. 6 chars"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateEmpresaOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={createEmpresaMutation.isPending}>
              {createEmpresaMutation.isPending
                ? 'Creando...'
                : 'Crear Empresa'}
            </Button>
          </div>
        </form>
      </ModalPortal>

      {/* Modal: Módulos de Empresa */}
      <ModalPortal
        open={Boolean(modulesModalEmpresa)}
        onClose={() => setModulesModalEmpresa(null)}
        title={`Módulos — ${modulesModalEmpresa?.nombre ?? ''}`}
        description="Activa o desactiva módulos en tiempo real para este cliente."
      >
        <div className="space-y-2">
          {ALL_MODULES.map((mod) => (
            <label
              key={mod}
              className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
            >
              <span className="text-sm font-medium">{mod}</span>
              <input
                type="checkbox"
                checked={moduleDraft[mod] ?? false}
                onChange={(e) =>
                  setModuleDraft((prev) => ({
                    ...prev,
                    [mod]: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-primary cursor-pointer"
              />
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <Button
            variant="outline"
            onClick={() => setModulesModalEmpresa(null)}
          >
            Cancelar
          </Button>
          <Button
            disabled={updateModulesMutation.isPending}
            onClick={() => {
              if (!modulesModalEmpresa) return;
              updateModulesMutation.mutate({
                id: modulesModalEmpresa.id,
                modulos: ALL_MODULES.map((modulo) => ({
                  modulo,
                  activo: Boolean(moduleDraft[modulo]),
                })),
              });
            }}
          >
            Guardar Módulos
          </Button>
        </div>
      </ModalPortal>

      {/* Modal: Estado y Plan */}
      <ModalPortal
        open={Boolean(statusModalEmpresa)}
        onClose={() => setStatusModalEmpresa(null)}
        title={`Estado y Plan — ${statusModalEmpresa?.nombre ?? ''}`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold">Estado de Cuenta</label>
            <select
              value={statusDraft}
              onChange={(e) => setStatusDraft(e.target.value as EstadoEmpresa)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {Object.values(EstadoEmpresa).map((est) => (
                <option key={est} value={est}>
                  {est}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold">Plan Asociado</label>
            <select
              value={planDraft}
              onChange={(e) => setPlanDraft(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Sin plan</option>
              {plansQuery.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setStatusModalEmpresa(null)}
            >
              Cancelar
            </Button>
            <Button
              disabled={updateEstadoMutation.isPending}
              onClick={() => {
                if (!statusModalEmpresa) return;
                updateEstadoMutation.mutate({
                  id: statusModalEmpresa.id,
                  estado: statusDraft,
                  planId: planDraft || null,
                });
              }}
            >
              Actualizar
            </Button>
          </div>
        </div>
      </ModalPortal>

      {/* Modal: Crear / Editar Plan */}
      <ModalPortal
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={editingPlan ? `Editar Plan ${editingPlan.codigo}` : 'Nuevo Plan'}
      >
        <form
          onSubmit={planForm.handleSubmit((values) =>
            savePlanMutation.mutate(values),
          )}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Código</label>
              <Input
                {...planForm.register('codigo')}
                placeholder="PRO_ERP"
                disabled={Boolean(editingPlan)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Nombre</label>
              <Input
                {...planForm.register('nombre')}
                placeholder="Plan Pro Mini-ERP"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Precio Mensual (S/)</label>
              <Input
                type="number"
                step="0.01"
                {...planForm.register('precioMensual')}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Máx. Sucursales</label>
              <Input type="number" {...planForm.register('maxSucursales')} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Máx. Usuarios</label>
              <Input type="number" {...planForm.register('maxUsuarios')} />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold">Módulos Base del Plan</label>
            <div className="grid grid-cols-2 gap-2">
              {ALL_MODULES.map((mod) => {
                const checked = selectedPlanMods.includes(mod);
                return (
                  <label
                    key={mod}
                    className="flex items-center gap-2 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...selectedPlanMods, mod]
                          : selectedPlanMods.filter((m) => m !== mod);
                        planForm.setValue('modulosBase', next, {
                          shouldValidate: true,
                        });
                      }}
                    />
                    <span className="truncate">{mod}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPlanModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={savePlanMutation.isPending}>
              {savePlanMutation.isPending ? 'Guardando...' : 'Guardar Plan'}
            </Button>
          </div>
        </form>
      </ModalPortal>
    </div>
  );
}
