import { useEffect, useState } from 'react';
import {
  type CategoriaDto,
  CodigoModulo,
  type CreateProductoInput,
  createProductoSchema,
  EstadoProducto,
  PERMISSIONS,
  type ProductoDto,
  UNIDAD_MEDIDA_LABELS,
  UnidadMedida,
  type UploadAssetResponseDto,
  type VarianteAtributoValue,
} from '@saas-erp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ImagePlus,
  Layers,
  Plus,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useToast } from '@/components/ui/toast';
import {
  apiClient,
  getApiErrorMessage,
  resolveAssetUrl,
} from '@/lib/api-client';
import { hasModule, hasPermission, useAuthStore } from '@/stores/auth.store';

interface AtributoDraft {
  key: string;
  value: string;
}

interface VarianteDraft {
  id?: string;
  sku: string;
  codigoBarras: string;
  unidadMedida: UnidadMedida;
  permiteDecimales: boolean;
  precioCompra: string;
  precioVenta: string;
  stockMinimo: string;
  stockInicial: string;
  activo: boolean;
  atributos: AtributoDraft[];
}

interface ProductoFormModalProps {
  open: boolean;
  onClose: () => void;
  producto: ProductoDto | null;
  categorias: CategoriaDto[];
}

const FRACTIONAL_UNITS = new Set<UnidadMedida>([
  UnidadMedida.KGM,
  UnidadMedida.GRM,
  UnidadMedida.LTR,
  UnidadMedida.MTR,
]);

function makeEmptyVariante(index = 1): VarianteDraft {
  return {
    sku: `SKU-${Date.now().toString().slice(-5)}-${index}`,
    codigoBarras: '',
    unidadMedida: UnidadMedida.NIU,
    permiteDecimales: false,
    precioCompra: '0.00',
    precioVenta: '',
    stockMinimo: '0',
    stockInicial: '',
    activo: true,
    atributos: [],
  };
}

function atributosRecordToDraft(
  record: Record<string, VarianteAtributoValue>,
): AtributoDraft[] {
  return Object.entries(record ?? {}).map(([key, value]) => ({
    key,
    value: String(value),
  }));
}

function atributosDraftToRecord(
  items: AtributoDraft[],
): Record<string, VarianteAtributoValue> {
  const result: Record<string, VarianteAtributoValue> = {};
  for (const item of items) {
    const k = item.key.trim();
    const v = item.value.trim();
    if (!k) continue;
    result[k] = v;
  }
  return result;
}

