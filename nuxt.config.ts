import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import type { LLMsSection } from 'nuxt-llms'

const siteUrl = process.env.NUXT_PUBLIC_SITE_URL || 'https://www.alberta-hiking-resources.org'
const siteTitle = 'Alberta Hiking Resources'
const siteDescription = 'Find your way in the jungle of FB and Meetup groups. Hiking Partners. Information. Ideas.'

// The release the footer names, linking to /changelog. package.json carries no
// version (semantic-release only tags), so the latest tag is the source of
// truth. publish.yml checks out with full history and tags, and builds after
// release.yml has tagged the commit, so the deployed site names its own
// release. CI's shallow checkout has no tags, so `undefined` there is expected
// rather than an error, and the footer falls back to a plain "Changelog" label.
const siteVersion = (() => {
  try {
    return execFileSync('git', ['describe', '--tags', '--abbrev=0'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined
  } catch {
    return undefined
  }
})()

// The llms.txt and llms-full.txt sections, one per top-level folder of content/.
// @nuxt/content's llms hook emits only the documents some section's filters
// match, so a folder without a section is left out of both files entirely.
const llmsSections: LLMsSection[] = [
  {
    title: 'Getting Started',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/getting-started%' }
    ]
  },
  {
    title: 'Meetup Groups',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/meetup-groups%' }
    ]
  },
  {
    title: 'Hiking & Scrambling Beta',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/hiking-scrambling-beta%' }
    ]
  },
  {
    title: 'Weather & Trail Conditions',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/weather-trail-conditions%' }
    ]
  },
  {
    title: 'Accommodation',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/accommodation%' }
    ]
  },
  {
    title: 'Events',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/events%' }
    ]
  },
  {
    title: 'Outdoor Gear',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/outdoor-gear%' }
    ]
  },
  {
    title: 'Hike Organizers',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/hike-organizers%' }
    ]
  },
  {
    title: 'Frequently Asked Questions',
    contentCollection: 'docs',
    contentFilters: [
      { field: 'path', operator: 'LIKE', value: '/faq%' }
    ]
  }
]

// Fail every dev, build and typecheck when a content folder has no section,
// rather than silently publishing an llms.txt that leaves it out.
// The rule is in docs/guidelines/README.md › Publish every content section to llms.txt.
const unindexedFolders = readdirSync(new URL('content/', import.meta.url), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => `/${entry.name.replace(/^\d+\./, '')}%`)
  .filter(filter => !llmsSections.some(section => section.contentFilters?.some(({ value }) => value === filter)))
