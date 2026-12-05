# ── Frontend Dockerfile ───────────────────────────────────────────────────────
# Next.js 16 needs Node >= 20.9. Debian "slim" (glibc) avoids native-binary
# problems with Tailwind / lightningcss / SWC that Alpine (musl) can cause.

# ---- build stage ----
FROM node:22-slim AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Browser calls go to /api on the same address as the site; the Next.js server
# forwards them to the backend container. Both are fixed at build time.
ARG NEXT_PUBLIC_API_URL=/api
ARG BACKEND_URL=http://backend:5001
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    BACKEND_URL=$BACKEND_URL \
    NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# ---- runtime stage ----
FROM node:22-slim
WORKDIR /app

ARG NEXT_PUBLIC_API_URL=/api
ARG BACKEND_URL=http://backend:5001
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    BACKEND_URL=$BACKEND_URL

COPY --from=build /app/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.js ./next.config.js

USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "-p", "3000"]
