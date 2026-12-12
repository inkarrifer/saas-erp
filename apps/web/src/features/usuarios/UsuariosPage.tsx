import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateUsuarioInput,
  createUsuarioSchema,
  EstadoGeneral,
  type PaginatedResponse,
  RolUsuario,
  type SucursalDto,
  TENANT_ASSIGNABLE_ROLES,
  type UpdateUsuarioInput,
  updateUsuarioSchema,
  type UsuarioDto,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Plus, Search, UserCheck, Users, UserX } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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
import { useAuthStore } from '@/stores/auth.store';

interface UsuariosResponse extends PaginatedResponse<UsuarioDto> {
  quota: { currentActive: number; maxAllowed: number | null };
}

export default function UsuariosPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const currentUserId = useAuthStore((s) => s.user?.id);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [rolFilter, setRolFilter] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UsuarioDto | null>(null);
  const [toggleTarget, setToggleTarget] = useState<UsuarioDto | null>(null);

  const usersQuery = useQuery({
    queryKey: ['usuarios', page, search, rolFilter],
    queryFn: async () => {
      const { data } = await apiClient.get<UsuariosResponse>('/usuarios', {
        params: {
          page,
          limit: 10,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(rolFilter ? { rol: rolFilter } : {}),
        },
      });
      return data;
    },
  });

  const branchesQuery = useQuery({
    queryKey: ['sucursales', 'active-all'],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<SucursalDto>>(
        '/sucursales',
        { params: { page: 1, limit: 100, estado: EstadoGeneral.ACTIVO } },
      );
      return data.items;
    },
  });

  const createForm = useForm<CreateUsuarioInput>({
    resolver: zodResolver(createUsuarioSchema),
    defaultValues: {
      nombre: '',
      email: '',
      password: '',
      rol: RolUsuario.CAJERO,
      sucursales: [],
    },
  });

  const editForm = useForm<UpdateUsuarioInput>({
    resolver: zodResolver(updateUsuarioSchema),
    defaultValues: {
      nombre: '',
      password: '',
      rol: RolUsuario.CAJERO,
      sucursales: [],
    },
  });

  const saveCreateMutation = useMutation({
    mutationFn: (values: CreateUsuarioInput) =>
      apiClient.post('/usuarios', values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
      setModalOpen(false);
      createForm.reset();
      toast({ title: 'Usuario creado', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'No se pudo crear el usuario',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const saveEditMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: UpdateUsuarioInput }) =>
      apiClient.patch(`/usuarios/${id}`, values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
      setModalOpen(false);
      setEditing(null);
      toast({ title: 'Usuario actualizado', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Error actualizando usuario',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) =>
      activo
        ? apiClient.patch(`/usuarios/${id}`, { activo: true })
        : apiClient.delete(`/usuarios/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
      setToggleTarget(null);
      toast({ title: 'Estado de usuario actualizado', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'No se pudo cambiar el estado',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const openCreate = () => {
    setEditing(null);
    const defaultBranch = branchesQuery.data?.[0];
    createForm.reset({
      nombre: '',
      email: '',
      password: '',
      rol: RolUsuario.CAJERO,
      sucursales: defaultBranch
        ? [{ sucursalId: defaultBranch.id, esPredeterminada: true }]
        : [],
    });
    setModalOpen(true);
  };

  const openEdit = (u: UsuarioDto) => {
    setEditing(u);
    editForm.reset({
      nombre: u.nombre,
      password: '',
      rol: u.rol as (typeof TENANT_ASSIGNABLE_ROLES)[number],
      sucursales: u.sucursalesAsignadas.map((s) => ({
        sucursalId: s.sucursalId,
        esPredeterminada: s.esPredeterminada,
      })),
    });
    setModalOpen(true);
  };

  const activeSucursales = editing
    ? (editForm.watch('sucursales') ?? [])
    : (createForm.watch('sucursales') ?? []);

  const currentRole = editing ? editForm.watch('rol') : createForm.watch('rol');

  const toggleBranchSelection = (sucursalId: string, checked: boolean) => {
    const next = checked
      ? [
          ...activeSucursales,
          {
            sucursalId,
            esPredeterminada: activeSucursales.length === 0,
          },
        ]
      : activeSucursales.filter((s) => s.sucursalId !== sucursalId);

    if (editing) {
      editForm.setValue('sucursales', next, { shouldDirty: true });
    } else {
      createForm.setValue('sucursales', next, { shouldDirty: true });
    }
  };

  const setDefaultBranch = (sucursalId: string) => {
    const next = activeSucursales.map((s) => ({
      ...s,
      esPredeterminada: s.sucursalId === sucursalId,
    }));
    if (editing) {
      editForm.setValue('sucursales', next, { shouldDirty: true });
    } else {
      createForm.setValue('sucursales', next, { shouldDirty: true });
    }
  };

  const quotaText = usersQuery.data?.quota
    ? usersQuery.data.quota.maxAllowed !== null
      ? `${usersQuery.data.quota.currentActive} / ${usersQuery.data.quota.maxAllowed} activos`
      : `${usersQuery.data.quota.currentActive} activos`
    : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuarios y Permisos"
        subtitle="Gestión de colaboradores, roles y asignación dinámica multi-sucursal"
        icon={Users}
        badge={quotaText}
        variant="purple"
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="w-4 h-4" />
            Nuevo Usuario
          </Button>
        }
      />

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Buscar por nombre o correo..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>

            <select
              value={rolFilter}
              onChange={(e) => {
                setRolFilter(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Todos los roles</option>
              {TENANT_ASSIGNABLE_ROLES.map((rol) => (
                <option key={rol} value={rol}>
                  {rol}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Usuario</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Sucursales Asignadas</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {usersQuery.isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    Cargando usuarios...
                  </TableCell>
                </TableRow>
              ) : usersQuery.data?.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    No se encontraron usuarios.
                  </TableCell>
                </TableRow>
              ) : (
                usersQuery.data?.items.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="font-semibold">{u.nombre}</div>
                      <div className="text-xs text-muted-foreground">
                        {u.email}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{u.rol}</Badge>
                    </TableCell>
                    <TableCell>
                      {u.rol === RolUsuario.ADMIN ? (
                        <span className="text-xs text-muted-foreground">
                          Todas las sucursales activas
                        </span>
                      ) : u.sucursalesAsignadas.length === 0 ? (
                        <span className="text-xs text-amber-600">
                          Sin asignar
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {u.sucursalesAsignadas.map((s) => (
                            <Badge
                              key={s.sucursalId}
                              variant={s.esPredeterminada ? 'default' : 'secondary'}
                              className="text-[10px]"
                            >
                              {s.nombre}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={u.activo ? 'default' : 'secondary'}>
                        {u.activo ? 'ACTIVO' : 'INACTIVO'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEdit(u)}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </Button>
                        {u.id !== currentUserId && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setToggleTarget(u)}
                          >
                            {u.activo ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                Desactivar
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                Activar
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <ModalPortal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Editar Usuario — ${editing.nombre}` : 'Nuevo Usuario'}
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={
            editing
              ? editForm.handleSubmit((values) =>
                  saveEditMutation.mutate({ id: editing.id, values }),
                )
              : createForm.handleSubmit((values) =>
                  saveCreateMutation.mutate(values),
                )
          }
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Nombre</label>
              {editing ? (
                <Input {...editForm.register('nombre')} />
              ) : (
                <Input {...createForm.register('nombre')} />
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Rol</label>
              <select
                {...(editing
                  ? editForm.register('rol')
                  : createForm.register('rol'))}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {TENANT_ASSIGNABLE_ROLES.map((rol) => (
                  <option key={rol} value={rol}>
                    {rol}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!editing && (
            <div className="space-y-1">
              <label className="text-xs font-semibold">Correo electrónico</label>
              <Input
                type="email"
                {...createForm.register('email')}
                placeholder="cajero@empresa.com"
              />
              {createForm.formState.errors.email && (
                <p className="text-xs text-red-600">
                  {createForm.formState.errors.email.message}
                </p>
              )}
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-semibold">
              {editing ? 'Nueva contraseña (opcional)' : 'Contraseña'}
            </label>
            {editing ? (
              <Input
                type="password"
                {...editForm.register('password')}
                placeholder="Dejar vacío para mantener"
              />
            ) : (
              <Input
                type="password"
                {...createForm.register('password')}
                placeholder="Mínimo 6 caracteres"
              />
            )}
          </div>

          {currentRole !== RolUsuario.ADMIN && (
            <div className="space-y-2 pt-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Sucursales Permitidas (Acceso Multi-Sucursal)
              </label>
              <div className="space-y-1.5 max-h-44 overflow-y-auto custom-scrollbar pr-1">
                {branchesQuery.data?.map((branch) => {
                  const selected = activeSucursales.find(
                    (s) => s.sucursalId === branch.id,
                  );
                  return (
                    <div
                      key={branch.id}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800"
                    >
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selected)}
                          onChange={(e) =>
                            toggleBranchSelection(branch.id, e.target.checked)
                          }
                          className="w-4 h-4 accent-primary"
                        />
                        <span>{branch.nombre}</span>
                      </label>
                      {selected && (
                        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                          <input
                            type="radio"
                            name="defaultBranch"
                            checked={Boolean(selected.esPredeterminada)}
                            onChange={() => setDefaultBranch(branch.id)}
                          />
                          Principal
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={
                saveCreateMutation.isPending || saveEditMutation.isPending
              }
            >
              {saveCreateMutation.isPending || saveEditMutation.isPending
                ? 'Guardando...'
                : 'Guardar'}
            </Button>
          </div>
        </form>
      </ModalPortal>

      <AlertDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={() => {
          if (!toggleTarget) return;
          toggleStatusMutation.mutate({
            id: toggleTarget.id,
            activo: !toggleTarget.activo,
          });
        }}
        title={
          toggleTarget?.activo ? 'Desactivar usuario' : 'Reactivar usuario'
        }
        description={
          toggleTarget?.activo
            ? `Se bloqueará el acceso y se cerrarán las sesiones activas de ${toggleTarget.nombre}.`
            : `Se habilitará nuevamente el acceso de ${toggleTarget?.nombre ?? ''}.`
        }
        confirmLabel={toggleTarget?.activo ? 'Desactivar' : 'Reactivar'}
        variant={toggleTarget?.activo ? 'destructive' : 'default'}
        loading={toggleStatusMutation.isPending}
      />
    </div>
  );
}
