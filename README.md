# SaaS ERP Modular (MYPE)

Plataforma SaaS multi-tenant diseñada bajo arquitectura modular (activación de funcionalidades por plan/cliente) orientada a micro y pequeñas empresas (MYPE), con un **núcleo inicial POS Offline-First + Inventario multi-sucursal + Caja** extensible hacia **Compras, Kardex, Finanzas (CxC/CxP/Gastos), Facturación Electrónica y Tienda Web**.

## Stack Tecnológico

* **Gestor de Monorepo:** `pnpm` workspaces (`apps/*`, `packages/*`)
* **Backend:** NestJS (TypeScript) + Prisma ORM + PostgreSQL
* **Frontend:** React + TypeScript + Vite PWA + Tailwind CSS v4 (Sistema de Diseño "Familia C") + `shadcn/ui` + Zustand + TanStack Query + `idb` (IndexedDB)
* **Contratos Compartidos:** Monorepo Full TypeScript (`Zod` + tipos compartidos)
* **Storage de Archivos:** Cloudflare R2 (compatible S3)
* **Despliegue:** Docker + Coolify (imágenes compiladas en GitHub Actions / GHCR)

## Documentación del Proyecto

1. [01-REFERENCIA-MVP-MUSUQ-WARI.md](./docs/01-REFERENCIA-MVP-MUSUQ-WARI.md): Lógica de negocio validada, UX de caja/tickets/offline rescatada del MVP anterior (`pos-musuqwari`) y lista de errores/anti-patrones a evitar.
2. [02-ARQUITECTURA-SAAS-MODULAR.md](./docs/02-ARQUITECTURA-SAAS-MODULAR.md): Arquitectura multi-tenant, sistema de módulos activables por plan, estructura de monorepo, estrategia offline-first blindada y guía de despliegue en Coolify/VPS.
3. [03-SCHEMA-PRISMA-PROPUESTO.prisma](./docs/03-SCHEMA-PRISMA-PROPUESTO.prisma): Borrador del esquema relacional multi-tenant en Prisma ORM preparado desde el día 1 para crecer de POS V1 a Mini-ERP sin migraciones traumáticas.
4. [04-PLAN-FASES-Y-SLICES.md](./docs/04-PLAN-FASES-Y-SLICES.md): Hoja de ruta incremental dividida en fases y slices verificables (desde scaffolding hasta despliegue en Coolify).

## Estructura Objetivo del Monorepo

```text
saas-erp/
├── apps/
│   ├── api/                 # Backend NestJS + Prisma
│   └── web/                 # Frontend React TS + Vite PWA
├── packages/
│   └── shared/              # Schemas Zod, enums y DTOs compartidos
├── docs/                    # Especificaciones y arquitectura
├── .env.example
└── .gitignore
```
