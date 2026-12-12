import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CategoriaDto,
  type CreateCategoriaInput,
  createCategoriaSchema,
  EstadoGeneral,
  type PaginatedResponse,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Edit3, FolderTree, Plus, RotateCcw, Search } from 'lucide-react';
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

interface CategoriasPanelProps {
  canManage: boolean;
}

export default function CategoriasPanel({ canManage }: CategoriasPanelProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [estadoFilter, setEstadoFilter] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoriaDto | null>(null);
  const [toggleTarget, setToggleTarget] = useState<CategoriaDto | null>(null);

  const query = useQuery({
    queryKey: ['categorias', page, search, estadoFilter],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<CategoriaDto>>(
        '/categorias',
        {
          params: {
            page,
            limit: 10,
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(estadoFilter ? { estado: estadoFilter } : {}),
          },
        },
      );
      return data;
    },
  });

  const form = useForm<CreateCategoriaInput>({
    resolver: zodResolver(createCategoriaSchema),
    defaultValues: {
      nombre: '',
      descripcion: '',
    },
  });

  const saveMutation = useMutation({
    mutationFn: (values: CreateCategoriaInput) =>
      editing
        ? apiClient.patch(`/categorias/${editing.id}`, values)
        : apiClient.post('/categorias', values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categorias'] });
      queryClient.invalidateQueries({ queryKey: ['categorias-select'] });
      setModalOpen(false);
      setEditing(null);
      form.reset();
      toast({
        title: editing ? 'Categoría actualizada' : 'Categoría creada',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error guardando categoría',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (cat: CategoriaDto) =>
      apiClient.patch(`/categorias/${cat.id}`, {
        estado:
          cat.estado === EstadoGeneral.ACTIVO
            ? EstadoGeneral.INACTIVO
            : EstadoGeneral.ACTIVO,
      }),
    onSuccess: (_, cat) => {
      queryClient.invalidateQueries({ queryKey: ['categorias'] });
      queryClient.invalidateQueries({ queryKey: ['categorias-select'] });
      setToggleTarget(null);
      toast({
        title:
          cat.estado === EstadoGeneral.ACTIVO
            ? 'Categoría archivada'
            : 'Categoría restaurada',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error actualizando estado',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const openCreate = () => {
    setEditing(null);
    form.reset({ nombre: '', descripcion: '' });
    setModalOpen(true);
  };

  const openEdit = (cat: CategoriaDto) => {
    setEditing(cat);
    form.reset({
      nombre: cat.nombre,
      descripcion: cat.descripcion ?? '',
    });
    setModalOpen(true);
  };

  const meta = query.data?.meta;

  return (
    <>
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between sm:items-center">
            <div className="flex flex-col sm:flex-row gap-3 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar categoría..."
                  className="pl-9"
                />
              </div>
              <select
                value={estadoFilter}
                onChange={(e) => {
                  setEstadoFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
              >
                <option value="">Todos los estados</option>
                <option value={EstadoGeneral.ACTIVO}>Activas</option>
                <option value={EstadoGeneral.INACTIVO}>Inactivas</option>
              </select>
            </div>

            {canManage && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="w-4 h-4" />
                Nueva Categoría
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Categoría</TableHead>
                <TableHead>Descripción</TableHead>
                <TableHead>Productos</TableHead>
                <TableHead>Estado</TableHead>
                {canManage && <TableHead className="text-right">Acciones</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.isLoading && (
                <TableRow>
                  <TableCell colSpan={canManage ? 5 : 4} className="text-center py-8 text-muted-foreground">
                    Cargando categorías...
                  </TableCell>
                </TableRow>
              )}

              {!query.isLoading && query.data?.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={canManage ? 5 : 4} className="text-center py-10 text-muted-foreground">
                    <div className="flex flex-col items-center gap-2">
                      <FolderTree className="w-8 h-8 opacity-40" />
                      <span>No hay categorías registradas con los filtros actuales</span>
                    </div>
                  </TableCell>
                </TableRow>
              )}

              {query.data?.items.map((cat) => (
                <TableRow key={cat.id}>
                  <TableCell className="font-semibold">{cat.nombre}</TableCell>
                  <TableCell className="text-muted-foreground max-w-md truncate">
                    {cat.descripcion || '—'}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {cat.productosCount ?? 0} productos
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        cat.estado === EstadoGeneral.ACTIVO
                          ? 'default'
                          : 'outline'
                      }
                    >
                      {cat.estado}
                    </Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEdit(cat)}
                          title="Editar categoría"
                        >
                          <Edit3 className="w-4 h-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setToggleTarget(cat)}
                          title={
                            cat.estado === EstadoGeneral.ACTIVO
                              ? 'Archivar categoría'
                              : 'Restaurar categoría'
                          }
                        >
                          {cat.estado === EstadoGeneral.ACTIVO ? (
                            <Archive className="w-4 h-4 text-amber-600" />
                          ) : (
                            <RotateCcw className="w-4 h-4 text-emerald-600" />
                          )}
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
              <span>
                Página {meta.page} de {meta.totalPages} ({meta.total} categorías)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Anterior
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <ModalPortal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Categoría' : 'Nueva Categoría'}
        description="Organiza tu catálogo para agilizar la búsqueda en el POS y reportes."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setModalOpen(false)}
              disabled={saveMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              onClick={form.handleSubmit((values) => saveMutation.mutate(values))}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? 'Guardando...' : 'Guardar'}
            </Button>
          </>
        }
      >
        <form
          className="space-y-4"
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Nombre *
            </label>
            <Input
              {...form.register('nombre')}
              placeholder="Ej. Abarrotes, Bebidas, Textiles"
            />
            {form.formState.errors.nombre && (
              <p className="text-xs text-destructive">
                {form.formState.errors.nombre.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Descripción
            </label>
            <textarea
              {...form.register('descripcion')}
              rows={3}
              placeholder="Descripción opcional de la categoría"
              className="w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {form.formState.errors.descripcion && (
              <p className="text-xs text-destructive">
                {form.formState.errors.descripcion.message}
              </p>
            )}
          </div>
        </form>
      </ModalPortal>

      <AlertDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={async () => {
          if (toggleTarget) {
            await toggleMutation.mutateAsync(toggleTarget);
          }
        }}
        loading={toggleMutation.isPending}
        variant={
          toggleTarget?.estado === EstadoGeneral.ACTIVO
            ? 'destructive'
            : 'default'
        }
        title={
          toggleTarget?.estado === EstadoGeneral.ACTIVO
            ? '¿Archivar categoría?'
            : '¿Restaurar categoría?'
        }
        description={
          toggleTarget?.estado === EstadoGeneral.ACTIVO
            ? `La categoría "${toggleTarget?.nombre}" pasará a estado INACTIVO sin eliminar los productos asociados.`
            : `La categoría "${toggleTarget?.nombre}" volverá a estar disponible como ACTIVA.`
        }
        confirmLabel={
          toggleTarget?.estado === EstadoGeneral.ACTIVO
            ? 'Archivar'
            : 'Restaurar'
        }
      />
    </>
  );
}
