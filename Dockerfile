# Stage 1: Build the React SPA frontend
FROM node:22-slim AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Python backend runtime + built static frontend
FROM python:3.12-slim AS runtime

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

WORKDIR /app

# Install backend dependencies first for layer caching
COPY backend/pyproject.toml backend/uv.lock backend/README.md ./backend/
COPY backend/src ./backend/src
RUN uv sync --project backend --frozen --no-dev

# Copy built frontend SPA
COPY --from=frontend-builder /frontend/dist ./frontend/dist

# Ensure runtime data and cache directories exist
RUN mkdir -p /app/data/datasets /app/data/.rovon_cache

ENV PYTHONUNBUFFERED=1 \
    ROVON_HOST=0.0.0.0 \
    ROVON_PORT=8000 \
    ROVON_FRONTEND_DIST_DIR=/app/frontend/dist \
    ROVON_DATASETS_DIR=/app/data/datasets \
    ROVON_CACHE_DIR=/app/data/.rovon_cache

EXPOSE 8000

CMD ["/app/backend/.venv/bin/rovon"]
