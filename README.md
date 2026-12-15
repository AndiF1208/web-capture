# web-capture: responsive screenshots and accessibility checks with Playwright

[![CI](https://github.com/AndiF1208/web-capture/actions/workflows/ci.yml/badge.svg)](https://github.com/AndiF1208/web-capture/actions/workflows/ci.yml)

**web-capture** is a small Node.js command-line tool that opens each page of a website, or of a local static build, in headless Chromium using [Playwright](https://playwright.dev). It captures full-page screenshots at **phone width (390×844)** and **desktop width (1280×800)**, each in **light and dark mode**. It also writes a JSON report for every capture with the HTTP status, the page title, **[axe-core](https://github.com/dequelabs/axe-core) accessibility violations** (WCAG 2.0 A/AA, WCAG 2.1 AA and best practices) and a **horizontal-overflow** flag.

Use it to review a page before release, to collect visual evidence for a design or accessibility review, or to catch mobile layouts that scroll sideways.

## Features

- Every page path is captured in 4 variants: phone light, phone dark, desktop light, desktop dark.
- Full-page PNG screenshots, emulating dark mode with `prefers-color-scheme`.
- Accessibility check with axe-core rule tags `wcag2a`, `wcag2aa`, `wcag21aa` and `best-practice`, including same-origin iframes, and also on pages with a strict Content Security Policy.
- Detects horizontal overflow (`scrollWidth > innerWidth`), the usual cause of sideways scrolling on mobile.
- Works on a live URL, or serves a local build folder (for example `dist/`, `build/` or `out/`) on `127.0.0.1` with no extra server.
- One file, two dependencies (`playwright`, `axe-core`), MIT licensed.

## Install

Requires Node.js 20 or newer (Playwright's minimum).

```bash
git clone https://github.com/AndiF1208/web-capture.git
cd web-capture
npm install
npx playwright install chromium
```

## Usage

```bash
node web_capture.mjs <url-or-directory> [path...] [--out <dir>]
```

| Argument | Meaning |
| --- | --- |
| `<url-or-directory>` | An `http(s)://` base URL (a path prefix is kept; a query, fragment or user credentials are rejected), or a local folder to serve on `127.0.0.1` |
| `[path...]` | Page paths to capture. Default: `/` |
| `--out`, `-o` | Output folder. Default: `./web-capture-out` |

Examples:

```bash
# A live site, two pages
node web_capture.mjs https://example.com / /about --out shots

# A local static build
node web_capture.mjs ./dist / /pricing/ /blog/
```

After `npm link` (or a global install from the cloned folder), the same tool is available as `web-capture`.

## Output

The output folder gets one PNG per page, viewport and color scheme, named `<nn>_<path>_<width>_<scheme>.png`. `<nn>` is the position of the path on the command line, so similar paths never overwrite each other (for example `01_root_390_dark.png` for `/` on a phone in dark mode). It also gets `web_capture.json`:

```json
{
 "base": "https://example.com",
 "axe": "4.14.1",
 "results": [
  {
   "path": "/",
   "url": "https://example.com/",
   "viewport": "390x844",
   "scheme": "light",
   "status": 200,
   "title": "Example Domain",
   "screenshot": "01_root_390_light.png",
   "horizontal_overflow": false,
   "axe_violations": [
    { "id": "landmark-one-main", "impact": "moderate", "nodes": 1, "targets": [["html"]] }
   ]
  }
 ]
}
```

`targets` holds up to five axe target arrays per violation. A target with one element is a CSS selector. Longer arrays are nested: each element after the first is a selector inside the iframe or shadow root matched by the element before it, for example `["iframe", "img"]`.

If a capture fails (for example when the page does not load), its entry keeps `path`, `url`, `viewport` and `scheme`, and gains an `error` message. Fields that were already collected, such as `status` or `screenshot`, are kept.

The console prints one summary line per capture. Exit codes:

| Code | Meaning |
| --- | --- |
| `0` | Every capture finished. HTTP error statuses and accessibility violations are reported, but they do not change the exit code. |
| `1` | At least one capture recorded an `error`, the report could not be written, or Chromium could not start (then no report is written). |
| `2` | Invalid arguments: missing or unsupported target, empty `--out`, or an output folder that cannot be created. No report is written. |

`--help` prints the usage and exits with `0`.

## FAQ

### How do I take responsive screenshots of a website in light and dark mode?
Run `node web_capture.mjs https://your-site.example / --out shots`. web-capture renders every path at 390 px and 1280 px width, once with `prefers-color-scheme: light` and once with `dark`, and saves full-page PNGs.

### Can I test a local build without starting a dev server?
Yes. Pass the folder instead of a URL, for example `node web_capture.mjs ./dist /`. web-capture serves it on a random port on `127.0.0.1`, and `index.html` is used for folder paths. Requests that resolve outside the folder, including through symlinks, get a 404, and folder paths without a trailing slash are redirected to the slashed URL.

### Which accessibility rules are checked?
The axe-core rules tagged `wcag2a`, `wcag2aa`, `wcag21aa` and `best-practice`. The report lists the rule id, impact, number of affected nodes and up to five axe targets for each violation. Automated checks find only part of all accessibility problems, so a manual review is still needed.

### How does web-capture detect horizontal overflow?
After the page loads, it checks whether `document.documentElement.scrollWidth` is wider than the viewport. If it is, `horizontal_overflow` is `true` and the console line shows `OVERFLOW`.

### Can I use it in CI?
Yes. Install Chromium with `npx playwright install --with-deps chromium`, run web-capture, and keep the output folder as a build artifact. To fail the build on accessibility violations, read `web_capture.json` in a later step.

### Does it work with single-page apps?
web-capture waits for the `load` event, then for up to 5 seconds of network quiet, so content that loads client-side is usually included and pages with constant network activity (polling, streaming) are still captured. When serving a local folder, use paths that exist as files or folders with an `index.html`. web-capture has no fallback to `index.html` for client-side routes.

### Can I change the viewports or color schemes?
They are the `VIEWPORTS` and `SCHEMES` constants at the top of `web_capture.mjs`. Edit them to add a tablet width or drop dark mode.

## License

[MIT](LICENSE)
