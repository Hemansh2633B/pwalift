# --- Build stage: compile the SPA and bundle the API server ---------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# --- Runtime stage: single economical service (API + static SPA) ----------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8787 \
    DB_PATH=data/pawlift.db \
    ALLOW_DEMO_RESET=false

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server

RUN mkdir -p /app/data
EXPOSE 8787
CMD ["node", "dist-server/index.cjs"]
