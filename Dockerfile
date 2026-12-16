# Células e Discipulado — servidor standalone (Docker, para Render Free)
FROM oven/bun:1
WORKDIR /app
COPY package.json ./
RUN bun install
COPY server.ts ./
COPY public ./public
COPY vendor ./vendor
RUN mkdir -p data/blobs
EXPOSE 8080
CMD ["bun", "server.ts"]
