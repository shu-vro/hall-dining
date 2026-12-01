# syntax=docker/dockerfile:1

# 1. Build the frontend into static files.
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY frontend/index.html frontend/vite.config.js ./
COPY frontend/src ./src
RUN npm run build

# 2. Bundle the API and all its dependencies into one minified file, so the final image needs no node_modules.
FROM node:22-alpine AS api
WORKDIR /api
COPY backend/package.json backend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY backend/src ./src
RUN npm run build

# 3. Collect a minimal root filesystem: Alpine's Node.js binary (no npm/yarn/corepack), exactly the
#    shared libraries it links against, and ICU data (Intl and time zones, so TZ works without tzdata).
#    The Node binary is packed with UPX: 49 MB -> 11 MB, for about 0.5 s extra startup time.
FROM alpine:3.23 AS rootfs
RUN apk add --no-cache nodejs upx \
 && mkdir -p /rootfs/usr/bin /rootfs/usr/share /rootfs/tmp \
 && upx -q --best --lzma -o /rootfs/usr/bin/node /usr/bin/node \
 && for lib in $(ldd /usr/bin/node | awk '/=>/ { print $3 }') /lib/ld-musl-*.so.1; do \
      mkdir -p "/rootfs$(dirname "$lib")" && cp -L "$lib" "/rootfs$lib"; \
    done \
 && cp -r /usr/share/icu /rootfs/usr/share/ \
 && chmod 1777 /rootfs/tmp

# 4. Runtime from scratch: no shell, no package manager, no busybox. Only Node, the app and the frontend.
FROM scratch
COPY --from=rootfs /rootfs /
COPY --from=api /api/dist/server.cjs /app/server.cjs
COPY --from=web /web/dist /app/public
ENV NODE_ENV=production STATIC_DIR=/app/public
WORKDIR /app
# 65534 = "nobody". There is no /etc/passwd in a scratch image, so the numeric id is used.
USER 65534:65534
EXPOSE 3000
CMD ["node", "server.cjs"]
