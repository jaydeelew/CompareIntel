import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const scriptPath = path.join(repoRoot, 'scripts/check-nginx-metrics-proxy.js')
const require = createRequire(import.meta.url)
const { checkConfig, LOCATION_DIRECTIVE, METRICS_PATH, OPS_STATS_LOCATION, OPS_STATS_PATH } =
  require(scriptPath) as {
    checkConfig: (
      relativePath: string,
      input?: { content?: string }
    ) => { location: string; opsStatsLocation: string }
    LOCATION_DIRECTIVE: string
    METRICS_PATH: string
    OPS_STATS_LOCATION: string
    OPS_STATS_PATH: string
  }

function exactProxy(uri: string): string {
  return `
        location = ${uri} {
            proxy_pass http://backend:8000;
            proxy_set_header Authorization $http_authorization;
            proxy_cache off;
            add_header Cache-Control "no-store" always;
        }`
}

const VALID_BLOCK = `
        ${exactProxy(METRICS_PATH)}
        ${exactProxy(OPS_STATS_PATH)}
        location ~ ^/api(/v1)?/ {
            proxy_pass http://backend:8000;
        }
`

describe('nginx metrics proxy', () => {
  it('keeps production nginx configs exact-match proxying /internal/metrics/host', () => {
    const output = execFileSync(process.execPath, [scriptPath], {
      cwd: repoRoot,
      encoding: 'utf8',
    })
    expect(output).toContain(LOCATION_DIRECTIVE)
    expect(output).toContain('nginx/nginx.ssl.conf')
    expect(output).toContain('nginx/nginx.prod.conf')
    expect(output).toContain('no other /internal paths')
    expect(output).toContain(OPS_STATS_LOCATION)
  })

  it('accepts an exact-match proxy that forwards Authorization and disables cache', () => {
    const result = checkConfig('nginx/nginx.ssl.conf', { content: VALID_BLOCK })
    expect(result.location).toBe(LOCATION_DIRECTIVE)
    expect(result.opsStatsLocation).toBe(OPS_STATS_LOCATION)
  })

  it('rejects a config that proxies metrics but not ops-stats', () => {
    expect(() =>
      checkConfig('nginx/nginx.ssl.conf', {
        content: VALID_BLOCK.replace(exactProxy(OPS_STATS_PATH), ''),
      })
    ).toThrow(/exactly one 'location = \/internal\/ops-stats'/)
  })

  it('rejects a missing exact-match location (SPA fallthrough)', () => {
    expect(() =>
      checkConfig('nginx/nginx.ssl.conf', {
        content: 'location / { try_files $uri /index.html; }',
      })
    ).toThrow(/exactly one/)
  })

  it('rejects proxying other /internal paths', () => {
    expect(() =>
      checkConfig('nginx/nginx.ssl.conf', {
        content: `
          ${VALID_BLOCK}
          location /internal/ {
            proxy_pass http://backend:8000;
          }
        `,
      })
    ).toThrow(/must not proxy other \/internal paths/)
  })

  it('rejects nginx-level auth on the metrics location', () => {
    expect(() =>
      checkConfig('nginx/nginx.ssl.conf', {
        content: `
          location = ${METRICS_PATH} {
              auth_basic "metrics";
              proxy_pass http://backend:8000;
              proxy_set_header Authorization $http_authorization;
              proxy_cache off;
              add_header Cache-Control "no-store" always;
          }
        `,
      })
    ).toThrow(/must not add nginx auth/)
  })

  it('rejects nginx-level auth on the ops-stats location', () => {
    expect(() =>
      checkConfig('nginx/nginx.ssl.conf', {
        content: `
          ${exactProxy(METRICS_PATH)}
          location = ${OPS_STATS_PATH} {
              auth_basic "ops";
              proxy_pass http://backend:8000;
              proxy_set_header Authorization $http_authorization;
              proxy_cache off;
              add_header Cache-Control "no-store" always;
          }
        `,
      })
    ).toThrow(/OPS_STATS_TOKEN is the only check/)
  })

  it('rejects a non-exact /internal location next to the two allowed proxies', () => {
    expect(() =>
      checkConfig('nginx/nginx.ssl.conf', {
        content: `
          ${VALID_BLOCK}
          location /internal/ops-stats {
            proxy_pass http://backend:8000;
          }
        `,
      })
    ).toThrow(/must not proxy other \/internal paths/)
  })

  it('rejects proxy_pass with a URI suffix that would rewrite the path', () => {
    expect(() =>
      checkConfig('nginx/nginx.ssl.conf', {
        content: `
          location = ${METRICS_PATH} {
              proxy_pass http://backend:8000/;
              proxy_set_header Authorization $http_authorization;
              proxy_cache off;
              add_header Cache-Control "no-store" always;
          }
        `,
      })
    ).toThrow(/no URI suffix/)
  })
})
