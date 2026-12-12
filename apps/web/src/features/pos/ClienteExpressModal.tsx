import { useState } from 'react';
import {
  type ClienteDto,
  createClienteSchema,
  type PaginatedResponse,
  PERMISSIONS,
  TipoDocumentoIdentidad,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Search, UserPlus, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { hasPermission, useAuthStore } from '@/stores/auth.store';

interface ClienteExpressModalProps {
  open: boolean;
  onClose: () => void;
  selectedCliente: ClienteDto | null;
  onSelect: (cliente: ClienteDto | null) => void;
}

export default function ClienteExpressModal({
  open,
  onClose,
  selectedCliente,
  onSelect,
}: ClienteExpressModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canCreate = hasPermission(user, [PERMISSIONS.CLIENTES_GESTIONAR]);

  const [mode, setMode] = useState<'search' | 'create'>('search');
  const [search, setSearch] = useState('');

  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumentoIdentidad>(
    TipoDocumentoIdentidad.DNI,
  );
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [telefono, setTelefono] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['clientes-pos', search],
    enabled: open && mode === 'search',
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<ClienteDto>>(
        '/clientes',
        {
          params: {
            page: 1,
            limit: 10,
            ...(search.trim() ? { search: search.trim() } : {}),
          },
        },
      );
      return data.items;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const parsed = createClienteSchema.safeParse({
        tipoDocumento,
        numeroDocumento,
        nombres,
        apellidos: apellidos.trim() || null,
        telefono: telefono.trim() || null,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Datos inválidos');
      }
      const { data } = await apiClient.post<ClienteDto>(
        '/clientes',
        parsed.data,
      );
      return data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['clientes-pos'] });
      queryClient.invalidateQueries({ queryKey: ['clientes'] });
      toast({ title: 'Cliente registrado y asignado', variant: 'success' });
      onSelect(created);
      setMode('search');
      setNumeroDocumento('');
      setNombres('');
      setApellidos('');
      setTelefono('');
      onClose();
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err);
      setFormError(msg);
      toast({
        title: 'No se pudo registrar cliente',
        description: msg,
        variant: 'error',
      });
    },
  });

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      title={
        <span className="inline-flex items-center gap-2">
          <Users className="w-5 h-5 text-primary" />
          CRM Express — Cliente
        </span>
      }
      description="Asigna un cliente existente o regístralo en segundos sin perder tu carrito."
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/80 p-1">
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                mode === 'search'
                  ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Buscar Cliente
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setMode('create');
                }}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  mode === 'create'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                Registro Rápido
              </button>
            )}
          </div>

          {selectedCliente && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onSelect(null);
                onClose();
              }}
            >
              Quitar (Público General)
            </Button>
          )}
        </div>

        {mode === 'search' ? (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por DNI, RUC, nombre o teléfono..."
                className="pl-9"
              />
            </div>

            <div className="max-h-72 overflow-y-auto custom-scrollbar space-y-2">
              {query.isLoading && (
                <p className="text-xs text-muted-foreground text-center py-6">
                  Buscando clientes...
                </p>
              )}

              {!query.isLoading && query.data?.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-6">
                  Sin coincidencias. Usa Registro Rápido para crearlo.
                </p>
              )}

              {query.data?.map((c) => {
                const isSelected = selectedCliente?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelect(c);
                      onClose();
                    }}
                    className={`w-full text-left rounded-xl border p-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-primary bg-primary/5'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">
                        {c.nombres} {c.apellidos ?? ''}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline" className="text-[10px]">
                          {c.tipoDocumento} {c.numeroDocumento}
                        </Badge>
                        {c.telefono && <span>{c.telefono}</span>}
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-primary" />}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {formError && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2 text-xs text-red-700 dark:text-red-300">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                  Tipo Doc.
                </label>
                <select
                  value={tipoDocumento}
                  onChange={(e) =>
                    setTipoDocumento(e.target.value as TipoDocumentoIdentidad)
                  }
                  className="h-10 w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                >
                  {Object.values(TipoDocumentoIdentidad).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                  Número de Documento *
                </label>
                <Input
                  value={numeroDocumento}
                  onChange={(e) => setNumeroDocumento(e.target.value)}
                  placeholder="DNI / RUC"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                  Nombres / Razón Social *
                </label>
                <Input
                  value={nombres}
                  onChange={(e) => setNombres(e.target.value)}
                  placeholder="Nombre completo o empresa"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                  Apellidos (opcional)
                </label>
                <Input
                  value={apellidos}
                  onChange={(e) => setApellidos(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                Teléfono (opcional)
              </label>
              <Input
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="999888777"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setMode('search')}>
                Volver
              </Button>
              <Button
                onClick={() => {
                  setFormError(null);
                  createMutation.mutate();
                }}
                disabled={createMutation.isPending}
              >
                {createMutation.isPending ? 'Guardando...' : 'Guardar y Asignar'}
              </Button>
            </div>
          </div>
        )}
      </div>
    </ModalPortal>
  );
}
