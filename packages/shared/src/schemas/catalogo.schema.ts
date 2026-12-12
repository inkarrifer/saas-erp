import { z } from 'zod';
import { EstadoGeneral, EstadoProducto, UnidadMedida } from '../enums';
import {
  decimalNonNegativeSchema,
  moneySchema,
  paginationQuerySchema,
  uuidSchema,
} from './common.schema';

// ----------------------------------------------------------------------------
// CATEGORÍAS
// ----------------------------------------------------------------------------

export const categoriasQuerySchema = paginationQuerySchema.extend({
  estado: z.nativeEnum(EstadoGeneral).optional(),
});

export type CategoriasQuery = z.infer<typeof categoriasQuerySchema>;

export const createCategoriaSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(100),
  descripcion: z.string().trim().max(250).nullable().optional(),
});

export type CreateCategoriaInput = z.infer<typeof createCategoriaSchema>;

export const updateCategoriaSchema = createCategoriaSchema.partial().extend({
  estado: z.nativeEnum(EstadoGeneral).optional(),
});

export type UpdateCategoriaInput = z.infer<typeof updateCategoriaSchema>;

export interface CategoriaDto {
  id: string;
  empresaId: string;
  nombre: string;
  descripcion: string | null;
  estado: EstadoGeneral;
  productosCount?: number;
  createdAt: string;
  updatedAt: string;
}

// ----------------------------------------------------------------------------
// VARIANTES & PRODUCTOS
// ----------------------------------------------------------------------------

export const varianteAtributoValueSchema = z.union([
  z.string().trim().max(120),
  z.number(),
  z.boolean(),
]);

export type VarianteAtributoValue = z.infer<typeof varianteAtributoValueSchema>;

export const varianteAtributosSchema = z.record(
  z.string().trim().min(1, 'El nombre del atributo es obligatorio').max(60),
  varianteAtributoValueSchema,
);

export const varianteInputSchema = z.object({
  id: uuidSchema.optional(),
  sku: z
    .string()
    .trim()
    .min(1, 'El SKU es obligatorio')
    .max(60, 'Máximo 60 caracteres'),
  codigoBarras: z.string().trim().max(60).nullable().optional(),
  unidadMedida: z.nativeEnum(UnidadMedida).default(UnidadMedida.NIU),
  permiteDecimales: z.boolean().default(false),
  precioCompra: moneySchema.default('0'),
  precioVenta: moneySchema,
  stockMinimo: decimalNonNegativeSchema.default('0'),
  atributos: varianteAtributosSchema.default({}),
  activo: z.boolean().default(true),
});

export type VarianteInput = z.infer<typeof varianteInputSchema>;

export const createVarianteSchema = varianteInputSchema.omit({ id: true });
export type CreateVarianteInput = z.infer<typeof createVarianteSchema>;

export const updateVarianteSchema = createVarianteSchema.partial();
export type UpdateVarianteInput = z.infer<typeof updateVarianteSchema>;

export interface VarianteDto {
  id: string;
  empresaId: string;
  productoId: string;
  sku: string;
  codigoBarras: string | null;
  unidadMedida: UnidadMedida;
  permiteDecimales: boolean;
  precioCompra: string;
  precioVenta: string;
  stockMinimo: string;
  atributos: Record<string, VarianteAtributoValue>;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
}

const optionalBooleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

export const productosQuerySchema = paginationQuerySchema.extend({
  categoriaId: uuidSchema.optional(),
  estado: z.nativeEnum(EstadoProducto).optional(),
  disponiblePos: optionalBooleanQuerySchema,
  disponibleWeb: optionalBooleanQuerySchema,
});

export type ProductosQuery = z.infer<typeof productosQuerySchema>;

export const createProductoSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(160),
  descripcion: z.string().trim().max(500).nullable().optional(),
  categoriaId: uuidSchema.nullable().optional(),
  motivoIconografico: z.string().trim().max(120).nullable().optional(),
  esPiezaUnica: z.boolean().optional().default(false),
  disponiblePos: z.boolean().optional().default(true),
  disponibleWeb: z.boolean().optional().default(false),
  imagenUrl: z.string().trim().max(500).nullable().optional(),
  estado: z
    .nativeEnum(EstadoProducto)
    .optional()
    .default(EstadoProducto.ACTIVO),
  variantes: z
    .array(varianteInputSchema)
    .min(1, 'Debe registrar al menos una variante o SKU')
    .max(50, 'Máximo 50 variantes por producto'),
});

export type CreateProductoInput = z.infer<typeof createProductoSchema>;

export const updateProductoSchema = createProductoSchema
  .omit({ variantes: true })
  .partial()
  .extend({
    variantes: z
      .array(varianteInputSchema)
      .min(1, 'El producto debe mantener al menos una variante')
      .max(50, 'Máximo 50 variantes por producto')
      .optional(),
  });

export type UpdateProductoInput = z.infer<typeof updateProductoSchema>;

export const updateProductoEstadoSchema = z.object({
  estado: z.nativeEnum(EstadoProducto),
});

export type UpdateProductoEstadoInput = z.infer<
  typeof updateProductoEstadoSchema
>;

export interface ProductoCategoriaResumenDto {
  id: string;
  nombre: string;
}

export interface ProductoDto {
  id: string;
  empresaId: string;
  categoriaId: string | null;
  categoria: ProductoCategoriaResumenDto | null;
  nombre: string;
  descripcion: string | null;
  motivoIconografico: string | null;
  esPiezaUnica: boolean;
  disponiblePos: boolean;
  disponibleWeb: boolean;
  imagenUrl: string | null;
  estado: EstadoProducto;
  variantes: VarianteDto[];
  createdAt: string;
  updatedAt: string;
}

export interface UploadAssetResponseDto {
  url: string;
  key: string;
  provider: 'r2' | 'local';
  mimeType: string;
  size: number;
}
