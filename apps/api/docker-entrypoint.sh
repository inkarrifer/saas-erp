#!/bin/sh
set -e

echo "[api] Running Prisma migrations (migrate deploy)..."
./apps/api/node_modules/.bin/prisma migrate deploy --schema=./apps/api/prisma/schema.prisma

echo "[api] Starting NestJS server..."
exec node apps/api/dist/main.js
