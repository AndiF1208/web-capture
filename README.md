# web-capture: responsive screenshot CLI with accessibility checks

[![CI](https://github.com/AndiF1208/web-capture/actions/workflows/ci.yml/badge.svg)](https://github.com/AndiF1208/web-capture/actions/workflows/ci.yml)

**web-capture** is a responsive screenshot CLI for web developers, designers and testers who want to review a site at phone and desktop width, in light and dark mode, without resizing a browser by hand. It opens the page paths you list, from a website or a local static build, in headless Chromium using [Playwright](https://playwright.dev). It does not crawl the site.

```bash
git clone https://github.com/AndiF1208/web-capture.git && cd web-capture && npm install && npx playwright install chromium
```

Each path is captured as full-page screenshots at **phone width (390×844)** and **desktop width (1280×800)**. A JSON report lists the available results for each capture, including the HTTP status, the page title, **[axe-core](https://github.com/dequelabs/axe-core) accessibility violations** (WCAG 2.0 A/AA, WCAG 2.1 AA and best practices) and a **horizontal-overflow** flag.

Use it to review a page before release, to collect visual evidence for a design or accessibility review, or to catch mobile layouts that scroll sideways.

## Features

- Every page path is captured in 4 variants: phone light, phone dark, desktop light, desktop dark.
- Full-page PNG screenshots, emulating dark mode with `prefers-color-scheme`.
- Accessibility check with axe-core rule tags `wcag2a`, `wcag2aa`, `wcag21aa` and `best-practice`, including same-origin iframes, and also on pages with a strict Content Security Policy.
- Detects horizontal overflow (`scrollWidth > innerWidth`), the usual cause of sideways scrolling on mobile.
- Works on a live URL, or serves a local build folder (for example `dist/`, `build/` or `out/`) on `127.0.0.1` with no extra server.
- One file, two dependencies (`playwright`, `axe-core`), MIT licensed.

## Install

Requires Node.js 22 or newer, in a version that Playwright supports (latest 22.x, 24.x or 26.x). The command at the top installs web-capture and Chromium. On Linux, `npx playwright install --with-deps chromium` also installs the system packages Chromium needs.

### Chromium sandbox on Linux

web-capture always starts Chromium with its sandbox on. On Linux, Chromium then does not start as root, and it needs unprivileged user namespaces:

- **Ubuntu 23.10 and later** restrict them through AppArmor. Chromium's [AppArmor page](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md) describes the ways around this, including an AppArmor profile for the Chromium binary, or turning the restriction off for the whole system, which weakens its protection.
- **Docker's** default seccomp profile blocks them. Playwright's [Docker page](https://playwright.dev/docs/docker) describes running the container as the non-root user `pwuser` with a seccomp profile that allows them (`--user pwuser --security-opt seccomp=seccomp_profile.json`).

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

`targets` holds up to five axe target arrays per violation. Each element is a CSS selector, or an array of selectors when the node is inside a shadow root (host first), for example `[["#host", "img"]]`. Each element after the first applies inside the iframe matched by the element before it, for example `["iframe", "img"]`.

If a capture fails (for example when the page does not load), its entry keeps `path`, `url`, `viewport` and `scheme`, and gains an `error` message. Fields that were already collected, such as `status` or `screenshot`, are kept.

Nothing in the output folder is deleted. Screenshots from earlier runs stay there unless a new one has the same name, and `web_capture.json` lists only the latest run.

The console prints one summary line per capture, with control characters removed from values the page controls. Exit codes:

| Code | Meaning |
| --- | --- |
| `0` | Every capture finished. HTTP error statuses and accessibility violations are reported, but they do not change the exit code. |
| `1` | At least one capture recorded an `error`, the report could not be written, or Chromium could not start (then no report is written). |
| `2` | Invalid arguments: missing or unsupported target, empty `--out`, or an output folder that cannot be created. No report is written. |

`--help` prints the usage and exits with `0`.

## FAQ

### How do I take responsive screenshots of a website in light and dark mode?
Run `node web_capture.mjs https://your-site.example / --out shots`. web-capture renders every path at 390 px and 1280 px width, once with `prefers-color-scheme: light` and once with `dark`, and saves full-page PNGs. Playwright emulates the color scheme, so no browser flag is needed.

### How do I capture the full page height, not only the first screen?
Each screenshot covers the height of the document. For an inner scroll container, it shows only the visible portion of the content.

### What if my site uses a `.dark` class instead of the media query?
web-capture only emulates `prefers-color-scheme`. The dark captures show your dark theme if the site sets the class from that preference. If only a toggle or a stored setting adds the class, they show the default theme.

### How do I screenshot pages behind a login?
web-capture cannot log in. It has no option for credentials, cookies or a saved session, and every capture starts in a fresh browser context, so you get what a signed-out visitor sees.

### How do I screenshot a local build without starting a server myself?
Pass the folder instead of a URL, for example `node web_capture.mjs ./dist /`. web-capture serves it on a random port on `127.0.0.1`, and `index.html` is used for folder paths. Requests that resolve outside the folder, including through symlinks, get a 404, and folder paths without a trailing slash are redirected to the slashed URL.

### Which accessibility rules are checked?
The axe-core rules tagged `wcag2a`, `wcag2aa`, `wcag21aa` and `best-practice`. The report lists the rule id, impact, number of affected nodes and up to five axe targets for each violation. Automated checks find only part of all accessibility problems, so a manual review is still needed.

### How do I detect horizontal overflow on mobile?
After the page loads, web-capture checks whether `document.documentElement.scrollWidth` is wider than the viewport. If it is, `horizontal_overflow` is `true` and the console line shows `OVERFLOW`.

### Can I use it in CI?
Yes, if the runner can start Chromium with its sandbox on: run it as a non-root user and see [Chromium sandbox on Linux](#chromium-sandbox-on-linux) for Ubuntu and Docker. GitHub-hosted runners have not been tested. Install Chromium with `npx playwright install --with-deps chromium`, run web-capture with a fresh `--out` folder, and keep that folder as a build artifact. To fail the build on accessibility violations, read `web_capture.json` in a later step.

### How do I wait for lazy images and network activity?
web-capture waits for the `load` event, then for up to 5 seconds of network quiet, so content that loads client-side is usually included. Pages with constant network activity after the `load` event (polling, streaming) are still captured. A page whose `load` event does not come within 30 seconds is recorded as an error. Each capture has a 120-second limit from opening the page through the last check. Closing the page afterward is outside the limit. If the limit is reached, the capture fails with `capture exceeded 120 seconds`. The report omits the title if it could not be read. web-capture does not scroll, so images that load only on scrolling can be missing.

### Why do single-page app routes return 404 from a static `dist` folder?
A client-side route has no file in the folder, and web-capture has no fallback to `index.html`. When serving a local folder, use paths that exist as files or folders with an `index.html`. To capture client-side routes, pass the URL of a server that handles them.

### Can I change the viewports or color schemes?
They are the `VIEWPORTS` and `SCHEMES` constants at the top of `web_capture.mjs`. Edit them to add a tablet width or drop dark mode.

## License

[MIT](LICENSE)
