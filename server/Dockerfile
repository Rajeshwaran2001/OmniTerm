# Build stage: CGO is required for the go-sqlite3 driver.
FROM golang:1.21-bookworm AS build
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .
ENV CGO_ENABLED=1
RUN go build -o /out/omniterm-server ./cmd/server

# Runtime stage.
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /out/omniterm-server /usr/local/bin/omniterm-server

# DB_PATH is consumed by the entrypoint below; defaults to a mounted volume.
ENV DB_PATH=/data/omniterm.db
VOLUME ["/data"]
EXPOSE 8080

ENTRYPOINT ["/bin/sh", "-c", "exec /usr/local/bin/omniterm-server -addr :8080 -db \"$DB_PATH\""]
