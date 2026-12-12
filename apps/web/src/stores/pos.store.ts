import {
  type ClienteDto,
  TipoComprobante,
  UnidadMedida,
} from '@saas-erp/shared';
import { create } from 'zustand';

export interface PosCartItem {
  key: string; // varianteId o `comodin:<uuid>`
  esComodin: boolean;
  varianteId?: string;
  sku?: string;
  nombre: string;
  unidadMedida: UnidadMedida;
  permiteDecimales: boolean;
  precioUnitario: string; // "25.00"
  cantidad: string; // "1" o "1.500"
  stockDisponible?: string;
}

export type DescuentoTipo = 'MONTO' | 'PORCENTAJE';

interface PosState {
  sucursalId: string | null;
  items: PosCartItem[];
  cliente: ClienteDto | null;
  tipoComprobante: TipoComprobante;
  descuentoTipo: DescuentoTipo;
  descuentoValor: string;

  syncSucursal: (sucursalId: string | null) => void;
  addCatalogItem: (item: {
    varianteId: string;
    sku: string;
    nombre: string;
    unidadMedida: UnidadMedida;
    permiteDecimales: boolean;
    precioUnitario: string;
    stockDisponible?: string;
    cantidadInicial?: string;
  }) => void;
  addComodinItem: (item: {
    nombre: string;
    cantidad: string;
    precioUnitario: string;
  }) => void;
  updateItemCantidad: (key: string, cantidad: string) => void;
  stepItemCantidad: (key: string, delta: number) => void;
  removeItem: (key: string) => void;
  setCliente: (cliente: ClienteDto | null) => void;
  setTipoComprobante: (tipo: TipoComprobante) => void;
  setDescuento: (tipo: DescuentoTipo, valor: string) => void;
  clearCart: () => void;
}

export function calcLineSubtotalCents(
  precioUnitario: string,
  cantidad: string,
): number {
  const priceCents = Math.round((Number(precioUnitario) || 0) * 100);
  const qtyMillis = Math.round((Number(cantidad) || 0) * 1000);
  return Math.round((priceCents * qtyMillis) / 1000);
}

export function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

export const usePosStore = create<PosState>((set) => ({
  sucursalId: null,
  items: [],
  cliente: null,
  tipoComprobante: TipoComprobante.TICKET,
  descuentoTipo: 'MONTO',
  descuentoValor: '0',

  syncSucursal: (sucursalId) =>
    set((state) => {
      if (state.sucursalId === sucursalId) return state;
      return {
        sucursalId,
        items: [],
        cliente: null,
        tipoComprobante: TipoComprobante.TICKET,
        descuentoTipo: 'MONTO',
        descuentoValor: '0',
      };
    }),

  addCatalogItem: (item) =>
    set((state) => {
      const existing = state.items.find((i) => i.key === item.varianteId);
      const addQty = Number(item.cantidadInicial ?? '1') || 1;
      if (existing) {
        const nextQtyNum = (Number(existing.cantidad) || 0) + addQty;
        const nextQty = item.permiteDecimales
          ? Number(nextQtyNum.toFixed(3)).toString()
          : String(Math.max(1, Math.round(nextQtyNum)));
        return {
          items: state.items.map((i) =>
            i.key === item.varianteId
              ? {
                  ...i,
                  cantidad: nextQty,
                  precioUnitario: item.precioUnitario,
                  stockDisponible: item.stockDisponible,
                }
              : i,
          ),
        };
      }

      return {
        items: [
          ...state.items,
          {
            key: item.varianteId,
            esComodin: false,
            varianteId: item.varianteId,
            sku: item.sku,
            nombre: item.nombre,
            unidadMedida: item.unidadMedida,
            permiteDecimales: item.permiteDecimales,
            precioUnitario: item.precioUnitario,
            cantidad: item.cantidadInicial ?? '1',
            stockDisponible: item.stockDisponible,
          },
        ],
      };
    }),

  addComodinItem: (item) =>
    set((state) => ({
      items: [
        ...state.items,
        {
          key: `comodin:${crypto.randomUUID()}`,
          esComodin: true,
          nombre: item.nombre,
          unidadMedida: UnidadMedida.NIU,
          permiteDecimales: true,
          precioUnitario: Number(item.precioUnitario).toFixed(2),
          cantidad: item.cantidad,
        },
      ],
    })),

  updateItemCantidad: (key, cantidad) =>
    set((state) => ({
      items: state.items.map((i) => (i.key === key ? { ...i, cantidad } : i)),
    })),

  stepItemCantidad: (key, delta) =>
    set((state) => ({
      items: state.items
        .map((i) => {
          if (i.key !== key) return i;
          const current = Number(i.cantidad) || 0;
          const next = current + delta;
          if (next <= 0) return null;
          return {
            ...i,
            cantidad: i.permiteDecimales
              ? Number(next.toFixed(3)).toString()
              : String(Math.round(next)),
          };
        })
        .filter((i): i is PosCartItem => i !== null),
    })),

  removeItem: (key) =>
    set((state) => ({
      items: state.items.filter((i) => i.key !== key),
    })),

  setCliente: (cliente) => set({ cliente }),
  setTipoComprobante: (tipoComprobante) => set({ tipoComprobante }),
  setDescuento: (descuentoTipo, descuentoValor) =>
    set({ descuentoTipo, descuentoValor }),

  clearCart: () =>
    set({
      items: [],
      cliente: null,
      tipoComprobante: TipoComprobante.TICKET,
      descuentoTipo: 'MONTO',
      descuentoValor: '0',
    }),
}));
