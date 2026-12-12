export enum EstadoGeneral {
  ACTIVO = 'ACTIVO',
  INACTIVO = 'INACTIVO',
}

export enum EstadoEmpresa {
  TRIAL = 'TRIAL',
  ACTIVA = 'ACTIVA',
  SUSPENDIDA = 'SUSPENDIDA',
  CANCELADA = 'CANCELADA',
}

export enum CodigoModulo {
  POS_CORE = 'POS_CORE',
  INVENTARIO_BASE = 'INVENTARIO_BASE',
  CAJA_TURNOS = 'CAJA_TURNOS',
  REPORTES_CORE = 'REPORTES_CORE',
  COMPRAS_KARDEX = 'COMPRAS_KARDEX',
  FINANZAS_MYPE = 'FINANZAS_MYPE',
  FACTURACION_ELECTRONICA = 'FACTURACION_ELECTRONICA',
  TIENDA_WEB = 'TIENDA_WEB',
}

export enum RolUsuario {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  SUPERVISOR = 'SUPERVISOR',
  CAJERO = 'CAJERO',
  ALMACENERO = 'ALMACENERO',
}

export enum TipoDocumentoIdentidad {
  DNI = 'DNI',
  RUC = 'RUC',
  CE = 'CE',
  PASAPORTE = 'PASAPORTE',
}

export enum EstadoProducto {
  ACTIVO = 'ACTIVO',
  BORRADOR = 'BORRADOR',
  INACTIVO = 'INACTIVO',
}

export enum TipoMovimientoInventario {
  SALDO_INICIAL = 'SALDO_INICIAL',
  VENTA = 'VENTA',
  ANULACION_VENTA = 'ANULACION_VENTA',
  COMPRA = 'COMPRA',
  AJUSTE_POSITIVO = 'AJUSTE_POSITIVO',
  AJUSTE_NEGATIVO = 'AJUSTE_NEGATIVO',
  TRANSFERENCIA_SALIDA = 'TRANSFERENCIA_SALIDA',
  TRANSFERENCIA_ENTRADA = 'TRANSFERENCIA_ENTRADA',
}

export enum EstadoCaja {
  ABIERTA = 'ABIERTA',
  CERRADA = 'CERRADA',
}

export enum TipoMovimientoCaja {
  INGRESO = 'INGRESO',
  EGRESO = 'EGRESO',
  RETIRO = 'RETIRO',
}

export enum MetodoPago {
  EFECTIVO = 'EFECTIVO',
  TARJETA = 'TARJETA',
  YAPE = 'YAPE',
  PLIN = 'PLIN',
  TRANSFERENCIA = 'TRANSFERENCIA',
  CREDITO = 'CREDITO',
}

export enum EstadoVenta {
  COMPLETADA = 'COMPLETADA',
  ANULADA = 'ANULADA',
}

export enum EstadoSincronizacion {
  COMPLETADO = 'COMPLETADO',
  PENDIENTE_OFFLINE = 'PENDIENTE_OFFLINE',
  COMPLETADO_CON_ALERTAS = 'COMPLETADO_CON_ALERTAS',
}

export enum UnidadMedida {
  NIU = 'NIU',
  KGM = 'KGM',
  GRM = 'GRM',
  LTR = 'LTR',
  MTR = 'MTR',
  BX = 'BX',
  ZZ = 'ZZ',
}

export enum TipoComprobante {
  TICKET = 'TICKET',
  NOTA_VENTA = 'NOTA_VENTA',
  BOLETA = 'BOLETA',
  FACTURA = 'FACTURA',
}

export const UNIDAD_MEDIDA_LABELS: Record<UnidadMedida, string> = {
  [UnidadMedida.NIU]: 'Unidad',
  [UnidadMedida.KGM]: 'Kilogramo (kg)',
  [UnidadMedida.GRM]: 'Gramo (g)',
  [UnidadMedida.LTR]: 'Litro (L)',
  [UnidadMedida.MTR]: 'Metro (m)',
  [UnidadMedida.BX]: 'Caja',
  [UnidadMedida.ZZ]: 'Servicio',
};
