# Deployment & Running

This is a static, dependency-free, build-free web app. "Deployment" = serving the folder's
static files over HTTP. There is no server process, database, environment config, or secrets.

## 1. Prerequisites
- A modern browser (ES modules, `fetch`, `localStorage`).
- For local serving: Python 3 (or any static file server).
- For tests only: Node.js + npm (to install Jest).

## 2. Run locally

```sh
npm run serve     # = python3 -m http.server 8000
# open http://localhost:8000
```

Any static server works equally well, e.g.:
```sh
npx serve .          # Node
php -S localhost:8000
```

> **Must be served over HTTP, not opened as `file://`.** The app `fetch`es
> `data/vmw-prices.json` and uses `localStorage`; both require an HTTP origin. Opening the
> HTML directly will surface a price-load error in the UI and disable price-based basis.

Entry points: `/index.html` (calculator) and `/prices.html` (price reference editor).

## 3. Tests

```sh
npm install       # pulls Jest (declared in package.json devDependencies)
npm test          # = jest
```
`tests/` mirrors `src/` (`engine.test.js`, `espp.test.js`, `sale.test.js`, `validate.test.js`)
and covers the tax-critical paths with golden numbers.

### No-install verification (used during development)
Pure modules need no Jest to sanity-check:
```sh
# syntax-check every module (works even for DOM modules)
for f in src/*.js; do node --check "$f"; done

# run pure logic directly
node --input-type=module -e "
  import { convertLot } from './src/engine.js';
  console.log(convertLot({issuanceDate:'2020-01-15', shares:100, adjustedBasis:5000, election:'stock'}));
"
```
DOM modules (`app.js`, `prices.js`, `export.js`) reference `document`/`window`, so they
`node --check` cleanly but cannot be executed under Node.

### Post-change checklist
1. `node --check` all of `src/*.js`.
2. Run/verify any affected pure-module logic (and `npm test` if Jest is installed).
3. Confirm every `getElementById('x')` in JS has a matching `id="x"` in the HTML:
   ```sh
   grep -o "getElementById('[a-z-]*')" src/app.js | sed "s/.*('//;s/')//" | sort -u \
     | while read id; do grep -q "id=\"$id\"" index.html || echo "MISSING $id"; done
   ```
4. Update [README.md](README.md) and [CLAUDE.md](CLAUDE.md) if behavior changed.

## 4. Static hosting (production)

Because there's no build step, deploy the repository contents as-is to any static host:

- **GitHub Pages:** push to a `gh-pages` branch (or `/docs`) and enable Pages. Visit
  `…/index.html`.
- **Netlify / Vercel / Cloudflare Pages:** point at the repo; **no build command**, publish
  directory = repo root.
- **S3 + CloudFront / any web server (nginx/Apache):** upload the files; ensure
  `data/vmw-prices.json` is served with `Content-Type: application/json`.

Required published files: `index.html`, `prices.html`, `style.css`, `src/**`, `data/vmw-prices.json`.
`tests/`, `package.json`, and the `*.md` docs are optional in production.

### Notes
- All computation and storage are in the user's browser; **no user data leaves the device**,
  so there are no privacy/compliance server concerns and no backups to manage.
- Caching: `src/*.js` and `vmw-prices.json` are safe to cache; bust the cache on releases
  (rename or version the path) since there is no bundler hashing.
- HTTPS is recommended (and required by some hosts for `localStorage`/modules).

## 5. Rollback
Static and versioned in git — roll back by redeploying a previous commit/tag. No migrations,
no stateful services. User-entered lots live only in memory; saved price overrides live in
each user's `localStorage` and are unaffected by redeploys.
