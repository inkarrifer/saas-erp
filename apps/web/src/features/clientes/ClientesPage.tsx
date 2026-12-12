import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ClienteDto,
  type CreateClienteInput,
  createClienteSchema,
  type PaginatedResponse,
  PERMISSIONS,
  TipoDocumentoIdentidad,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Plus, Search, Users } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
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
import { hasPermission, useAuthStore } from '@/stores/auth.store';

export default function ClientesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, [PERMISSIONS.CLIENTES_GESTIONAR]);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [tipoFilter, setTipoFilter] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClienteDto | null>(null);

  const query = useQuery({
    queryKey: ['clientes', page, search, tipoFilter],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<ClienteDto>>(
        '/clientes',
        {
          params: {
            page,
            limit: 12,
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(tipoFilter ? { tipoDocumento: tipoFilter } : {}),
          },
        },
      );
      return data;
    },
  });

  const form = useForm<CreateClienteInput>({
    resolver: zodResolver(createClienteSchema),
    defaultValues: {
      tipoDocumento: TipoDocumentoIdentidad.DNI,
      numeroDocumento: '',
      nombres: '',
      apellidos: '',
      email: '',
      telefono: '',
      direccion: '',
    },
  });

  const saveMutation = useMutation({
    mutationFn: (values: CreateClienteInput) =>
      editing
        ? apiClient.patch(`/clientes/${editing.id}`, values)
        : apiClient.post('/clientes', values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clientes'] });
      setModalOpen(false);
      setEditing(null);
      form.reset();
      toast({
        title: editing ? 'Cliente actualizado' : 'Cliente registrado',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error guardando cliente',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const openCreate = () => {
    setEditing(null);
    form.reset({
      tipoDocumento: TipoDocumentoIdentidad.DNI,
      numeroDocumento: '',
      nombres: '',
      apellidos: '',
      email: '',
      telefono: '',
      direccion: '',
    });
    setModalOpen(true);
  };

  const openEdit = (c: ClienteDto) => {
    setEditing(c);
    form.reset({
      tipoDocumento: c.tipoDocumento,
      numeroDocumento: c.numeroDocumento,
      nombres: c.nombres,
      apellidos: c.apellidos ?? '',
      email: c.email ?? '',
      telefono: c.telefono ?? '',
      direccion: c.direccion ?? '',
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Directorio de Clientes"
        subtitle="CRM para facturación rápida en punto de venta (DNI, RUC, CE y Pasaporte)"
        icon={Users}
        badge={`${query.data?.meta.total ?? 0} registros`}
        variant="teal"
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="w-4 h-4" />
              Nuevo Cliente
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Buscar por documento, nombre o teléfono..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>

            <select
              value={tipoFilter}
              onChange={(e) => {
                setTipoFilter(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Todos los documentos</option>
              {Object.values(TipoDocumentoIdentidad).map((doc) => (
                <option key={doc} value={doc}>
                  {doc}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Documento</TableHead>
                <TableHead>Cliente / Razón Social</TableHead>
                <TableHead>Contacto</TableHead>
                <TableHead>Dirección</TableHead>
                {canManage && <TableHead className="text-right">Acciones</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.isLoading ? (
                <TableRow>
                  <TableCell
                    colSpan={canManage ? 5 : 4}
                    className="text-center py-8 text-muted-foreground"
                  >
                    Cargando clientes...
                  </TableCell>
                </TableRow>
              ) : query.data?.items.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={canManage ? 5 : 4}
                    className="text-center py-8 text-muted-foreground"
                  >
                    No hay clientes registrados aún.
                  </TableCell>
                </TableRow>
              ) : (
                query.data?.items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {c.tipoDocumento}
                        </Badge>
                        <span className="font-mono text-xs font-semibold">
                          {c.numeroDocumento}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="font-medium">
                      {c.nombres} {c.apellidos ?? ''}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <div>{c.telefono || '-'}</div>
                      <div>{c.email || ''}</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {c.direccion || '-'}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEdit(c)}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {query.data && query.data.meta.totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-muted-foreground">
              <span>
                Página {query.data.meta.page} de {query.data.meta.totalPages}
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
                  disabled={page >= query.data.meta.totalPages}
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
        title={editing ? 'Editar Cliente' : 'Registrar Cliente'}
      >
        <form
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Tipo Documento</label>
              <select
                {...form.register('tipoDocumento')}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {Object.values(TipoDocumentoIdentidad).map((doc) => (
                  <option key={doc} value={doc}>
                    {doc}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Número Documento</label>
              <Input
                {...form.register('numeroDocumento')}
                placeholder="12345678"
              />
              {form.formState.errors.numeroDocumento && (
                <p className="text-xs text-red-600">
                  {form.formState.errors.numeroDocumento.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">
                Nombres / Razón Social
              </label>
              <Input {...form.register('nombres')} />
              {form.formState.errors.nombres && (
                <p className="text-xs text-red-600">
                  {form.formState.errors.nombres.message}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">
                Apellidos (opcional)
              </label>
              <Input {...form.register('apellidos')} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Teléfono</label>
              <Input {...form.register('telefono')} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Correo</label>
              <Input type="email" {...form.register('email')} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold">Dirección</label>
            <Input {...form.register('direccion')} />
          </div>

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
    </div>
  );
}
