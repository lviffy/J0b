FROM node:22-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends curl xz-utils ca-certificates fonts-liberation \
  && curl -fsSL https://github.com/typst/typst/releases/download/v0.15.1/typst-x86_64-unknown-linux-musl.tar.xz -o /tmp/typst.tar.xz \
  && tar -xf /tmp/typst.tar.xz -C /tmp \
  && mv /tmp/typst-x86_64-unknown-linux-musl/typst /usr/local/bin/typst \
  && chmod +x /usr/local/bin/typst \
  && rm -rf /tmp/typst.tar.xz /tmp/typst-x86_64-unknown-linux-musl /var/lib/apt/lists/*

RUN corepack enable

WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @placementos/worker... build

CMD ["node", "apps/worker/dist/index.js"]
