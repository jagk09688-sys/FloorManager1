# ── Backend Dockerfile ────────────────────────────────────────────────────────
# Node 20 + Python 3 (for ReportLab PDF generation)

FROM node:20-slim

# Install Python + ReportLab (PDFs) and OpenSSL (needed by Prisma)
RUN apt-get update && apt-get install -y \
    python3 \
    python3-pip \
    python3-venv \
    openssl \
    --no-install-recommends \
  && python3 -m venv /opt/venv \
  && /opt/venv/bin/pip install --no-cache-dir reportlab \
  && apt-get clean && rm -rf /var/lib/apt/lists/*

# Make venv python the default so python-shell finds it
ENV PATH="/opt/venv/bin:$PATH" \
    PYTHON_PATH=/opt/venv/bin/python

WORKDIR /app

# Install Node deps first (layer cache).
# Dev dependencies are kept: the Prisma CLI is needed at startup for
# `prisma migrate deploy` (otherwise npx downloads an unpinned version).
COPY package*.json ./
RUN npm ci

# Copy Prisma schema + config, then generate client
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npx prisma generate

# Copy rest of source
COPY . .

# Uploaded job files live here — mounted as a volume in docker-compose
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads
USER node

EXPOSE 5001

# On startup: apply DB migrations, create the admin if ADMIN_PASSWORD is set, start
CMD ["sh", "-c", "npx prisma migrate deploy && node scripts/seedAdmin.js && node server.js"]
