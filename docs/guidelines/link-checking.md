# Link Checking

Why the link checker covers only `docs/` and the top-level documents, not
`content/`: `[tool.iglootools.links] paths` in `pyproject.toml` lists them, and
the generated `check-links.yml` passes them on. Read this before widening what
the link checker covers.

Do not check `content/` until its links stop being mostly third-party consumer
sites. At the start of 2027, of some 11,000 link instances in tracked Markdown,
about 100 are outside `content/`. Some 9,500 are on the generated trip report
pages, and belong to the blogs: a refresh of the index drops those a blog has
removed. The other 1,450 or so are per-trail links to weather, air-quality, map
and social sites. Checking them weekly would report on other people's websites,
not on this repository.

The measurements below were made before the trip report index existed, over the
759 link instances of the time, 693 of them in `content/`:

| | |
|---|---|
| 156 instances | meteoblue, AccuWeather and IQAir, which serve 403/429 to any non-interactive client even carrying a browser `User-Agent`. They are blocked, not slow, so no timeout or retry setting helps, and they would have to be excluded |
| 16 instances | trailforks, peakbagger, MEC, ExpertVoice, REI and nuxt.com, blocking the same way, one URL each |
| 6 instances | `localhost:3000` dev-server URLs in `docs/`, unreachable from CI by definition |
| the remainder | consumer sites whose URLs change on their own schedule |

Two measurements a re-evaluation should repeat:

- **Nothing was broken.** All 667 unique URLs of the time were probed, and every
  failure was re-probed serially with a browser `User-Agent`: zero 404s.
- **Checking in parallel caused failures.** Probing in parallel produced 73
  rate-limit failures; retried serially, 14 of them, including the only 404 in
  the whole run, came back with a 200. lychee checks in parallel by default, so
  it would report failures its own request rate causes.
