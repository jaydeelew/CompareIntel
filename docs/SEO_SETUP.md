# SEO Setup Guide for CompareIntel

This guide covers the SEO implementation for CompareIntel and the steps needed to get your website indexed by major search engines.

## What Has Been Implemented

### 1. Meta Tags (`frontend/index.html`)
- ✅ Primary meta tags (title, description)
- ⚠️ Meta keywords tag (deprecated - not used by Google/Bing, but harmless to keep)
- ✅ Open Graph tags for Facebook/LinkedIn sharing
- ✅ X Card tags (formerly Twitter Card) for X/Twitter sharing
- ✅ Canonical URL
- ✅ Structured data (JSON-LD) for search engines
- ✅ Image generation comparison page (`/image-generation`) with dedicated meta tags

### 2. robots.txt (`frontend/public/robots.txt`)
- ✅ Allows all search engines to crawl the site
- ✅ Blocks `/api/` and `/admin` endpoints
- ✅ References sitemap location

### 3. sitemap.xml (`frontend/public/sitemap.xml`)
- ✅ Lists all public pages (including `/image-generation`, `/models/<slug>`, `/compare`, and `/compare/<a>-vs-<b>` pages)
- ✅ Generated at build time from `frontend/src/config/staticPublicPages.json` plus the SEO catalog
- ✅ Includes priority and change frequency
- ✅ Proper XML schema

### 3b. Model pages (`/models` and `/models/<slug>`)
- ✅ Featured models are generated at build time by `frontend/scripts/generate-seo-catalog.js` from `backend/data/models_registry.json` plus `frontend/src/data/seo/modelDataSnapshot.json` (and `frontend/src/data/seo/featuredModels.json`). Output is `frontend/src/data/generated/seoCatalog.json`
- ✅ Routes are added to the shared public-page list so prerender, sitemap, and `frontend/src/config/pageMetadata.ts` stay in sync. Per-page tags at runtime also use `frontend/src/utils/pageMeta.ts`
- ✅ Unknown `/models/<slug>` URLs return HTTP 404. `location /` in `nginx/nginx.ssl.conf` and `nginx/nginx.prod.conf` uses `try_files $uri $uri/index.html =404`, and `error_page 404 /404.html` is internal. A prerendered `/models/<slug>/index.html` is a 200. `/models` is a 200 when `models/index.html` was prerendered (`scripts/check-nginx-spa-status.sh`)

### 3c. Model comparison pages (`/compare` and `/compare/<a>-vs-<b>`)
- ✅ Pairs come from `compare_pairs` in `frontend/src/data/seo/modelDataSnapshot.json`. `frontend/scripts/generate-seo-catalog.js` publishes a page only when both models are still in `backend/data/models_registry.json` (a missing model is skipped with a warning). A model without a `/models/<slug>` page still gets a compare page; the link to `/models/<slug>` is omitted.
- ✅ Those paths are part of the same public-page list as model pages, so prerender, sitemap, and metadata stay in sync. Unknown `/compare/<pair>` URLs are not in that list and return the same HTTP 404 as an unknown model slug.

### 4. Nginx Configuration
- ✅ Explicit handling for `robots.txt` and `sitemap.xml`
- ✅ Proper content types and caching headers

## Post-Deployment SEO Checklist

Run this checklist after each SEO deploy to prompt search engines to recrawl and pick up changes.

### Condensed Checklist

1. **Verify production** – Confirm changes are live at `https://compareintel.com`:
   ```bash
   curl -s https://compareintel.com/ | grep -E "og:title|description|twitter:title"
   ```
   Confirm output includes expected keywords (e.g. "AI & Image Models", "image generation", "FLUX", "DALL-E").

2. **Request indexing for priority URLs** (in order):
   - `https://compareintel.com/` (homepage)
   - `https://compareintel.com/image-generation`
   - `https://compareintel.com/features`

