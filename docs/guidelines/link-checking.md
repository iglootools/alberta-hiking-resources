# Link Checking

Why the link checker covers only `docs/` and the top-level documents, not
`content/`: `[tool.iglootools.links] paths` in `pyproject.toml` lists them, and
the generated `check-links.yml` passes them on. Read this before widening what
the link checker covers.

Do not check `content/` until its links stop being mostly third-party consumer
sites. Of 759 link instances in tracked markdown, 693 are in `content/`
(per-trail links to weather, air-quality, map and social sites), against 66 in
`docs/` and `README.md` combined. Checking them weekly would report on other
people's websites, not on this repository:

| | |
|---|---|
| 156 instances | meteoblue, AccuWeather and IQAir, which serve 403/429 to any non-interactive client even carrying a browser `User-Agent`. They are blocked, not slow, so no timeout or retry setting helps, and they would have to be excluded |
| 16 instances | trailforks, peakbagger, MEC, ExpertVoice, REI and nuxt.com, blocking the same way, one URL each |
| 6 instances | `localhost:3000` dev-server URLs in `docs/`, unreachable from CI by definition |
| the remainder | consumer sites whose URLs change on their own schedule |

Two measurements a re-evaluation should repeat:

- **Nothing is broken.** All 667 unique URLs in tracked markdown were probed,
  and every failure was re-probed serially with a browser `User-Agent`: zero
  404s.
- **Checking in parallel causes failures.** Probing in parallel produced 73
  rate-limit failures; retried serially, 14 of them, including the only 404 in
  the whole run, came back with a 200. lychee checks in parallel by default, so
  it would report failures its own request rate causes.
