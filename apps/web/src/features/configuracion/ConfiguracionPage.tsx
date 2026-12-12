import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type AuthMeResponse,
  type ConfiguracionEmpresaDto,
  MetodoPago,
  type UpdateConfiguracionEmpresaInput,
  updateConfiguracionEmpresaSchema,
} from '@saas-erp/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Palette, Save, Settings, ShieldCheck, Store } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { applyBrandColor } from '@/lib/theme';
import { useAuthStore } from '@/stores/auth.store';

const BRAND_PRESETS = [
  '#4f46e5',
  '#2563eb',
  '#0f766e',
  '#059669',
  '#7c3aed',
  '#be123c',
];

const ALL_PAYMENT_METHODS = Object.values(MetodoPago);

export default function ConfiguracionPage() {
  const { toast } = useToast();
  const setSessionProfile = useAuthStore((s) => s.setSessionProfile);

  const cfgQuery = useQuery({
    queryKey: ['configuracion'],
    queryFn: async () => {
      const { data } =
        await apiClient.get<ConfiguracionEmpresaDto>('/configuracion');
      return data;
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<UpdateConfiguracionEmpresaInput>({
    resolver: zodResolver(updateConfiguracionEmpresaSchema),
    defaultValues: {
      razonSocial: '',
      nombreComercial: '',
      ruc: '',
      direccionFiscal: '',
      telefono: '',
      mensajePieTicket: '¡Gracias por su compra!',
      colorPrimario: '#4f46e5',
      monedaSimbolo: 'S/',
      igvPorcentaje: 18,
      limiteDescuentoCajero: 60,
      requiereAutorizacionDescuento: false,
      permitirStockNegativo: false,
      permitirVentaRapidaComodin: true,
      metodosPagoActivos: [
        MetodoPago.EFECTIVO,
        MetodoPago.TARJETA,
        MetodoPago.YAPE,
        MetodoPago.PLIN,
      ],
    },
  });

  useEffect(() => {
    if (!cfgQuery.data) return;
    const d = cfgQuery.data;
    reset({
      razonSocial: d.razonSocial ?? '',
      nombreComercial: d.nombreComercial,
      ruc: d.ruc ?? '',
      direccionFiscal: d.direccionFiscal ?? '',
      telefono: d.telefono ?? '',
      mensajePieTicket: d.mensajePieTicket,
      colorPrimario: d.colorPrimario,
      monedaSimbolo: d.monedaSimbolo,
      igvPorcentaje: Number(d.igvPorcentaje),
      limiteDescuentoCajero: Number(d.limiteDescuentoCajero),
      requiereAutorizacionDescuento: d.requiereAutorizacionDescuento,
      permitirStockNegativo: d.permitirStockNegativo,
      permitirVentaRapidaComodin: d.permitirVentaRapidaComodin,
      metodosPagoActivos: d.metodosPagoActivos,
    });
  }, [cfgQuery.data, reset]);

  const colorPrimario = watch('colorPrimario');
  const metodosPagoActivos = watch('metodosPagoActivos') ?? [];

  const saveMutation = useMutation({
    mutationFn: async (values: UpdateConfiguracionEmpresaInput) => {
      const { data } = await apiClient.patch<ConfiguracionEmpresaDto>(
        '/configuracion',
        values,
      );
      return data;
    },
    onSuccess: async (updated) => {
      applyBrandColor(updated.colorPrimario);
      try {
        const me = await apiClient.get<AuthMeResponse>('/auth/me');
        setSessionProfile(me.data);
      } catch {
        // Ya se actualizó en servidor
      }
      toast({
        title: 'Configuración guardada',
        description: 'Los cambios ya aplican en POS, tickets y tema.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error guardando configuración',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  if (cfgQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Configuración de Empresa"
          subtitle="Cargando parámetros..."
          icon={Settings}
          variant="indigo"
        />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Cargando configuración del tenant...
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit((values) => saveMutation.mutate(values))}
      className="space-y-6"
    >
      <PageHeader
        title="Configuración de Empresa"
        subtitle="Parámetros fiscales, reglas operativas de POS y personalización White-Label"
        icon={Settings}
        badge={isDirty ? 'Cambios sin guardar' : 'Sincronizado'}
        variant="indigo"
        actions={
          <Button type="submit" size="sm" disabled={saveMutation.isPending}>
            <Save className="w-4 h-4" />
            {saveMutation.isPending ? 'Guardando...' : 'Guardar Cambios'}
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Datos Fiscales y Ticket */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Store className="w-4 h-4 text-primary" />
              Datos Comerciales y Ticket 80mm
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Nombre Comercial</label>
                <Input {...register('nombreComercial')} />
                {errors.nombreComercial && (
                  <p className="text-xs text-red-600">
                    {errors.nombreComercial.message}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">RUC</label>
                <Input {...register('ruc')} placeholder="2060..." />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Razón Social</label>
              <Input {...register('razonSocial')} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Teléfono</label>
                <Input {...register('telefono')} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Dirección Fiscal</label>
                <Input {...register('direccionFiscal')} />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">
                Mensaje de Pie en Ticket
              </label>
              <Input {...register('mensajePieTicket')} />
            </div>
          </CardContent>
        </Card>

        {/* Reglas POS y Seguridad */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-primary" />
              Reglas de Ventas y Caja
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Moneda</label>
                <Input {...register('monedaSimbolo')} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">IGV (%)</label>
                <Input
                  type="number"
                  step="0.01"
                  {...register('igvPorcentaje')}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">
                  Tope Desc. Cajero (%)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  {...register('limiteDescuentoCajero')}
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <div>
                  <p className="text-sm font-medium">
                    Permitir venta rápida (Comodín)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Facturar ítems eventuales sin inventario físico
                  </p>
                </div>
                <input
                  type="checkbox"
                  {...register('permitirVentaRapidaComodin')}
                  className="w-4 h-4 accent-primary cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <div>
                  <p className="text-sm font-medium">Permitir stock negativo</p>
                  <p className="text-xs text-muted-foreground">
                    No bloquear ventas online cuando el inventario sea 0
                  </p>
                </div>
                <input
                  type="checkbox"
                  {...register('permitirStockNegativo')}
                  className="w-4 h-4 accent-primary cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <div>
                  <p className="text-sm font-medium">
                    Requerir autorización por descuento
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Exigir permiso de supervisor sobre el tope de cajero
                  </p>
                </div>
                <input
                  type="checkbox"
                  {...register('requiereAutorizacionDescuento')}
                  className="w-4 h-4 accent-primary cursor-pointer"
                />
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Métodos de Pago */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold">
              Métodos de Pago Activos en POS
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_PAYMENT_METHODS.map((method) => {
              const checked = metodosPagoActivos.includes(method);
              return (
                <label
                  key={method}
                  className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...metodosPagoActivos, method]
                        : metodosPagoActivos.filter((m) => m !== method);
                      setValue('metodosPagoActivos', next, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    className="w-4 h-4 accent-primary cursor-pointer"
                  />
                  <span>{method}</span>
                </label>
              );
            })}
            {errors.metodosPagoActivos && (
              <p className="col-span-full text-xs text-red-600">
                {errors.metodosPagoActivos.message}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Identidad White-Label Familia C */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Palette className="w-4 h-4 text-primary" />
              Identidad Visual (White-Label Familia C)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {BRAND_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => {
                    setValue('colorPrimario', hex, {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                    applyBrandColor(hex);
                  }}
                  className={`w-9 h-9 rounded-xl border-2 cursor-pointer transition-transform hover:scale-105 ${
                    colorPrimario?.toLowerCase() === hex
                      ? 'border-foreground scale-105'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Elegir color ${hex}`}
                />
              ))}
            </div>

            <div className="flex items-center gap-3">
              <input
                type="color"
                value={
                  /^#[0-9a-fA-F]{6}$/.test(colorPrimario || '')
                    ? colorPrimario
                    : '#4f46e5'
                }
                onChange={(e) => {
                  setValue('colorPrimario', e.target.value, {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                  applyBrandColor(e.target.value);
                }}
                className="w-11 h-10 rounded-md border border-input bg-transparent cursor-pointer"
              />
              <Input
                {...register('colorPrimario')}
                placeholder="#4f46e5"
                className="max-w-[140px] font-mono"
              />
            </div>
            {errors.colorPrimario && (
              <p className="text-xs text-red-600">
                {errors.colorPrimario.message}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
