# Testing

How Alberta Hiking Resources is tested: what the suite covers, what the tests
are built from, and what is checked by hand. Read it before changing a
`*.test.ts` file or `scripts/trip-report-index/test/support.ts`, or adding a
parameter a test needs to control. The shared rules are
[testing.md](https://github.com/iglootools/common/blob/main/guidelines/coding/testing.md);
how to run the tests is in
[building-and-testing.md › Tests](../building-and-testing.md#tests).

<!-- toc -->
**On this page**

- [Suites](#suites)
- [Building blocks](#building-blocks)
- [Known gaps](#known-gaps)
- [Manual testing](#manual-testing)
  - [Open Graph images](#open-graph-images)
  - [Regenerating the landing page OG image](#regenerating-the-landing-page-og-image)
  - [Validating OG image rendering](#validating-og-image-rendering)
  - [Sitemap and robots.txt](#sitemap-and-robotstxt)
  - [MCP tools](#mcp-tools)
<!-- tocstop -->

## Suites

There is one suite, run by `iglootools repo checks test` with Node's built-in
test runner, so it adds no dependency. It never touches the network.

| Paths | Holds |
|---|---|
| `scripts/trip-report-index/test/` | the trip report index, mostly its failure paths, since a normal run does not show a scrape that degrades quietly |
| `scripts/avalanche-stations/test/` | the avalanche station list: parsing it, placing each station in a region, and writing the block into the weather pages |
| `app/**/*.test.ts` | the app's utilities |
| `server/**/*.test.ts` | the server's utilities, such as the MCP pages |

## Building blocks

Test without patching, with the first that fits, in the order
[testing.md › Control what a test needs](https://github.com/iglootools/common/blob/main/guidelines/coding/testing.md#control-what-a-test-needs-with-a-decider-a-fake-or-a-cheap-real-resource)
sets:

- **Parameters**: every collaborator a test replaces, such as the HTTP client,
  the clock, the environment, the directories or a content query, is a
  parameter. A test passes a stub in rather than patching a module.
- **Stubs**, in
  [scripts/trip-report-index/test/support.ts](../../scripts/trip-report-index/test/support.ts):
  `stubFetcher`, an HTTP client answering from a function of the URL, which the
  avalanche station tests use too.
- **Real local resources**: a temporary directory from `tempDir` in the same
  file.

Tests assert on the fields of the typed errors in
[errors.ts](../../scripts/trip-report-index/errors.ts), not on message text.

## Known gaps

| Not tested | Why | What covers it instead |
|---|---|---|
| The pages and the Vue components | they hold little logic: what they decide is in `app/utils/`, which is tested | the type check, and the build of the full preflight, which renders every page and fails on one that breaks. Nothing checks how a page looks |
| The handlers of the MCP tools, in `server/mcp/tools/` | they need a running Nuxt server. What they do with a page is in `server/utils/`, which is tested | [a call to each](#mcp-tools), by hand |
| The blogs and the other sites the scripts read | a test never touches the network | the minimum each source has to return, which fails a run |
| The generated pages as a whole | they change with the blogs | the changes of a refresh, read before they are committed |

## Manual testing

Check the SEO and social-preview surface by hand after upgrading
`nuxt-og-image` or `@nuxtjs/sitemap`, and after changing the landing page.

### Open Graph images

Content pages use auto-generated OG images via `nuxt-og-image` and the Takumi
renderer, using the **`Docs` community template**, ejected and renamed to
`ContentPage` (`app/components/OgImage/ContentPage.takumi.vue`). The landing
page uses a custom static image (`public/images/og.png`).

> **The `Docs` template is _ejected_, and must stay ejected.** nuxt-og-image
> only ships community templates for dev — production builds fail with
> _"… uses a community template that is not ejected"_ unless a local copy
> exists. `ContentPage.takumi.vue` is that ejected copy (created with
> `npx nuxt-og-image eject Docs`); we pass `title`/`description`/`site` plus the
> brand-green `primaryColor`/`primaryTextColor` from `[...slug].vue`.
>
> **It is renamed so it does not clash with the original.** In dev,
> nuxt-og-image also registers its community templates, and it gives a
> component its bare name (`'Docs'`) only when no other component shares it. An
> ejected copy left as `Docs` therefore loses the name in dev, and the dev type
> checker (`typescript.typeCheck: 'dev'`) rejects `defineOgImage('Docs')`, while
> `nuxt typecheck` and builds, which do not register community templates, pass.
>
> The ejected file is a **point-in-time snapshot** — it does not update when
> `nuxt-og-image` is upgraded. After a notable upgrade, re-eject to pick up
> upstream template improvements and re-apply our small tweaks (props are passed
> at the call site, so only ESLint formatting differs from stock):
>
> ```bash
> npx nuxt-og-image eject Docs   # writes app/components/OgImage/Docs.takumi.vue
> mv app/components/OgImage/Docs.takumi.vue app/components/OgImage/ContentPage.takumi.vue
> pnpm lint --fix app/components/OgImage/ContentPage.takumi.vue
> ```
>
> See the official
> [Community Templates guide](https://nuxtseo.com/docs/og-image/guides/community-templates).

### Regenerating the landing page OG image

1. Start the dev server: `mise run dev`
2. Open browser DevTools and set the viewport to 1200x630
3. Navigate to `http://localhost:3000`
4. Take a screenshot of the viewport (DevTools > Run command > "Capture
   screenshot")
5. Save as `public/images/og.png`

> **Keep a safe margin.** X (Twitter) crops the `summary_large_image` card
> slightly inward, so content flush against the edges (the "Alberta … Resources"
> title) gets clipped. Keep important content within the central ~80% — i.e.
> roughly a 10% margin on every side. A raw viewport screenshot puts the title
> hard against the left edge, so scale the screenshot down to ~80% and center it
> on a 1200×630 white canvas before saving, e.g. with `sips`:
>
> ```bash
> sips -z 1011 1920 og-raw.png --out og-scaled.png
> sips -p 1264 2400 --padColor FFFFFF og-scaled.png --out public/images/og.png
> ```

### Validating OG image rendering

- [X Card Validator](https://www.schedulethreads.com/tools/twitter-x-card-validator)
- [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/)
- Nuxt DevTools > Open Graph
- Open any page in the browser and inspect the `<meta property="og:image">` tag
  to see the actual generated URL

### Sitemap and robots.txt

Validate with the
[Nuxt SEO Sitemap Validation Tool](https://nuxtseo.com/tools/xml-sitemap-validator).

Sitemap:

- <http://localhost:3000/sitemap.xml> (dev)
- <https://www.alberta-hiking-resources.org/sitemap.xml> (prod)

robots:

- <http://localhost:3000/robots.txt> (disallows indexing in development)
- <http://localhost:3000/robots.txt?mockProductionEnv> (allows indexing, for
  testing the production version of `robots.txt` in development)
- <https://www.alberta-hiking-resources.org/robots.txt> (prod)

### MCP tools

Call each after upgrading Nitro, Nuxt or `@nuxtjs/mcp-toolkit`, or changing
`server/`. They once failed at runtime while the build passed
([ADR-013](../architecture-decision-record.md#adr-013--build-the-server-with-nitro-v3-without-the-compatibility-layer)).
With `mise run dev` running:

```bash
mcp() {
  curl -s http://localhost:3000/mcp \
    -H 'content-type: application/json' \
    -H 'accept: application/json, text/event-stream' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":$1}"
  echo
}
mcp '{"name":"list-pages","arguments":{}}'                                       # every page
mcp '{"name":"get-page","arguments":{"path":"/getting-started/contributing"}}'   # its Markdown
```
