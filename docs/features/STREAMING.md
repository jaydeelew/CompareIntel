# Streaming

CompareIntel streams model output with Server-Sent Events from `POST /api/compare-stream`. There is no JSON `POST /api/compare` route.

The handler is `compare_stream` in `backend/app/routers/api/core.py`. It yields events from `backend/app/services/comparison_stream.py`. The browser reads the body with `fetch` and `ReadableStream` (`frontend/src/services/sseProcessor.ts` and `frontend/src/hooks/useComparisonStreaming.ts`), not the `EventSource` API, so the client can send the usual authenticated JSON request.

## Event types

| `type` | When it is sent |
| --- | --- |
| `start` | Once per selected model, before that model's tokens |
| `chunk` | A text delta (`content`, `chunk_count`) |
| `reasoning` | A reasoning delta for models that stream reasoning separately |
| `image` | An image URL from an image-generation model |
| `keepalive` | Whitespace keepalives while a model has not produced visible text yet |
| `done` | That model finished. `error: true` when the stored result is an error string |
| `complete` | Every selected model has finished. Includes credit and overage metadata when a charge was recorded |
| `error` | A stream-level failure |

`done` is also sent by a safety pass for any model that never emitted one.

## What the user sees while tokens arrive

`useComparisonStreaming` sets every selected model's result tab to **Formatted** when the stream starts, and leaves it there. `LatexRenderer` stays mounted with `streaming` set. Closed blocks render as they complete. Unclosed math, fences, and tables stay hidden until the reply finishes. The raw tab is available, but the app does not switch to it for the duration of the stream.

## Cancellation

The client aborts the `fetch` with an `AbortController`. `compare_stream` accepts the Starlette `Request` and does not pass a disconnect check into the generator. Credits are still deducted when `successful_models > 0`, including the minimum of 1 credit described in [CREDIT_SYSTEM.md](./CREDIT_SYSTEM.md). The app does not claim that aborting the browser request stops OpenRouter billing.

## Nginx

Production and SSL configs proxy `/api/` and `/api/v1/` together. There is no separate `location /compare-stream`.

`nginx/nginx.prod.conf` and `nginx/nginx.ssl.conf`:

```nginx
location ~ ^/api(/v1)?/ {
    client_max_body_size 20M;
    proxy_pass http://backend:8000;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    proxy_request_buffering off;
    proxy_read_timeout 660s;
    proxy_send_timeout 660s;
    chunked_transfer_encoding on;
    tcp_nodelay on;
}
```

`nginx/nginx.conf` and `nginx/nginx.dev-ssl.conf` use the same streaming timeouts on their API proxy.
