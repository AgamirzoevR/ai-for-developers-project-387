# syntax=docker/dockerfile:1

FROM node:26-alpine AS build
WORKDIR /app

RUN npm install --global pnpm@12.30.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
COPY contract/package.json ./contract/package.json

RUN pnpm install --frozen-lockfile

COPY backend ./backend
COPY contract ./contract
COPY frontend ./frontend

RUN pnpm --filter @cal-com/frontend build \
  && pnpm --filter @cal-com/backend build

FROM node:26-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    FRONTEND_DIST_DIR=/app/frontend/dist

RUN npm install --global pnpm@12.30.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
COPY contract/package.json ./contract/package.json

RUN pnpm install --frozen-lockfile --prod --filter @cal-com/backend

COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/frontend/dist ./frontend/dist

USER node

EXPOSE 3000

CMD ["node", "backend/dist/server.js"]
