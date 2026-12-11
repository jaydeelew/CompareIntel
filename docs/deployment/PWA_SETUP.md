# Progressive Web App (PWA) Setup

CompareIntel is configured as a Progressive Web App, allowing users to install it on their devices for a native-like experience.

## Features

- **Installable**: Users can add CompareIntel to their home screen
- **Offline Support**: Shows a friendly offline page when no connection is available
- **Auto-Update**: Service worker automatically updates when new versions are deployed
- **Caching**: Smart caching strategies for optimal performance

## Configuration

The PWA is configured in `frontend/vite.config.ts` using `vite-plugin-pwa`.

### Key Settings

| Setting            | Value        | Description                                   |
| ------------------ | ------------ | --------------------------------------------- |
| `registerType`     | `autoUpdate` | Automatically updates the service worker      |
| `display`          | `standalone` | App runs in its own window without browser UI |
| `theme_color`      | `#2563eb`    | Blue color matching brand                     |
| `background_color` | `#ffffff`    | White background for splash screen            |

### Caching Strategies

| Resource Type        | Strategy      | Cache Duration    |
| -------------------- | ------------- | ----------------- |
| API calls (`/api/*`) | Not cached    | — (real-time data) |
| Images               | Cache First   | 30 days           |
| Fonts                | Cache First   | 1 year            |
| Static assets        | Precache      | Until new version |

## Icons

All PWA and brand icons live in `frontend/public/brand/`. Generate them with:

```bash
cd frontend
npm run generate:icons
```

### Standard Icons (`purpose: any`)

Manifest install / taskbar / shortcuts use:

- `brand/pwa-any-192.png` (192×192)
- `brand/pwa-any-512.png` (512×512)
- `brand/pwa-any-1024.png` (1024×1024)

### Maskable Icons (for Android Adaptive Icons)

Dedicated maskable icons with 20% safe zone padding:

- `brand/pwa-maskable-48.png`
- `brand/pwa-maskable-72.png`
- `brand/pwa-maskable-96.png`
- `brand/pwa-maskable-128.png`
- `brand/pwa-maskable-192.png`
- `brand/pwa-maskable-384.png`
- `brand/pwa-maskable-512.png`

You can verify maskable icons at [maskable.app/editor](https://maskable.app/editor)

### Favicon root

Crawlers and legacy browsers request `/favicon.ico`. The build script copies `brand/favicon.ico` to `public/favicon.ico` so that requests to `/favicon.ico` succeed without nginx redirects.

## Testing the PWA

### Prerequisites

1. Install dependencies:

   ```bash
   cd frontend
   npm install
   ```

2. Build the production version:

   ```bash
   npm run build
   ```

3. Serve the build:
   ```bash
   npm run preview
   ```

### Using Chrome DevTools

1. Open `http://localhost:4173` in Chrome
2. Open DevTools (F12 or Cmd+Option+I)
3. Go to **Application** tab

#### Check Manifest

- Click **Manifest** in the sidebar
- Verify all fields are populated correctly
- Check that icons load properly

#### Check Service Worker

- Click **Service Workers** in the sidebar
- Verify the service worker is registered
- Status should show "activated and running"
- Check for any errors in the console

#### Test Offline Mode

1. In the Service Workers section, check "Offline"
2. Reload the page
3. You should see the offline page (`offline.html`)
4. Uncheck "Offline" to restore connection

#### Test Installation

1. Look for the install icon in Chrome's address bar (+ icon)
2. Or go to Menu → "Install CompareIntel..."
3. Complete the installation
4. The app should open in its own window

### Lighthouse PWA Audit

1. Open Chrome DevTools
2. Go to **Lighthouse** tab
3. Select "Progressive Web App" category
4. Click "Analyze page load"
5. Review the PWA score and any recommendations

#### Expected Results

- ✅ Installable
- ✅ PWA Optimized
- ✅ Registers a service worker
- ✅ Responds with 200 when offline
- ✅ Uses HTTPS (production only)

### Testing on Mobile

#### Android

1. Open Chrome on Android
2. Navigate to the production URL
3. Tap the "Add to Home screen" banner or use menu
4. Install the app
5. Open from home screen and verify standalone mode

#### iOS (Safari)

1. Open Safari on iOS
2. Navigate to the production URL
3. Tap the Share button
4. Select "Add to Home Screen"
5. Open from home screen

### Testing Cache Behavior

1. Load the app normally
2. Open DevTools → Application → Cache Storage
3. Verify caches are created:
   - `workbox-precache-*` - Precached static assets
   - `image-cache` - Cached images (Cache First, 30 days, max 50 entries)
   - `font-cache` - Cached fonts (Cache First, 1 year, max 20 entries)

`runtimeCaching` in `frontend/vite.config.ts` has no `/api/*` rule. API responses are left uncached.

### Testing Auto-Update

1. Make a change to the app
2. Rebuild: `npm run build`
3. The service worker should update automatically
4. Users will get the new version on their next visit

## Troubleshooting

### Service Worker Not Registering

- Ensure you're serving over HTTPS (or localhost)
- Check console for registration errors
- Clear browser cache and try again

### App Not Installable

- Ensure manifest is loading correctly
- Check that all required manifest fields are present
- Verify icons are accessible

### Offline Page Not Showing

- Check that `frontend/public/offline.html` exists (it is in the precache via `globPatterns`)
- `navigateFallback` is `/index.html` so client routes keep working. The comment in `frontend/vite.config.ts` says `offline.html` is shown when the app detects it is offline
- Ensure service worker is activated

### Cache Not Updating

- Hard refresh: Cmd+Shift+R (Mac) or Ctrl+Shift+R (Windows)
- Manually unregister service worker in DevTools
- Clear site data and reload

## Production Considerations

1. **HTTPS Required**: PWAs require HTTPS in production
2. **Cache Busting**: Asset hashes ensure cache updates on deploy
3. **Manifest URL**: The plugin generates `/manifest.webmanifest`
4. **Service Worker Scope**: Covers entire site (`/`)

## Files

These are the files that configure the PWA today:

- `frontend/vite.config.ts` - `VitePWA` plugin (`registerType: 'autoUpdate'`, manifest, Workbox)
- `frontend/index.html` - PWA meta tags
- `frontend/public/offline.html` - Offline page
- `frontend/package.json` - `vite-plugin-pwa` dependency and `generate:icons` script