export default function ProductoFormModal({
  open,
  onClose,
  producto,
  categorias,
}: ProductoFormModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const modulosActivos = useAuthStore((s) => s.modulosActivos);
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');

  const canSetInitialStock =
    !producto &&
    Boolean(sucursalActivaId) &&
    hasModule(user, modulosActivos, [CodigoModulo.INVENTARIO_BASE]) &&
    hasPermission(user, [PERMISSIONS.INVENTARIO_AJUSTAR]);

  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatNombre, setNewCatNombre] = useState('');

  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [motivoIconografico, setMotivoIconografico] = useState('');
  const [esPiezaUnica, setEsPiezaUnica] = useState(false);
  const [disponiblePos, setDisponiblePos] = useState(true);
  const [disponibleWeb, setDisponibleWeb] = useState(false);
  const [imagenUrl, setImagenUrl] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoProducto>(EstadoProducto.ACTIVO);
  const [variantes, setVariantes] = useState<VarianteDraft[]>([
    makeEmptyVariante(1),
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setNewCatOpen(false);
    setNewCatNombre('');
    if (producto) {
      setNombre(producto.nombre);
      setDescripcion(producto.descripcion ?? '');
      setCategoriaId(producto.categoriaId ?? '');
      setMotivoIconografico(producto.motivoIconografico ?? '');
      setEsPiezaUnica(producto.esPiezaUnica);
      setDisponiblePos(producto.disponiblePos);
      setDisponibleWeb(producto.disponibleWeb);
      setImagenUrl(producto.imagenUrl);
      setEstado(producto.estado);
      setVariantes(
        producto.variantes.length > 0
          ? producto.variantes.map((v) => ({
              id: v.id,
              sku: v.sku,
              codigoBarras: v.codigoBarras ?? '',
              unidadMedida: v.unidadMedida,
              permiteDecimales: v.permiteDecimales,
              precioCompra: v.precioCompra,
              precioVenta: v.precioVenta,
              stockMinimo: v.stockMinimo,
              stockInicial: '',
              activo: v.activo,
              atributos: atributosRecordToDraft(v.atributos),
            }))
          : [makeEmptyVariante(1)],
      );
    } else {
      setNombre('');
      setDescripcion('');
      setCategoriaId('');
      setMotivoIconografico('');
      setEsPiezaUnica(false);
      setDisponiblePos(true);
      setDisponibleWeb(false);
      setImagenUrl(null);
      setEstado(EstadoProducto.ACTIVO);
      setVariantes([makeEmptyVariante(1)]);
    }
  }, [open, producto]);

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await apiClient.post<UploadAssetResponseDto>(
        '/productos/imagen',
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
        },
      );
      return data;
    },
    onSuccess: (res) => {
      setImagenUrl(res.url);
      toast({
        title: 'Imagen subida',
        description:
          res.provider === 'r2'
            ? 'Almacenada en Cloudflare R2'
            : 'Guardada en almacenamiento local de desarrollo',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error subiendo imagen',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const createCatMutation = useMutation({
    mutationFn: async (catNombre: string) => {
      const { data } = await apiClient.post<CategoriaDto>('/categorias', {
        nombre: catNombre.trim(),
      });
      return data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['categorias'] });
      queryClient.invalidateQueries({ queryKey: ['categorias-select'] });
      setCategoriaId(created.id);
      setNewCatNombre('');
      setNewCatOpen(false);
      toast({
        title: `Categoría "${created.nombre}" creada`,
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'No se pudo crear la categoría',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: CreateProductoInput) => {
      if (producto) {
        const { data } = await apiClient.patch<ProductoDto>(
          `/productos/${producto.id}`,
          payload,
        );
        return { producto: data, stockWarnings: [] as string[] };
      }

      const { data: created } = await apiClient.post<ProductoDto>(
        '/productos',
        payload,
      );

      const stockWarnings: string[] = [];
      if (canSetInitialStock) {
        for (const draft of variantes) {
          const qtyNum = Number(draft.stockInicial);
          if (!draft.stockInicial.trim() || !Number.isFinite(qtyNum) || qtyNum <= 0) {
            continue;
          }
          const createdVar = created.variantes.find(
            (v) => v.sku.toUpperCase() === draft.sku.trim().toUpperCase(),
          );
          if (!createdVar) continue;
          try {
            await apiClient.post('/inventario/saldo-inicial', {
              varianteId: createdVar.id,
              cantidad: draft.stockInicial.trim(),
              costoUnitario: draft.precioCompra.trim() || '0',
              nota: 'Stock inicial al crear producto',
            });
          } catch (err) {
            stockWarnings.push(
              `${createdVar.sku}: ${getApiErrorMessage(err)}`,
            );
          }
        }
      }

      return { producto: created, stockWarnings };
    },
    onSuccess: ({ stockWarnings }) => {
      queryClient.invalidateQueries({ queryKey: ['productos'] });
      queryClient.invalidateQueries({ queryKey: ['inventario'] });
      queryClient.invalidateQueries({ queryKey: ['pos-inventario'] });
      queryClient.invalidateQueries({ queryKey: ['inventario-resumen'] });
      queryClient.invalidateQueries({ queryKey: ['kardex'] });
      if (stockWarnings.length > 0) {
        toast({
          title: 'Producto creado, pero hubo alertas en stock inicial',
          description: stockWarnings.join(' | '),
          variant: 'error',
        });
      } else {
        toast({
          title: producto ? 'Producto actualizado' : 'Producto creado',
          variant: 'success',
        });
      }
      onClose();
    },
    onError: (err) => {
      toast({
        title: 'No se pudo guardar el producto',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const updateVariante = (index: number, patch: Partial<VarianteDraft>) => {
    setVariantes((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  };

  const addVariante = () => {
    setVariantes((prev) => [...prev, makeEmptyVariante(prev.length + 1)]);
  };

  const removeVariante = (index: number) => {
    if (variantes.length <= 1) return;
    setVariantes((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addAtributo = (varIdx: number) => {
    setVariantes((prev) =>
      prev.map((item, idx) =>
        idx === varIdx
          ? { ...item, atributos: [...item.atributos, { key: '', value: '' }] }
          : item,
      ),
    );
  };

  const updateAtributo = (
    varIdx: number,
    attrIdx: number,
    patch: Partial<AtributoDraft>,
  ) => {
    setVariantes((prev) =>
      prev.map((item, idx) =>
        idx === varIdx
          ? {
              ...item,
              atributos: item.atributos.map((attr, aIdx) =>
                aIdx === attrIdx ? { ...attr, ...patch } : attr,
              ),
            }
          : item,
      ),
    );
  };

  const removeAtributo = (varIdx: number, attrIdx: number) => {
    setVariantes((prev) =>
      prev.map((item, idx) =>
        idx === varIdx
          ? {
              ...item,
              atributos: item.atributos.filter((_, aIdx) => aIdx !== attrIdx),
            }
          : item,
      ),
    );
  };

  const handleSubmit = () => {
    setFormError(null);

    const rawPayload = {
      nombre,
      descripcion: descripcion.trim() || null,
      categoriaId: categoriaId || null,
      motivoIconografico: motivoIconografico.trim() || null,
      esPiezaUnica,
      disponiblePos,
      disponibleWeb,
      imagenUrl: imagenUrl || null,
      estado,
      variantes: variantes.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        sku: v.sku,
        codigoBarras: v.codigoBarras.trim() || null,
        unidadMedida: v.unidadMedida,
        permiteDecimales: v.permiteDecimales,
        precioCompra: v.precioCompra.trim() || '0',
        precioVenta: v.precioVenta.trim(),
        stockMinimo: v.stockMinimo.trim() || '0',
        atributos: atributosDraftToRecord(v.atributos),
        activo: v.activo,
      })),
    };

    const parsed = createProductoSchema.safeParse(rawPayload);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const pathLabel = firstIssue?.path.join('.') || 'formulario';
      setFormError(`${pathLabel}: ${firstIssue?.message}`);
      return;
    }

    saveMutation.mutate(parsed.data);
  };

  const previewUrl = resolveAssetUrl(imagenUrl);

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      title={producto ? `Editar: ${producto.nombre}` : 'Nuevo Producto'}
      description="Configura los datos omnicanal, imagen y variantes (SKU, unidad de medida y atributos JSONB)."
      footer={
        <>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={saveMutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={saveMutation.isPending || uploadMutation.isPending}
          >
            {saveMutation.isPending
              ? 'Guardando...'
              : producto
                ? 'Actualizar Producto'
                : 'Crear Producto'}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {formError && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {formError}
          </div>
        )}

        {/* Bloque 1: Datos base + Imagen */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Nombre del Producto *
                </label>
                <Input
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej. Arroz Extra Costeño / Poncho Alpaca"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Categoría
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewCatOpen((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Nueva
                  </button>
                </div>
                {newCatOpen ? (
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={newCatNombre}
                      onChange={(e) => setNewCatNombre(e.target.value)}
                      placeholder="Nombre categoría..."
                      className="h-10 text-xs"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newCatNombre.trim().length >= 2) {
                          e.preventDefault();
                          createCatMutation.mutate(newCatNombre);
                        }
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        createCatMutation.isPending ||
                        newCatNombre.trim().length < 2
                      }
                      onClick={() => createCatMutation.mutate(newCatNombre)}
                    >
                      <Check className="w-4 h-4" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setNewCatOpen(false);
                        setNewCatNombre('');
                      }}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ) : (
                  <select
                    value={categoriaId}
                    onChange={(e) => setCategoriaId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                  >
                    <option value="">Sin categoría</option>
                    {categorias.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Estado
                </label>
                <select
                  value={estado}
                  onChange={(e) => setEstado(e.target.value as EstadoProducto)}
                  className="h-10 w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                >
                  <option value={EstadoProducto.ACTIVO}>ACTIVO</option>
                  <option value={EstadoProducto.BORRADOR}>BORRADOR</option>
                  <option value={EstadoProducto.INACTIVO}>INACTIVO</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Descripción
                </label>
                <textarea
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  rows={2}
                  placeholder="Descripción breve para catálogo y tienda web"
                  className="w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Motivo / Línea (opcional)
                </label>
                <Input
                  value={motivoIconografico}
                  onChange={(e) => setMotivoIconografico(e.target.value)}
                  placeholder="Ej. Colección Andina"
                />
              </div>

              <div className="flex flex-col justify-end gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={disponiblePos}
                    onChange={(e) => setDisponiblePos(e.target.checked)}
                    className="rounded border-input"
                  />
                  <span>Visible en POS</span>
                </label>
                <div className="flex items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={disponibleWeb}
                      onChange={(e) => setDisponibleWeb(e.target.checked)}
                      className="rounded border-input"
                    />
                    <span>Catálogo Web</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={esPiezaUnica}
                      onChange={(e) => setEsPiezaUnica(e.target.checked)}
                      className="rounded border-input"
                    />
                    <span>Pieza única</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Imagen R2 / Dev Fallback */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Imagen del Producto
            </label>
            <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-3 flex flex-col items-center justify-center gap-3 bg-slate-50/70 dark:bg-slate-900/40 min-h-[190px]">
              {previewUrl ? (
                <div className="relative w-full h-36 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                  <img
                    src={previewUrl}
                    alt={nombre || 'Producto'}
                    className="w-full h-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setImagenUrl(null)}
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
                    title="Quitar imagen"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center text-center text-muted-foreground gap-1.5 py-4">
                  <ImagePlus className="w-8 h-8 opacity-45" />
                  <span className="text-xs">
                    JPEG, PNG o WEBP (máx. 5 MB)
                  </span>
                </div>
              )}

              <label className="w-full">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      uploadMutation.mutate(file);
                      e.target.value = '';
                    }
                  }}
                />
                <span className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-input bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadMutation.isPending ? 'Subiendo...' : 'Subir imagen'}
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Bloque 2: Variantes y JSONB */}
        <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-bold">
                Variantes y Presentaciones ({variantes.length})
              </h3>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={addVariante}>
              <Plus className="w-3.5 h-3.5" />
              Agregar Variante
            </Button>
          </div>

          <div className="space-y-4">
            {variantes.map((variant, idx) => (
              <div
                key={variant.id ?? `draft-${idx}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/30 p-4 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">Variante #{idx + 1}</Badge>
                    {variant.permiteDecimales && (
                      <Badge variant="outline">Granel / Decimal</Badge>
                    )}
                    {!variant.activo && (
                      <Badge variant="destructive">Inactiva</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={variant.activo}
                        onChange={(e) =>
                          updateVariante(idx, { activo: e.target.checked })
                        }
                      />
                      Activa
                    </label>
                    {variantes.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => removeVariante(idx)}
                        title="Quitar variante"
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                      SKU *
                    </label>
                    <Input
                      value={variant.sku}
                      onChange={(e) =>
                        updateVariante(idx, { sku: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                      placeholder="Ej. ARR-001"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Código de Barras
                    </label>
                    <Input
                      value={variant.codigoBarras}
                      onChange={(e) =>
                        updateVariante(idx, { codigoBarras: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                      placeholder="EAN-13 / interno"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Unidad de Medida
                    </label>
                    <select
                      value={variant.unidadMedida}
                      onChange={(e) => {
                        const unit = e.target.value as UnidadMedida;
                        updateVariante(idx, {
                          unidadMedida: unit,
                          permiteDecimales: FRACTIONAL_UNITS.has(unit),
                        });
                      }}
                      className="h-10 w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                    >
                      {Object.values(UnidadMedida).map((u) => (
                        <option key={u} value={u}>
                          {u} — {UNIDAD_MEDIDA_LABELS[u]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={variant.permiteDecimales}
                        onChange={(e) =>
                          updateVariante(idx, {
                            permiteDecimales: e.target.checked,
                          })
                        }
                      />
                      Permite cantidades decimales
                    </label>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Precio Compra ({moneda})
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={variant.precioCompra}
                      onChange={(e) =>
                        updateVariante(idx, { precioCompra: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Precio Venta ({moneda}) *
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={variant.precioVenta}
                      onChange={(e) =>
                        updateVariante(idx, { precioVenta: e.target.value })
                      }
                      placeholder="0.00"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Stock Mínimo ({variant.unidadMedida})
                    </label>
                    <Input
                      type="number"
                      step={variant.permiteDecimales ? '0.001' : '1'}
                      min="0"
                      value={variant.stockMinimo}
                      onChange={(e) =>
                        updateVariante(idx, { stockMinimo: e.target.value })
                      }
                    />
                  </div>

                  {canSetInitialStock && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                        Stock Inicial Sucursal (opcional)
                      </label>
                      <Input
                        type="number"
                        step={variant.permiteDecimales ? '0.001' : '1'}
                        min="0"
                        value={variant.stockInicial}
                        onChange={(e) =>
                          updateVariante(idx, { stockInicial: e.target.value })
                        }
                        placeholder="0"
                      />
                    </div>
                  )}
                </div>

                {/* Atributos JSONB */}
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <Tag className="w-3.5 h-3.5" />
                      Atributos JSONB (talla, color, presentación, etc.)
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => addAtributo(idx)}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Atributo
                    </Button>
                  </div>

                  {variant.atributos.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {variant.atributos.map((attr, aIdx) => (
                        <div key={aIdx} className="flex items-center gap-1.5">
                          <Input
                            value={attr.key}
                            onChange={(e) =>
                              updateAtributo(idx, aIdx, { key: e.target.value })
                            }
                            placeholder="Clave (ej. talla)"
                            className="h-9 text-xs"
                          />
                          <Input
                            value={attr.value}
                            onChange={(e) =>
                              updateAtributo(idx, aIdx, {
                                value: e.target.value,
                              })
                            }
                            placeholder="Valor (ej. M)"
                            className="h-9 text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => removeAtributo(idx, aIdx)}
                            className="px-2"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
