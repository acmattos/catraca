FROM node:26-alpine AS base
WORKDIR /app
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# Application image (services `app` and `app-test`).
FROM base AS runtime
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY db ./db
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]

# Type check, build and Vitest (service `test`).
FROM deps AS test
COPY . .
RUN npm run build && mkdir -p node_modules/.vite-temp && chown -R node:node dist node_modules/.vite-temp && chown node:node /app
USER node

# Browser tests (service `e2e`). The image version must match @playwright/test.
FROM mcr.microsoft.com/playwright:v1.66.1-noble AS e2e
WORKDIR /app
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false
COPY package.json package-lock.json ./
RUN npm ci
COPY playwright.config.ts tsconfig.json ./
COPY tests/e2e ./tests/e2e
USER pwuser
CMD ["npx", "playwright", "test"]