if (unindexedFolders.length) {
  throw new Error(`nuxt.config.ts: no llms section matches content folder(s) ${unindexedFolders.join(', ')}`)
}

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/image',
    '@nuxt/ui',
    '@nuxtjs/sitemap',
    '@nuxt/content', // must be after @nuxtjs/sitemap
    '@nuxtjs/robots',
    'nuxt-og-image',
    'nuxt-llms',
    'nuxt-agent-discovery',
    '@nuxtjs/mcp-toolkit',
    // Dev-only: exposes the running app's routes, components, and resolved
    // config to an AI assistant over MCP at /__mcp/sse. Excluded from the
    // prerendered production bundle. includeNuxtDocsMcp is disabled because it
    // injects nuxt.com/mcp as an `sse` server every dev run, but that endpoint
    // speaks Streamable HTTP — we register it as `http` in .mcp.json instead.
    ...(process.env.NODE_ENV !== 'production'
      ? [['nuxt-mcp-dev', { includeNuxtDocsMcp: false }] as [string, Record<string, unknown>]]
      : [])
  ],

  // @nuxt/devtools v4, a devDependency since Nuxt 4.7: a Nuxt entry in the Vite DevTools dock
  // (Shift+Option+D). docs/divergence-from-the-template.md › Other `nuxt.config.ts` tweaks.
  devtools: {
    enabled: true,

    // Turns on the DevTools Timeline tab, which records composable calls and
    // route changes. Dev-only and off by default; kept on because it helps
    // when debugging, and costs nothing in the built site.
    timeline: {
      enabled: true
    }
  },

  css: ['~/assets/css/main.css'],

  site: {
    url: siteUrl,
    name: siteTitle
  },
  content: {
    // `experimental.sqliteConnector` is deliberately unset: @nuxt/content picks the connector,
    // switching by itself in a WebContainer. Why, and why not `native`:
    // docs/setup-development-environment.md › StackBlitz (does not currently work).
    build: {
      markdown: {
        toc: {
          searchDepth: 1
        }
      }
    }
  },

  ui: {
    eslint: {
      // Classes styled in a component's own <style> block, which the linter
      // cannot see: StarsBg's (as in the template) and RegionMapSvg's map layers.
      ignore: [
        '^stars$', '^star-layer$', '^star$',
        '^region-map(-frame)?$', '^(sea|land|lake|over|regions|borders|towns|labels)$'
      ],
      rules: {
        'no-unknown-classes': 'error',
        'no-conflicting-classes': 'error',
        'no-palette-colors': 'error'
      }
    }
  },

  runtimeConfig: {
    // Keys within public are also exposed client-side
    public: {
      siteUrl: siteUrl,
      siteVersion: siteVersion
    }
  },

  experimental: {
    asyncContext: true,

    // Builds the server's route matcher once instead of once per request.
    // Safe because no code adds routes at runtime: with it on,
    // router.addRoute/removeRoute/clearRoutes throw, and a route has to come
    // from the `pages:extend` hook instead. Here it only shortens the
    // prerender, since the deployed site has no server.
    staticRoutes: true,

    // staticRoutes would turn this on, but the root catch-all page
    // ([...slug].vue) matches every path, so there is never a path to 404
    // early on; Nuxt disables it anyway and warns (NUXT_B4019). Off explicitly
    // to record that and silence the warning.
    early404: false
  },

  // Matches the upstream docs template. This opts into the Nuxt/Nitro defaults
  // as of that date rather than the 2024-07-11 ones the project was scaffolded
  // with; raise it deliberately alongside a build+prerender check, never
  // automatically, since it changes framework behaviour rather than a version.
  compatibilityDate: '2026-06-30',

  nitro: {
    prerender: {
      // Writes /foo.html rather than /foo/index.html. GitHub Pages serves the
      // former at /foo, the URL the sitemap, canonical links and every internal
      // link use; the latter makes /foo a 301 to /foo/. The template dropped
      // this (0462726) because it does not deploy to GitHub Pages. Nitro-only,
      // so it stays here rather than under the top-level `prerender`.
      autoSubfolderIndex: false
    }
  },

  vite: {
    build: {
      // Nuxt UI / Vue framework chunks exceed 500 kB and can't be easily split
      chunkSizeWarningLimit: 700
    },
    optimizeDeps: {
      // Only packages this app declares: with no `shamefullyHoist`, Vite cannot resolve an
      // undeclared one, and warns (NUXT_B7002). Why the devtools internals left:
      // docs/divergence-from-the-template.md › Other `nuxt.config.ts` tweaks.
      include: [
        '@vueuse/core'
      ]
    }
  },

  typescript: {
    // Type-checks in the dev server only, showing errors in the page's
    // problems badge and the DevTools Problems panel. Not at build time: CI
    // already runs `nuxt typecheck` separately (the lint-typecheck check), so `true`
    // would check twice.
    typeCheck: 'dev'
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },

  icon: {
    // @nuxt/icon defaults to `server` unless it detects `nuxt generate`, and
    // `nuxt build --preset github_pages` is not detected as one, so the client
    // would fetch unbundled icons from /api/_nuxt_icon, which a static GitHub
    // Pages host does not serve. The template dropped this line (30e0c06)
    // because it does not deploy statically.
    provider: 'iconify',

    // Bundle every icon in use rather than fetch it from api.iconify.design at render time,
    // scanning with the module's default globs:
    // docs/architecture-decision-record.md › ADR-002.
    clientBundle: {
      scan: true,

      // The default globs skip .ts: these are app.config.ts's icons that nothing scanned
      // pulls in (the Changelog links and the Contact Us link), as ADR-002 requires.
      // i-lucide-github and i-lucide-star are covered by a .vue file and by @nuxt/ui.
      icons: ['lucide:history', 'lucide:circle-dot']
    }
  },

  llms: {
    domain: siteUrl,
    title: siteTitle,
    description: siteDescription,
    full: {
      title: siteTitle,
      description: siteDescription
    },
    sections: llmsSections
  },

  // `name` is consumed by @nuxtjs/mcp-toolkit (the runtime MCP server). Note
  // nuxt-mcp-dev shares this same `mcp` configKey; its own options are passed
  // inline in the `modules` array above to avoid the shared-key type collision.
  mcp: {
    name: siteTitle
  },

  // The server builds with Nitro v3 because `nitro` is a dependency (Nuxt 4.7
  // reads package.json; there is no config switch), and without the Nitro v2
  // compatibility layer, so our own server code is written for Nitro v3 and
  // h3 v2 now rather than when Nuxt 6 removes the layer. Module code still gets
  // the layer whatever this says. See ADR-013 in
  // docs/architecture-decision-record.md.
  nitroLegacy: false,

  // Site is deployed as a fully prerendered static bundle to GitHub Pages,
  // so there is no runtime Nitro server to handle dynamic OG image generation.
  // zeroRuntime strips the runtime endpoint and silences the URL-signing warning.
  ogImage: {
    zeroRuntime: true
  },

  prerender: {
    routes: [
      '/'
    ],
    crawlLinks: true
  }
})
