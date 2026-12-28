FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w @app/api
COPY apps/api apps/api
RUN npm run build -w @app/api

FROM node:22-slim AS runtime-packages
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w @app/api --omit=dev

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app/apps/api
COPY --chown=node:node --from=runtime-packages /app/node_modules /app/node_modules
COPY --chown=node:node --from=build /app/apps/api/package.json ./
COPY --chown=node:node --from=build /app/apps/api/dist ./dist
COPY --chown=node:node --from=build /app/apps/api/drizzle ./drizzle
USER node
CMD ["node", "dist/server.js"]
