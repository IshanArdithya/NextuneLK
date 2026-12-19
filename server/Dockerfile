# syntax=docker/dockerfile:1

FROM golang:1.27-alpine AS build
WORKDIR /src

COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download

COPY . .
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/app .

FROM alpine:3.22
RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -H -u 10001 nextune
WORKDIR /app

COPY --from=build /out/app ./app
COPY --chown=nextune storage ./storage

ENV APP_ENV=production \
    SERVER_HOST=0.0.0.0 \
    SERVER_PORT=8001 \
    LOG_CHANNEL=stderr

USER nextune
EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD wget -qO- "http://127.0.0.1:${SERVER_PORT}/up" >/dev/null || exit 1

# Migrate (the first run also converts the old Prisma schema), make the first
# admin if there is none, then serve.
CMD ["sh", "-c", "./app migrate --force && ./app admin:create && exec ./app serve"]
