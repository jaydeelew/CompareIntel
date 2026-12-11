# Image & Asset Optimization

This document describes the image and asset optimization features implemented in CompareIntel.

## Overview

CompareIntel's image work that actually runs on a page load is:

- **vite-imagetools** at build time, for imported assets whose URL already has a `url` query parameter
- **Lazy loading and a width hint** on markdown images inside `LatexRenderer`
- **Long-cache headers** for static image files in nginx

`LazyImage` (`frontend/src/components/shared/LazyImage.tsx`) and the helpers in `frontend/src/utils/image.ts` are implemented and re-exported from the shared barrels. No page imports them today. The sections below document those modules so a caller can use them. They are not on the comparison render path.

## Features

### 1. Vite Image Tools Integration

The project uses [vite-imagetools](https://github.com/JonasKruckenberg/imagetools) during the frontend build. It does not rewrite every image on the site. See the configuration below.

**Configuration** (`frontend/vite.config.ts`):

`imagetools` `defaultDirectives` add WebP and AVIF at quality 80, as a `<picture>`, only when the import URL already has a `url` search parameter. Other imports are unchanged. A runtime `<img src="/image.jpg?w=800&q=80">` is not processed by the plugin. The query string is just part of the request URL.

**Usage**:
```typescript
// Import optimized image
import imageSrc from './image.jpg?w=1024&q=80&format=webp';

// Or use query parameters
<img src="/image.jpg?w=800&q=80" alt="Description" />
```

### 2. LazyImage Component

A reusable React component for lazy-loaded images with modern format support.

**Location**: `frontend/src/components/shared/LazyImage.tsx`

**Features**:
- Native lazy loading with Intersection Observer fallback
- WebP/AVIF support via picture element
- Progressive loading with blur placeholder
- Responsive images via srcSet
- Error handling with fallback

**Example**:
```tsx
import { LazyImage } from '@/components/shared';

<LazyImage
  src="/image.jpg"
  alt="Description"
  sources={[
    { srcSet: "/image.avif", type: "image/avif" },
    { srcSet: "/image.webp", type: "image/webp" }
  ]}
  srcSet="/image-320w.jpg 320w, /image-640w.jpg 640w"
  sizes="(max-width: 640px) 100vw, 50vw"
/>
```

**Props**:
- `src`: Image source URL (required)
- `alt`: Alternative text (required)
- `placeholder`: Optional placeholder image URL
- `blurDataURL`: Optional blur data URL for progressive loading
- `useNativeLazy`: Use native lazy loading (default: true)
- `rootMargin`: Intersection Observer root margin (default: '50px')
- `threshold`: Intersection Observer threshold (default: 0.1)
- `srcSet`: Responsive image srcset
- `sizes`: Responsive image sizes attribute
- `sources`: Picture element sources for modern formats

### 3. Image Optimization Utilities

Helper functions for image optimization.

**Location**: `frontend/src/utils/image.ts`

**Functions**:

#### `optimizeImageUrl(src, options)`
Generate optimized image URL with query parameters.

```typescript
import { optimizeImageUrl } from '@/utils/image';

const optimized = optimizeImageUrl('/image.jpg', {
  width: 800,
  quality: 80,
  format: 'webp'
});
// Absolute URL for the current origin. `q` is omitted when quality is 80
// (the default). Example shape: 'https://host/image.jpg?w=800&format=webp'
```

#### `generateSrcSet(src, widths)`
Generate responsive srcset string.

```typescript
import { generateSrcSet } from '@/utils/image';

const srcset = generateSrcSet('/image.jpg', [320, 640, 1024, 1920]);
// Each entry is an absolute URL from optimizeImageUrl, with `w` and no `q`
// when quality stays at the default: 'https://host/image.jpg?w=320 320w, ...'
```

#### `generateSizes(breakpoints)`
Generate sizes attribute for responsive images.

```typescript
import { generateSizes } from '@/utils/image';

const sizes = generateSizes({
  640: '100vw',
  1024: '50vw',
  1920: '33vw'
});
// Every breakpoint is emitted as a max-width clause, then the largest
// breakpoint's size is appended again as the default:
// '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1920px) 33vw, 33vw'
```

#### `createOptimizedImageAttrs(src, options)`
Create optimized image attributes object.

```typescript
import { createOptimizedImageAttrs } from '@/utils/image';

const attrs = createOptimizedImageAttrs('/image.jpg', {
  alt: 'Description',
  width: 800,
  quality: 80,
  loading: 'lazy',
  responsive: true
});
```

### 4. LatexRenderer Integration

The `LatexRenderer` component automatically adds lazy loading and optimization to markdown images.

**Features**:
- Automatic `loading="lazy"` attribute
- `decoding="async"` for non-blocking decode
- Optimization query parameters for internal images
- Proper escaping for alt text and titles

**Example**:
```markdown
![Alt text](/image.jpg "Title")
```

Renders as:
```html
<img 
  src="/image.jpg?w=1024&q=80" 
  alt="Alt text" 
  title="Title" 
  loading="lazy" 
  decoding="async" 
  style="max-width: 100%; height: auto; aspect-ratio: 16/9; transition: opacity 0.3s ease-in-out;" 
/>
```

`?w=1024&q=80` is appended only for internal URLs that do not already contain `?`. vite-imagetools does not rewrite that runtime URL into WebP or AVIF. External URLs are left as written and still get `loading="lazy"` and `decoding="async"`.

### 5. Nginx Configuration

Both production and SSL nginx configurations include:

- **Modern format support**: WebP and AVIF extensions in caching rules
- **Long-term caching**: 1 year expiration for images
- **Immutable cache**: `Cache-Control: public, immutable`
- **Compression**: Gzip static compression enabled

**Configuration** (`nginx/nginx.prod.conf`, `nginx/nginx.ssl.conf`):
```nginx
# Cache images and other assets (including modern formats)
location ~* \.(png|jpg|jpeg|gif|ico|svg|webp|avif|woff|woff2|ttf|eot)$ {
    expires 1y;
    add_header Cache-Control "public, immutable";
    # Enable compression for modern image formats
    gzip_static on;
}
```

## Best Practices

### 1. Use LazyImage for User-Uploaded Content

When displaying images that users might upload or reference:

```tsx
import { LazyImage } from '@/components/shared';

<LazyImage
  src={userImageUrl}
  alt="User uploaded image"
  useNativeLazy={true}
  rootMargin="100px"
/>
```

### 2. Optimize Images Before Upload

For best performance, optimize images before uploading:
- Use appropriate dimensions (don't upload 4K images for thumbnails)
- Compress images (aim for < 200KB for web images)
- Use appropriate formats (JPEG for photos, PNG for graphics, SVG for icons)

### 3. Use Responsive Images

Always provide responsive images for different screen sizes:

```tsx
<LazyImage
  src="/hero.jpg"
  alt="Hero image"
  srcSet="/hero-320w.jpg 320w, /hero-640w.jpg 640w, /hero-1024w.jpg 1024w, /hero-1920w.jpg 1920w"
  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 80vw, 1200px"
/>
```

### 4. External Images

For external images (CDN, third-party), use basic lazy loading:

```tsx
<img 
  src="https://example.com/image.jpg" 
  alt="External image" 
  loading="lazy" 
  decoding="async"
/>
```

### 5. Progressive Loading

Use blur placeholders for better perceived performance:

```tsx
<LazyImage
  src="/image.jpg"
  alt="Description"
  blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRg..." // Low-quality placeholder
/>
```

## What runs today

- **Markdown images:** `loading="lazy"` and `decoding="async"` on every image `LatexRenderer` emits, plus a 16:9 `aspect-ratio` style
- **Imported assets:** WebP and AVIF only for imagetools imports that already use a `url` query parameter
- **Static files:** nginx caches image extensions, including `.webp` and `.avif`, for one year with `Cache-Control: public, immutable`

## Browser support for the formats above

### Modern Formats
- **WebP**: Supported in Chrome, Firefox, Edge, Opera (Safari 14+)
- **AVIF**: Supported in Chrome 85+, Firefox 93+, Opera 71+ (Safari 16+)

### Lazy Loading
- **Native lazy loading**: Supported in Chrome 76+, Firefox 75+, Safari 15.4+
- **Intersection Observer**: Fallback for older browsers (IE 11+)

## Troubleshooting

### Images Not Loading
1. Check browser console for errors
2. Verify image paths are correct
3. Check nginx configuration for proper MIME types
4. Verify image files exist in public directory

### Optimization Not Working
1. Ensure vite-imagetools is installed
2. Check vite.config.ts configuration
3. Verify query parameters are correct (`?w=800&q=80`)
4. Check build output for optimized images

### Lazy Loading Not Working
1. Check browser support for native lazy loading
2. Verify Intersection Observer is available (fallback)
3. Check rootMargin and threshold settings
4. Ensure images are not in viewport initially

## Future Enhancements

Potential future improvements:

1. **Image CDN Integration**: Use CDN for automatic optimization
2. **Blur Placeholder Generation**: Automatically generate blur placeholders
3. **Art Direction**: Different images for different screen sizes
4. **Image Compression API**: Server-side compression for user uploads
5. **Progressive JPEG**: Support for progressive JPEG format

## References

- [vite-imagetools Documentation](https://github.com/JonasKruckenberg/imagetools)
- [Web.dev Image Optimization](https://web.dev/fast/#optimize-your-images)
- [MDN Responsive Images](https://developer.mozilla.org/en-US/docs/Learn/HTML/Multimedia_and_embedding/Responsive_images)
- [Can I Use WebP](https://caniuse.com/webp)
- [Can I Use AVIF](https://caniuse.com/avif)
- [Can I Use Lazy Loading](https://caniuse.com/loading-lazy-attr)