3. **Resubmit sitemap** – In Google Search Console and Bing Webmaster Tools, resubmit `https://compareintel.com/sitemap.xml`.

4. **Refresh Open Graph cache** – Use [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) for the homepage.

### Detailed Instructions

For step-by-step recrawl instructions (URL Inspection, Request Indexing, sitemap resubmission), see [Requesting Recrawls After Making Changes](#requesting-recrawls-after-making-changes) below.

### Expected Timeline

- **Recrawls**: Hours to days
- **Index refresh**: 1–2 weeks

### IndexNow

The IndexNow key file is `frontend/public/<key>.txt`. The file name is the key, and the file body is the key alone (32 hex characters, no trailing newline). Vite copies `frontend/public/` into `frontend/dist/` during `npm run build`. Production deploy builds the nginx image from `frontend/Dockerfile` target `prod` (`scripts/deploy/build.sh`), which copies that dist tree to `/usr/share/nginx/html`. `location /` in `nginx/nginx.ssl.conf` and `nginx/nginx.prod.conf` serves the file with `try_files $uri`. `nginx/mime.types.custom` maps `.txt` to `text/plain`, so `https://compareintel.com/<key>.txt` is HTTP 200 `text/plain`. There is no separate nginx location for the key.

`scripts/submit-indexnow.sh` reads `https://compareintel.com/sitemap.xml` and POSTs the URL list to `https://api.indexnow.org/indexnow`. Run it from the repo root. Before that POST it fetches the live key URL. If the response is not HTTP 200, or the body is not the key in the script, it prints a warning and exits 0 without submitting. That is the master CI case: the job runs when the commit lands on `master`, and the new file is not on the site until the next production deploy.

When the live key matches:

- HTTP 200 or 202: success. The script prints the response body.
- HTTP 429, or no connection (status 000): warning, exit 0
- any other 4xx (including 403 and 422): the script prints the response body and exits non-zero

The **Submit URLs to IndexNow (SEO)** job in `.github/workflows/ci.yml` runs `bash scripts/submit-indexnow.sh` only on a push to `master` when the `seo` path filter matches (`frontend/public/sitemap.xml`, `frontend/index.html`, `frontend/public/robots.txt`, `frontend/src/utils/pageMeta.ts`). The step has no `continue-on-error` and is not wrapped in `|| true`, so a non-zero exit fails the job. A docs-only change does not select that filter.

After the production deploy, from the repo root:

```bash
bash scripts/submit-indexnow.sh
```

Expect HTTP 200 or 202. Bing may need a few minutes to fetch a new key. If the live key file is correct and the API still returns 403, open `https://compareintel.com/<key>.txt` and confirm the body is the key.

`scripts/ping-sitemap.sh` still pings the old Google and Bing sitemap URLs. Nothing in CI calls it. Run it by hand after a deploy if you want that ping:

```bash
bash scripts/ping-sitemap.sh
```

**Note:** Google deprecated their sitemap ping endpoint (2024); it may return 404. Bing's ping may still work. The primary way to notify search engines is via Search Console (resubmit sitemap, request indexing) and IndexNow (`bash scripts/submit-indexnow.sh` after deploy).

---

## Next Steps: Submit to Search Engines

### 1. Google Search Console

1. **Go to**: https://search.google.com/search-console
2. **Add Property**: Enter `https://compareintel.com`
3. **Verify Ownership**: Choose one of these methods:
   - **HTML file upload**: Download the verification file and place it in `frontend/public/`
   - **HTML tag**: Add the meta tag to `frontend/index.html`
   - **DNS record**: Add a TXT record to your DNS (recommended for production)
4. **Submit Sitemap**: 
   - Go to "Sitemaps" in the left menu
   - Enter: `https://compareintel.com/sitemap.xml`
   - Click "Submit"
5. **Request Indexing** (optional):
   - Use the URL Inspection tool
   - Enter your homepage URL
   - Click "Request Indexing"

### 2. Bing Webmaster Tools

1. **Go to**: https://www.bing.com/webmasters
2. **Add Site**: Enter `https://compareintel.com`
3. **Verify Ownership**: Similar to Google (DNS, HTML file, or meta tag)
4. **Submit Sitemap**: 
   - Go to "Sitemaps"
   - Enter: `https://compareintel.com/sitemap.xml`
   - Click "Submit"

### 3. Verify Files Are Accessible

After deploying, verify these URLs are accessible:

```bash
# Check robots.txt
curl https://compareintel.com/robots.txt

# Check sitemap.xml
curl https://compareintel.com/sitemap.xml

# Check meta tags
curl https://compareintel.com/ | grep -i "og:title\|twitter:card\|description"
```

## Requesting Recrawls After Making Changes

After making SEO changes (like fixing meta descriptions, updating content, etc.), you should request a recrawl to ensure search engines pick up the changes quickly.

### Google Search Console - Request Recrawl

1. **Go to**: https://search.google.com/search-console
2. **Select your property**: `https://compareintel.com`
3. **Use URL Inspection Tool**:
   - Click on the search bar at the top (or go to "URL Inspection" in the left menu)
   - Enter the URL you want to recrawl (e.g., `https://compareintel.com/`)
   - Press Enter
   - Wait for Google to analyze the URL
   - Click the **"Request Indexing"** button
   - You'll see a confirmation message
4. **Resubmit Sitemap** (for site-wide updates):
   - Go to "Sitemaps" in the left menu
   - Find your sitemap (`https://compareintel.com/sitemap.xml`)
   - Click the three dots (⋮) next to it
   - Select "Resubmit sitemap"
   - Or simply click "Submit" again with the same URL

**Note**: Google typically processes indexing requests within a few hours to a few days. You can check the status in the URL Inspection tool.

### Bing Webmaster Tools - Request Recrawl

1. **Go to**: https://www.bing.com/webmasters
2. **Select your site**: `https://compareintel.com`
3. **Use URL Inspection Tool**:
   - Click on "URL Inspection" in the left menu (or use the search bar at the top)
   - Enter the URL you want to recrawl (e.g., `https://compareintel.com/`)
   - Click "Inspect" or press Enter
   - Wait for Bing to analyze the URL
   - Click the **"Request Crawl"** button
   - You'll see a confirmation message
4. **Resubmit Sitemap** (for site-wide updates):
   - Go to "Sitemaps" in the left menu
   - Find your sitemap (`https://compareintel.com/sitemap.xml`)
   - Click "Submit" again (or delete and resubmit if needed)

**Note**: Bing typically processes crawl requests within a few hours. You can check crawl status in the "Crawl" section.

### When to Request Recrawls

Request a recrawl when you:
- ✅ Fix meta description issues (like length problems)
- ✅ Update important content on key pages
- ✅ Fix SEO errors reported by search engines
- ✅ Add new pages or sections
- ✅ Update structured data (JSON-LD)
- ✅ Fix broken links or redirects

**Don't request recrawls for**:
- ❌ Minor text changes
- ❌ Styling/CSS updates
- ❌ JavaScript functionality changes (unless they affect SEO)

### Bulk Recrawl Options

For multiple pages or site-wide changes:
- **Google**: Resubmit your sitemap (Google will prioritize recently updated URLs)
- **Bing**: Resubmit your sitemap + use the "Fetch as Bingbot" feature for important pages

## Keywords & SEO Best Practices

### Important: Meta Keywords Tag is Deprecated

⚠️ **The `<meta name="keywords">` tag is NOT used by Google or Bing** and has been deprecated since 2009. While it's harmless to keep (and you currently have one in `index.html`), search engines ignore it completely.

### Where Keywords SHOULD Go (Modern SEO)

For effective SEO, place keywords naturally in these locations (in order of importance):

1. **Title Tag** (`<title>`) - ✅ Already optimized
   - Your current title: "CompareIntel - Compare AI & Image Models Side-by-Side | Free"
   - Contains key terms: "Compare", "AI Models", "Image Models", "Side-by-Side"

2. **Meta Description** - the live tag is in `frontend/index.html`
   - It includes "AI language and image models", providers (OpenAI, Anthropic, Google, Meta, xAI), image models (FLUX, DALL-E), and "image generation comparison"
   - That string is longer than 160 characters. Search results often truncate near that length

3. **H1/H2 Headings** - ✅ Already optimized
   - `frontend/index.html` puts a visually hidden H1 in `#root`: "CompareIntel - Compare AI Language and Image Models Side by Side"
   - `frontend/src/components/layout/Hero.tsx` uses an `sr-only` span "Compare AI Language and Image Models Side by Side" and visible lines "Compare AI Models" / "Side by Side"
   - The same H1 string is `h1` for `/` in `frontend/src/config/staticPublicPages.json`

4. **Page Content** - ✅ Already optimized
   - Keywords naturally appear in your hero section and descriptions
   - Ensure keywords appear in the first 100-200 words of visible content

5. **Structured Data (JSON-LD)** - ✅ Already optimized
   - Your structured data includes: "AI language and image models", provider names (OpenAI, Anthropic, Google, Meta, xAI, Black Forest Labs), image model comparison (FLUX, Imagen, GPT-5 Image, Riverflow)
   - This helps search engines understand your content

6. **Alt Text for Images** - ⚠️ Verify
   - Ensure all images have descriptive alt text with relevant keywords
   - Example: "CompareIntel AI model comparison interface"

7. **URL Structure** - ✅ Already optimized
   - The domain `compareintel.com` contains the brand keyword
   - Public paths live in `frontend/src/config/staticPublicPages.json` (for example `/features`, `/image-generation`, `/faq`, `/pricing`)

### Keyword Research Tips

1. **Primary Keywords** (already in use):
   - "AI model comparison"
   - "Compare AI models"
   - "AI image comparison" / "compare image models"
   - "GPT-5 vs Claude" / "GPT-5.4 vs Claude 4.6"
   - "AI testing tool"

2. **Long-tail Keywords** to consider:
   - "compare multiple AI models side by side"
   - "test AI models simultaneously"
   - "compare AI image models" / "FLUX vs DALL-E vs Imagen"
   - "AI model comparison tool"
   - "best AI model for [use case]"

3. **Tools for Keyword Research**:
   - Google Keyword Planner (free with Google Ads account)
   - Google Search Console (shows what people search to find you)
   - Ubersuggest / Ahrefs (paid tools)
   - AnswerThePublic (free tier available)

### Content Optimization Checklist

- ✅ Title tag includes primary keywords
- ✅ Meta description includes keywords naturally
- ✅ Headings (H1, H2) include keywords
- ✅ Keywords appear in first paragraph of content
- ✅ Keywords used naturally throughout content (not keyword stuffing)
- ✅ Internal links use keyword-rich anchor text
- ✅ Images have descriptive alt text with keywords
- ✅ Structured data includes relevant keywords

## Testing SEO Implementation

### 1. Test Meta Tags
Use these tools to verify your meta tags:
- **Facebook Debugger**: https://developers.facebook.com/tools/debug/
- **X Card Validator** (formerly Twitter Card Validator): 
  - Legacy URL (may still work): https://cards-dev.twitter.com/validator
  - Note: Log in with your X account to access the Card Validator tool through the X Developer portal
- **LinkedIn Post Inspector**: https://www.linkedin.com/post-inspector/

### 2. Test Structured Data
- **Google Rich Results Test**: https://search.google.com/test/rich-results
- **Schema.org Validator**: https://validator.schema.org/

### 3. Check Mobile-Friendliness
- **Google Mobile-Friendly Test**: https://search.google.com/test/mobile-friendly

## Updating the Sitemap

`frontend/public/sitemap.xml` is generated. `frontend/scripts/build-with-prerender.js` runs `frontend/scripts/generate-seo-catalog.js` and then `frontend/scripts/generate-sitemap.js`. The generator reads the public-page list (`frontend/scripts/loadPublicPages.js`, same JSON as `frontend/src/config/pageMetadata.ts`) and writes `lastmod` as today's date. Hand-editing `sitemap.xml` is overwritten on the next frontend build.

Add a page by adding it to `frontend/src/config/staticPublicPages.json` (path, title, description, h1, priority, changefreq). Alias paths such as `/privacy` → `/privacy-policy` are omitted from the sitemap (`loadPublicPages.js`).

Regenerate without a full prerender:

```bash
cd frontend
node scripts/generate-seo-catalog.js
node scripts/generate-sitemap.js
```

**Priorities in `staticPublicPages.json` today:**
- `1.0`: `/`
- `0.9`: `/pricing`
- `0.8`: `/about`, `/features`, `/how-it-works`, `/image-generation`
- `0.7`: `/faq`, `/help-me-choose-methodology`
- `0.6`: `/verdict-methodology`
- `0.5`: `/privacy-policy`, `/terms-of-service` (`changefreq` `yearly`)

`changefreq` on `/` is `weekly`. The other static pages in that file use `monthly`, except privacy and terms (`yearly`). `frontend/scripts/generate-seo-catalog.js` adds `/models` at priority `0.9` (`weekly`) and each `/models/<slug>` page at priority `0.8` (`weekly`).

## Monitoring & Maintenance

### 1. Google Search Console
- Monitor indexing status
- Check for crawl errors
- Review search performance
- Track keyword rankings

### 2. Regular Updates
- `lastmod` is rewritten when `frontend/scripts/generate-sitemap.js` runs (part of `npm run build` in `frontend/`)
- Keep meta descriptions fresh and relevant
- Monitor page load speeds (affects SEO)

### 3. Content Strategy
- Create quality, unique content
- Use relevant keywords naturally
- Build internal links between pages
- Get backlinks from reputable sites

## Expected Timeline

- **Initial Indexing**: 1-4 weeks after submission
- **Rankings**: 3-6 months for competitive keywords
- **Full Indexing**: 1-3 months depending on site size

## Additional SEO Recommendations

### 1. Performance Optimization
- ✅ Already implemented: Gzip compression, caching headers
- Consider: Image optimization, lazy loading (check if already implemented)

### 2. Content
- A blog is not part of the app. Public pages are the routes in `frontend/src/config/staticPublicPages.json`
- FAQ is `/faq` (`frontend/src/components/pages/FAQ.tsx`, data in `frontend/src/data/faq.tsx`)
- Use-case pages that exist include `/features`, `/how-it-works`, and `/image-generation`

### 3. Technical SEO
- ✅ HTTPS (already configured)
- ✅ Mobile responsive (verify)
- ✅ Fast loading times
- Consider: Adding breadcrumbs, improving internal linking

### 4. Local SEO (if applicable)
- Add business information if you have a physical location
- Create Google Business Profile

## Troubleshooting

### Files Not Found (404)
- Ensure files are in `frontend/public/` directory
- Rebuild frontend: `cd frontend && npm run build`
- Check nginx is serving from correct directory

### Not Indexed After Weeks
- Check Google Search Console for errors
- Verify robots.txt isn't blocking crawlers
- Ensure site is accessible (no authentication required for homepage)
- Submit sitemap again

### Meta Tags Not Showing
- Clear browser cache
- Check HTML source (not just React DevTools)
- Verify meta tags are in `index.html`, not just React components

## Resources

- [Google Search Central](https://developers.google.com/search)
- [Bing Webmaster Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a)
- [Schema.org Documentation](https://schema.org/)
- [Open Graph Protocol](https://ogp.me/)

