import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type AuthMeResponse,
  type CreateSucursalInput,
  createSucursalSchema,
  EstadoGeneral,
  type PaginatedResponse,
  type SucursalDto,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Building2, Edit3, Plus, RotateCcw, Search } from 'lucide-react';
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

interface SucursalesResponse extends PaginatedResponse<SucursalDto> {
  quota: { currentActive: number; maxAllowed: number | null };
}

export default function SucursalesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const setSessionProfile = useAuthStore((s) => s.setSessionProfile);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [estadoFilter, setEstadoFilter] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SucursalDto | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<SucursalDto | null>(null);

  const query = useQuery({
    queryKey: ['sucursales', page, search, estadoFilter],
    queryFn: async () => {
      const { data } = await apiClient.get<SucursalesResponse>('/sucursales', {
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

  const form = useForm<CreateSucursalInput>({
    resolver: zodResolver(createSucursalSchema),
    defaultValues: {
      nombre: '',
      direccion: '',
      telefono: '',
      esMatriz: false,
    },
  });

  const syncSession = async () => {
    try {
      const me = await apiClient.get<AuthMeResponse>('/auth/me');
      setSessionProfile(me.data);
    } catch {
      // ignore
    }
  };

  const saveMutation = useMutation({
    mutationFn: (values: CreateSucursalInput) =>
      editing
        ? apiClient.patch(`/sucursales/${editing.id}`, values)
        : apiClient.post('/sucursales', values),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ['sucursales'] });
      await syncSession();
      setModalOpen(false);
      setEditing(null);
      form.reset();
      toast({
        title: editing ? 'Sucursal actualizada' : 'Sucursal creada',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error guardando sucursal',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: EstadoGeneral }) =>
      estado === EstadoGeneral.INACTIVO
        ? apiClient.delete(`/sucursales/${id}`)
        : apiClient.patch(`/sucursales/${id}`, { estado }),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ['sucursales'] });
      await syncSession();
      setArchiveTarget(null);
      toast({
        title: 'Estado de sucursal actualizado',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'No se pudo actualizar',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const quotaText = query.data?.quota
    ? query.data.quota.maxAllowed !== null
      ? `${query.data.quota.currentActive} / ${query.data.quota.maxAllowed} activas`
      : `${query.data.quota.currentActive} activas`
    : undefined;

  const openCreate = () => {
    setEditing(null);
    form.reset({ nombre: '', direccion: '', telefono: '', esMatriz: false });
    setModalOpen(true);
  };

  const openEdit = (suc: SucursalDto) => {
    setEditing(suc);
    form.reset({
      nombre: suc.nombre,
      direccion: suc.direccion ?? '',
      telefono: suc.telefono ?? '',
      esMatriz: suc.esMatriz,
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sucursales"
        subtitle="Gestión de locales físicos y puntos de operación de la empresa"
        icon={Building2}
        badge={quotaText}
        variant="indigo"
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="w-4 h-4" />
            Nueva Sucursal
          </Button>
        }
      />

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Buscar por nombre o dirección..."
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
              <option value={EstadoGeneral.ACTIVO}>ACTIVO</option>
              <option value={EstadoGeneral.INACTIVO}>INACTIVO</option>
            </select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sucursal</TableHead>
                <TableHead>Dirección</TableHead>
                <TableHead>Teléfono</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    Cargando sucursales...
                  </TableCell>
                </TableRow>
              ) : query.data?.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    No se encontraron sucursales.
                  </TableCell>
                </TableRow>
              ) : (
                query.data?.items.map((suc) => (
                  <TableRow key={suc.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{suc.nombre}</span>
                        {suc.esMatriz && (
                          <Badge variant="default" className="text-[10px]">
                            Matriz
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {suc.direccion || '-'}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {suc.telefono || '-'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          suc.estado === EstadoGeneral.ACTIVO
                            ? 'default'
                            : 'secondary'
                        }
                      >
                        {suc.estado}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEdit(suc)}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </Button>
                        {suc.estado === EstadoGeneral.ACTIVO ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={suc.esMatriz}
                            onClick={() => setArchiveTarget(suc)}
                          >
                            <Archive className="w-3.5 h-3.5" />
                            Archivar
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              archiveMutation.mutate({
                                id: suc.id,
                                estado: EstadoGeneral.ACTIVO,
                              })
                            }
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reactivar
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
        title={editing ? 'Editar Sucursal' : 'Nueva Sucursal'}
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
          className="space-y-4"
        >
          <div className="space-y-1">
            <label className="text-xs font-semibold">Nombre</label>
            <Input {...form.register('nombre')} placeholder="Sucursal Centro" />
            {form.formState.errors.nombre && (
              <p className="text-xs text-red-600">
                {form.formState.errors.nombre.message}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold">Dirección</label>
            <Input {...form.register('direccion')} placeholder="Av. ..." />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold">Teléfono</label>
            <Input {...form.register('telefono')} placeholder="999..." />
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              {...form.register('esMatriz')}
              className="w-4 h-4 accent-primary"
            />
            <span>Designar como sucursal matriz</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Guardando...' : 'Guardar'}
            </Button>
          </div>
        </form>
      </ModalPortal>

      <AlertDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (!archiveTarget) return;
          archiveMutation.mutate({
            id: archiveTarget.id,
            estado: EstadoGeneral.INACTIVO,
          });
        }}
        title="Archivar sucursal"
        description={`¿Deseas archivar "${archiveTarget?.nombre ?? ''}"? Sus ventas e inventario histórico se conservarán intactos.`}
        confirmLabel="Archivar"
        loading={archiveMutation.isPending}
      />
    </div>
  );
}
