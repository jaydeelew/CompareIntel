# Redis Deployment Guide

This guide covers deploying the distributed rate limiting system with Redis support.

## Prerequisites

- Docker and Docker Compose installed
- Access to the production server
- SSH key configured

## Deployment Steps

### 1. Pull Latest Code

```bash
cd /home/ubuntu/CompareIntel
git pull origin master
```

That path is the default `PROD_APP_DIR` in `.github/workflows/ops.yml`. `./deploy-production.sh` is the supported way to pull and restart; the steps below are the Redis-specific checks.

### 2. Update Environment Variables

Add these to `backend/.env`:

```
REDIS_URL=redis://redis:6379/0
REDIS_ENABLED=true
```

### 3. Verify Docker Compose Configuration

Both `docker-compose.ssl.yml` (what `./deploy-production.sh` uses) and `docker-compose.prod.yml` define the same Redis service. The command and limits in those files are:

```yaml
command: redis-server --appendonly yes --maxmemory 64mb --maxmemory-policy volatile-lru
mem_limit: 96m
mem_reservation: 32m
healthcheck:
  test: ["CMD", "redis-cli", "ping"]
  interval: 5s
  timeout: 3s
  retries: 5
```

Logging uses the file's `x-logging` anchor (`json-file`, `max-size` 10m, `max-file` 3). Talk to Redis as the Compose service `redis`.

`volatile-lru` is the eviction policy for this workload: search cache, anonymous credit keys, and per-minute rate-limit keys all have TTLs (so they can be evicted under pressure), while the tiny concurrent-slot counters have no TTL and must not disappear (a Redis `DECR` on a missing key would go negative). Expected usage is well under 10 MB; 64 MB leaves headroom on the 2 GB host.

### 4. Deploy Services

Production deploys use the Compose v2 plugin and `docker-compose.ssl.yml`:

```bash
docker compose -f docker-compose.ssl.yml ps
```

`docker-compose.prod.yml` is the alternate file (nginx on port 8080). Prefer `./deploy-production.sh` for a full restart so image tags and health checks stay in the deploy scripts.

### 5. Verify Redis Connection

```bash
# Check Redis is responding
docker compose -f docker-compose.ssl.yml exec redis redis-cli ping
# Expected output: PONG

# Check backend logs for Redis
docker compose -f docker-compose.ssl.yml logs --tail 100 backend | grep -i redis
```

### 6. Test Rate Limiting

Make a test search request and verify rate limiting is working across workers.

## Monitoring

### Check Redis Status

```bash
docker compose -f docker-compose.ssl.yml exec redis redis-cli info
```

### View Rate Limiter State

```bash
docker compose -f docker-compose.ssl.yml exec redis redis-cli keys "*rate*"
```

### View Logs

```bash
docker compose -f docker-compose.ssl.yml logs --tail 100 backend
docker compose -f docker-compose.ssl.yml logs --tail 100 redis
```

## Troubleshooting

### Redis Connection Failed

1. Verify the Redis service is running: `docker compose -f docker-compose.ssl.yml ps redis`
2. Check Redis logs: `docker compose -f docker-compose.ssl.yml logs redis`
3. Verify `REDIS_URL` in environment variables
4. Ensure Redis is on the same Docker network

### Rate Limiting Not Working

1. Check `REDIS_ENABLED=true` in environment
2. Verify backend logs show Redis initialization
3. Test Redis connectivity from backend container

### High Memory Usage

Redis stores rate limit state and cache entries in memory. If memory usage is high:

1. Check TTL on keys: `docker compose -f docker-compose.ssl.yml exec redis redis-cli ttl <key>`
2. View memory usage: `docker compose -f docker-compose.ssl.yml exec redis redis-cli info memory`
3. Confirm `maxmemory-policy` is `volatile-lru` so only expiring keys are evicted

## Rollback

If issues occur, disable Redis by setting:

```
REDIS_ENABLED=false
```

The system will fall back to in-memory rate limiting (per-worker, not distributed).
