import { useState } from 'react';
import {
  abrirCajaSchema,
  type CajaTurnoDto,
  EstadoCaja,
  type PaginatedResponse,
  PERMISSIONS,
  TipoMovimientoCaja,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  Calculator,
  Clock,
  FileText,
  History,
  Lock,
  Plus,
  RefreshCw,
  Unlock,
  Wallet,
} from 'lucide-react';
import KpiCard from '@/components/KpiCard';
import PageHeader from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { useOfflinePosStatus } from '@/hooks/useOfflinePosStatus';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { hasPermission, useAuthStore } from '@/stores/auth.store';
import CerrarCajaBilleteoModal from './CerrarCajaBilleteoModal';
import MovimientoCajaModal from './MovimientoCajaModal';
import ReporteZModal from './ReporteZModal';

type CajaTab = 'turno' | 'historial';

export default function CajaPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);
  const sucursalesPermitidas = useAuthStore((s) => s.sucursalesPermitidas);
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');

  const canMove = hasPermission(user, [PERMISSIONS.CAJA_MOVIMIENTO]);
  const canClose = hasPermission(user, [PERMISSIONS.CAJA_CERRAR]);
  const canViewHistory = hasPermission(user, [PERMISSIONS.CAJA_VER_HISTORIAL]);

  const { isOnline, offlineSalesCount, isSyncing, syncNow } =
    useOfflinePosStatus();

  const sucursalActual = sucursalesPermitidas.find(
    (s) => s.id === sucursalActivaId,
  );

  const [tab, setTab] = useState<CajaTab>('turno');
  const [montoInicial, setMontoInicial] = useState('100.00');
  const [observacionesApertura, setObservacionesApertura] = useState('');

  const [movModalOpen, setMovModalOpen] = useState(false);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [reporteTurno, setReporteTurno] = useState<CajaTurnoDto | null>(null);

  const [histPage, setHistPage] = useState(1);
  const [histEstado, setHistEstado] = useState('');

  const activeQuery = useQuery({
    queryKey: ['caja-activa', sucursalActivaId],
    enabled: Boolean(sucursalActivaId),
    queryFn: async () => {
      const { data } = await apiClient.get<{ caja: CajaTurnoDto | null }>(
        '/caja/activa',
      );
      return data.caja;
    },
  });

  const historialQuery = useQuery({
    queryKey: ['caja-historial', sucursalActivaId, histPage, histEstado],
    enabled: Boolean(sucursalActivaId) && canViewHistory && tab === 'historial',
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<CajaTurnoDto>>(
        '/caja/historial',
        {
          params: {
            page: histPage,
            limit: 12,
            ...(histEstado ? { estado: histEstado } : {}),
          },
        },
      );
      return data;
    },
  });

  const abrirMutation = useMutation({
    mutationFn: async () => {
      const parsed = abrirCajaSchema.safeParse({
        montoInicial: montoInicial.trim() || '0',
        observaciones: observacionesApertura.trim() || null,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Monto inválido');
      }
      const { data } = await apiClient.post<CajaTurnoDto>(
        '/caja/abrir',
        parsed.data,
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['caja-activa'] });
      queryClient.invalidateQueries({ queryKey: ['caja-historial'] });
      setObservacionesApertura('');
      toast({
        title: 'Turno de caja abierto',
        description: 'Ya puedes registrar movimientos y cobrar ventas en POS.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'No se pudo abrir la caja',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const cajaActiva = activeQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caja y Turnos"
        subtitle={`Apertura de caja, ingresos/retiros, arqueo táctil por billeteo y Reporte Z — ${sucursalActual?.nombre ?? 'Sucursal activa'}`}
        icon={Calculator}
        badge={
          cajaActiva ? (
            <span className="inline-flex items-center gap-1">
              <Unlock className="w-3 h-3" /> Turno Abierto
            </span>
          ) : (
            'Sin turno abierto'
          )
        }
        variant="teal"
        actions={
          canViewHistory ? (
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/80 p-1">
              <button
                type="button"
                onClick={() => setTab('turno')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'turno'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                Turno Actual
              </button>
              <button
                type="button"
                onClick={() => setTab('historial')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'historial'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Historial de Turnos
              </button>
            </div>
          ) : undefined
        }
      />

      {!sucursalActivaId ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Selecciona una sucursal activa en la barra superior para operar la caja.
          </CardContent>
        </Card>
      ) : tab === 'historial' && canViewHistory ? (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="text-base">
                Historial de Turnos en {sucursalActual?.nombre}
              </CardTitle>
              <select
                value={histEstado}
                onChange={(e) => {
                  setHistEstado(e.target.value);
                  setHistPage(1);
                }}
                className="h-9 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-xs"
              >
                <option value="">Todos los estados</option>
                <option value={EstadoCaja.ABIERTA}>Abiertos</option>
                <option value={EstadoCaja.CERRADA}>Cerrados</option>
              </select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Apertura</TableHead>
                  <TableHead>Cajero</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Esperado</TableHead>
                  <TableHead className="text-right">Contado</TableHead>
                  <TableHead className="text-right">Diferencia</TableHead>
                  <TableHead className="text-right">Reporte Z</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {historialQuery.isLoading && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      Cargando historial de turnos...
                    </TableCell>
                  </TableRow>
                )}

                {!historialQuery.isLoading &&
                  historialQuery.data?.items.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                        No hay turnos registrados aún en esta sucursal.
                      </TableCell>
                    </TableRow>
                  )}

                {historialQuery.data?.items.map((t) => {
                  const diff = Number(t.diferencia);
                  return (
                    <TableRow key={t.id}>
                      <TableCell className="text-xs">
                        <div className="font-medium">
                          {new Date(t.fechaApertura).toLocaleString('es-PE', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </div>
                        {t.fechaCierre && (
                          <div className="text-muted-foreground">
                            Cierre:{' '}
                            {new Date(t.fechaCierre).toLocaleTimeString(
                              'es-PE',
                              { timeStyle: 'short' },
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-medium text-sm">
                        {t.usuarioAperturaNombre}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            t.estado === EstadoCaja.ABIERTA
                              ? 'secondary'
                              : 'default'
                          }
                        >
                          {t.estado}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {moneda} {t.montoCalculadoSistema}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {t.estado === EstadoCaja.CERRADA
                          ? `${moneda} ${t.efectivoRealCaja}`
                          : '—'}
                      </TableCell>
                      <TableCell
                        className={`text-right font-bold tabular-nums ${
                          t.estado === EstadoCaja.ABIERTA
                            ? 'text-muted-foreground'
                            : diff === 0
                              ? 'text-emerald-600'
                              : diff > 0
                                ? 'text-amber-600'
                                : 'text-red-600'
                        }`}
                      >
                        {t.estado === EstadoCaja.CERRADA
                          ? `${diff > 0 ? '+' : ''}${moneda} ${t.diferencia}`
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReporteTurno(t)}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Reporte Z
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {historialQuery.data && historialQuery.data.meta.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                <span>
                  Página {historialQuery.data.meta.page} de{' '}
                  {historialQuery.data.meta.totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={histPage <= 1}
                    onClick={() => setHistPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={histPage >= historialQuery.data.meta.totalPages}
                    onClick={() => setHistPage((p) => p + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : activeQuery.isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Consultando estado de caja...
          </CardContent>
        </Card>
      ) : !cajaActiva ? (
        /* Pantalla de Apertura de Caja */
        <Card className="max-w-xl mx-auto">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <CardTitle>Apertura de Turno de Caja</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Registra el efectivo inicial (sencillo) en gaveta para empezar a operar en{' '}
                  <strong>{sucursalActual?.nombre}</strong>.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Monto Inicial en Gaveta ({moneda}) *
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={montoInicial}
                onChange={(e) => setMontoInicial(e.target.value)}
                className="text-lg font-bold h-12"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                {['0.00', '50.00', '100.00', '200.00'].map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setMontoInicial(preset)}
                  >
                    {moneda} {preset}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Observaciones de apertura (opcional)
              </label>
              <Input
                value={observacionesApertura}
                onChange={(e) => setObservacionesApertura(e.target.value)}
                placeholder="Ej. Turno mañana — sencillo verificado"
              />
            </div>

            <Button
              className="w-full h-11"
              onClick={() => abrirMutation.mutate()}
              disabled={abrirMutation.isPending}
            >
              <Unlock className="w-4 h-4" />
              {abrirMutation.isPending ? 'Abriendo caja...' : 'Abrir Turno de Caja'}
            </Button>
          </CardContent>
        </Card>
      ) : (
        /* Turno Activo */
        <div className="space-y-6">
          {offlineSalesCount > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>
                  <strong>Cierre de caja bloqueado:</strong> Tienes{' '}
                  <strong>{offlineSalesCount}</strong> venta(s) offline pendientes de sincronizar en esta sucursal. Sincronízalas antes de cerrar el turno para cuadrar tu arqueo.
                </span>
              </div>
              <Button
                size="sm"
                onClick={syncNow}
                disabled={isSyncing || !isOnline}
              >
                <RefreshCw
                  className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                />
                {isSyncing
                  ? 'Sincronizando...'
                  : `Sincronizar (${offlineSalesCount})`}
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Fondo Inicial"
              value={`${moneda} ${cajaActiva.montoInicial}`}
              hint={`Apertura: ${new Date(cajaActiva.fechaApertura).toLocaleTimeString('es-PE', { timeStyle: 'short' })}`}
              icon={Wallet}
              accent="teal"
            />
            <KpiCard
              label="Ventas Efectivo"
              value={`${moneda} ${cajaActiva.totalEfectivoSistema}`}
              hint={`${cajaActiva.cantidadVentas} ventas • Digital: ${moneda} ${cajaActiva.totalDigitalSistema}`}
              icon={Banknote}
              accent="indigo"
            />
            <KpiCard
              label="Ingresos / Salidas"
              value={`+${moneda} ${cajaActiva.totalIngresos}`}
              hint={`Egresos: ${moneda} ${cajaActiva.totalEgresos} • Retiros: ${moneda} ${cajaActiva.totalRetiros}`}
              icon={ArrowUpCircle}
              accent="amber"
            />
            <KpiCard
              label="Esperado en Gaveta"
              value={`${moneda} ${cajaActiva.montoCalculadoSistema}`}
              hint="Efectivo calculado para arqueo"
              icon={Calculator}
              accent="emerald"
            />
          </div>

          <Card>
            <CardHeader className="pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="w-4 h-4 text-teal-600" />
                  <span>
                    Turno activo de <strong>{cajaActiva.usuarioAperturaNombre}</strong>{' '}
                    desde{' '}
                    {new Date(cajaActiva.fechaApertura).toLocaleString('es-PE')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setReporteTurno(cajaActiva)}
                  >
                    <FileText className="w-4 h-4" />
                    Previsualizar Reporte Z
                  </Button>
                  {canMove && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setMovModalOpen(true)}
                    >
                      <Plus className="w-4 h-4" />
                      Registrar Movimiento
                    </Button>
                  )}
                  {canClose && (
                    <Button
                      size="sm"
                      disabled={offlineSalesCount > 0}
                      onClick={() => setCloseModalOpen(true)}
                      title={
                        offlineSalesCount > 0
                          ? 'Sincroniza las ventas offline pendientes antes de cerrar caja'
                          : 'Cerrar turno de caja'
                      }
                    >
                      <Lock className="w-4 h-4" />
                      Cerrar Caja (Billeteo)
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent>
              <h3 className="text-sm font-bold mb-3">
                Movimientos Manuales del Turno ({cajaActiva.movimientos.length})
              </h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Hora</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead>Usuario</TableHead>
                    <TableHead className="text-right">Monto</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cajaActiva.movimientos.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Aún no se han registrado ingresos, egresos o retiros manuales en este turno.
                      </TableCell>
                    </TableRow>
                  )}

                  {cajaActiva.movimientos.map((m) => {
                    const isIncome = m.tipo === TipoMovimientoCaja.INGRESO;
                    return (
                      <TableRow key={m.id}>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(m.createdAt).toLocaleTimeString('es-PE', {
                            timeStyle: 'short',
                          })}
                        </TableCell>
                        <TableCell>
                          <Badge variant={isIncome ? 'default' : 'outline'}>
                            <span className="inline-flex items-center gap-1">
                              {isIncome ? (
                                <ArrowUpCircle className="w-3 h-3" />
                              ) : (
                                <ArrowDownCircle className="w-3 h-3" />
                              )}
                              {m.tipo}
                            </span>
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">{m.motivo}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {m.usuarioNombre}
                        </TableCell>
                        <TableCell
                          className={`text-right font-bold tabular-nums ${
                            isIncome
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {isIncome ? '+' : '-'}
                          {moneda} {m.monto}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <MovimientoCajaModal
            open={movModalOpen}
            onClose={() => setMovModalOpen(false)}
            cajaTurnoId={cajaActiva.id}
            efectivoDisponible={cajaActiva.montoCalculadoSistema}
          />

          <CerrarCajaBilleteoModal
            open={closeModalOpen}
            onClose={() => setCloseModalOpen(false)}
            turno={cajaActiva}
            onClosed={(closed) => setReporteTurno(closed)}
          />
        </div>
      )}

      <ReporteZModal
        open={Boolean(reporteTurno)}
        onClose={() => setReporteTurno(null)}
        turno={reporteTurno}
      />
    </div>
  );
}
