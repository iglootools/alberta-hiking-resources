# Internals

How the two content scripts carry out the site's model, and why that way: what
they read and write, in what order, and what happens when something fails. It is
for anyone changing what the trip report indexer or the avalanche station script
does. What an objective, a claim or a region is, and the rules between them, are
in [domain.md](domain.md). Which module does what is in
[architecture.md](architecture.md), and how to run the scripts is in
[building-and-testing.md](building-and-testing.md#rebuilding-the-trip-report-index).

<!-- toc -->
**On this page**

- [Staying Whole When a Run Fails](#staying-whole-when-a-run-fails)
  - [How a run ends](#how-a-run-ends)
- [What It Persists](#what-it-persists)
  - [A region page](#a-region-page)
  - [The HTTP cache](#the-http-cache)
  - [The worksheet](#the-worksheet)
- [Processes](#processes)
  - [Building the trip report index](#building-the-trip-report-index)
  - [When a source refuses the run](#when-a-source-refuses-the-run)
  - [Placing an objective](#placing-an-objective)
  - [Drawing the region map](#drawing-the-region-map)
  - [Listing the avalanche stations](#listing-the-avalanche-stations)
- [External Commands](#external-commands)
<!-- tocstop -->

## Staying Whole When a Run Fails

Both scripts write into committed content, so a run that fails must not leave it
half changed:

- **Everything expected to fail runs before the first write**: the checks, every
  request, the placement and the map. A dry run does all of it too, so it shows
  the failure a real run would meet.
- **A real run carries out the plan a dry run prints.** What to change is
  decided once, as a list of steps, and a dry run stops there.
- **The pages are in git.** If a write itself fails, `git restore` brings back
  the last good run.

Neither script runs in CI or in the build. Their output is committed, so a blog
that is down delays a refresh and never breaks a deploy.

### How a run ends

The trip report index exits 0 on success, 1 when the run fails, and 2 for a
usage error, which includes a missing `YOUTUBE_API_KEY`. A failure the run
expects, such as a source that changed shape or a blog that does not answer,
prints what went wrong and how to fix it. Any other error is a bug in the
script, and stops the run with its stack trace.

Progress goes to standard error, a line per source read and per page written.
The summary, and a dry run's plan, go to standard output.

## What It Persists

```text
content/3.hiking-scrambling-beta/3.trip-reports/
├── 01.index.md                     written by hand, checked by each run
├── 02.kananaskis-canmore.md        one page per region, written whole
├── …
└── 22.unsorted.md                  the catch-all page
content/4.weather-trail-conditions/2.popular-locations/
└── *.md                            by hand, but for the avalanche stations block
app/assets/region-map.json          the region map, for the SVG renderer
public/region-map/regions.geojson   the same map, for MapLibre
trip-report-review.md               the worksheet, not committed

~/.cache/alberta-hiking-resources/
├── trip-report-index/              one file per URL read
└── avalanche-stations/
```

### A region page

An entry of a generated page holds the objective, the finer range, each report
under its source's name, the tick-lists, then the regions and their signals:

```markdown
- **Mount Birdwood** — [Steven Song](https://stevensong.com/canadian-rockies/kananaskis/mount-birdwood/), …
  - **Kananaskis Country and Canmore**: Steven Song; inferred from 12 of the 12 placed Andrew Nugara reports it links to; inferred from where the name is on the map
```

A later run reads two things back from these pages: the reports of a source that
refuses it ([below](#when-a-source-refuses-the-run)), and the names that were
already on the catch-all page. A change to the format must keep both readable.

Each page opens with a comment saying that it is generated. A run deletes a
page that no region produces any more only when it has that comment. A page
without it was written by hand, so the run fails instead, before it writes
anything.

### The HTTP cache

Each response is kept in a file named after a hash of its URL, without the API
key. It never expires: `--refresh` empties the folder, and is what a real
refresh uses. Otherwise only new URLs are requested, so working on a parser
costs the blogs nothing. `$XDG_CACHE_HOME` stands in for `~/.cache` when it is
set to an absolute path.

- A body is kept only once it is accepted, so an error page sent with a 200
  status is asked for again.
- A file is written beside its final name and then renamed, so an interrupted
  run leaves no half-written response.
- Live requests are at least 300 ms apart, and each may take 30 seconds.

#### Why the cache is outside the checkout

Under `node_modules/.cache`, a reinstall deleted it and each worktree started
without one, so thousands of pages were read from the blogs again.

### The worksheet

Every run, a dry run included, writes `trip-report-review.md` for the person who
curates. It lists:

- the sources carried over, if any;
- the objectives that are new on the catch-all page, then all of those on it;
- the objectives in more than one region, and the names split into several
  mountains;
- the objectives placed by inference alone, about one in ten of which is
  expected to be wrong;
- the names that may be duplicates: near misses, and names without their
  "Mount" or "Peak" beside the objective that has it;
- every name left out as out of scope, and why.

What to do with it is in
[building-and-testing.md](building-and-testing.md#after-a-run-work-through-the-worksheet).

## Processes

### Building the trip report index

1. **Read the credentials.** A missing `YOUTUBE_API_KEY` stops the run before
   the first request.
2. **Check the hand-written content.** The trip report index page must link
   every region and the catch-all page, and every region must have a weather and
   an accommodation page.
3. **Read the sources**, one after another, then the tick-lists and the
   Canadian and American gazetteers. A source that returns fewer reports than
   its minimum fails the run.
4. **Place the objectives** ([below](#placing-an-objective)).
5. **Draw the region map** ([below](#drawing-the-region-map)).
6. **Plan**: a page per region, the catch-all page, the generated pages to
   remove, then the map.
7. **Carry the plan out**, unless it is a dry run, then write the worksheet.

A full read is thousands of requests, and takes a while. Most are single
reports, read only because their source's list gives no region: Bob Spirko's and
Golden Scrambles' for a line naming the place, Andrew Nugara's for his links to
other reports, On-Top's for the trailhead.

#### Why a source has a minimum

A redesigned blog usually still answers, and its parser then finds a few reports
instead of hundreds. Without the minimum, the run would empty that blog from
every page and succeed.

#### Why a missing key fails the run

Going on without it would rewrite every page without Annie Ouellet's videos, and
say nothing. A refresh that cannot read one source for want of a key is a broken
refresh, not a smaller one.

### When a source refuses the run

A source that answers 403 or 429 does not fail the run. Its reports are read
back from the committed pages, with their URL, title, objectives and the region
the source was credited with. What the pages do not hold is lost until the
source answers again: the links between its reports, its finer places, and
whatever it published since. An objective placed only from those can move.

The run still fails when the pages list no report of that source, and when the
source is Annie Ouellet's channel, since a 403 from the YouTube API means a bad
key or a spent quota. Any other failure, such as a timeout or a changed page,
fails the run as well: it may be a broken adapter, and carrying over would hide
it. The alternatives are in
[ADR-016](architecture-decision-record.md#adr-016--carry-a-refusing-source-over-from-the-committed-pages).

### Placing an objective

The reports are grouped by canonical name, after the curated corrections to a
report's objectives and to a name's spelling. The index is then built twice:

1. **The first build uses only what is stated.** Its objectives with a region
   are the fixed points for what follows.
2. **Inference votes among those fixed points**, for each kind of evidence, and
   turns each result into a claim.
3. **The second build uses both**, and applies the rules of
   [domain.md › Placement](domain.md#placement).

Each kind of evidence is a vote, and the region's share of it decides:

| Signal | Who votes | Infers a region | Weak |
|---|---|---|---|
| Sub-range | the placed objectives in the same range | the region with the most | never |
| Companion | the other placed objectives of the report | 80% or more | 25% or more |
| Linked | the placed reports it links to | 80% or more, of at least two | 25% or more |
| Trailhead, named place | the five nearest placed objectives, nearer ones counting more | 80% or more, the nearest within 25 km | 25% or more, the nearest within 30 km |

- A position more than 50 km from every placed objective is outside the site's
  regions. The name is left out if nothing else places it.
- A report placed by its links can vote for the ones that link to it, for up to
  three rounds. A weak result is never passed on.
- Only an objective with a single stated region votes on positions and
  sub-ranges. One with two would count for both.
- When a name is split into several mountains, a report whose source states no
  region goes to the one in the curated region, if there is one, or else in the
  region stated by the most trusted blog.

The thresholds were measured on objectives the blogs do place: ADR-007 and
ADR-009 have the figures, and ADR-011 those of the split by borders.

#### Why it votes twice rather than in one pass

A vote needs to know where the neighbours are, and only the stated claims say so
without depending on another vote. Building from those first keeps one guess
from resting on another.

#### Why names are matched exactly

Neighbouring peaks have nearly the same names, so a fuzzy match would merge two
mountains, and nothing on the page would show it. An exact match fails the other
way: one peak listed twice, which the worksheet points out. See
[ADR-005](architecture-decision-record.md#adr-005--generate-the-by-objective-trip-report-index-into-markdown-and-match-objective-names-exactly).

### Drawing the region map

The same run draws the map that the three sections' index pages show:

1. Every placed objective the gazetteers can find becomes a point. One with no
   other of its region within 35 km is dropped, as it is most likely another
   place of the same name.
2. The map is cut into cells of about 5.5 km. The seven nearest points vote on
   each cell's region, nearer ones counting more. A cell with no point within
   30 km stays blank.
3. The land, lakes and borders come from three Natural Earth files, cached like
   every other response.
4. The result is written twice, once for each renderer.

The summary names every region drawn so small that it is hard to click. Why
there are two renderers is in
[ADR-010](architecture-decision-record.md#adr-010--trial-two-region-map-renderers-side-by-side-svg-by-default).

### Listing the avalanche stations

1. **Read Avalanche Canada's list**, in one request. Fewer than 100 stations
   fails the run.
2. **Place each station** in the region whose shape in
   `public/region-map/regions.geojson` holds it. About a third of the list is in
   none, as it reaches the Yukon and the Gaspésie, and is listed nowhere.
3. **Read every weather page** and replace what is between its
   `BEGIN AVALANCHE STATIONS` and `END AVALANCHE STATIONS` markers. A region
   without a station has no block.
4. **Write the pages that changed**, unless it is a dry run.

A page whose markers are broken fails the run before any page is written. Why
the block goes into pages written by hand is in
[ADR-015](architecture-decision-record.md#adr-015--write-the-avalanche-stations-into-the-weather-pages-between-markers).

#### Why it reads the map

The map already turns the regions into shapes. Boundaries drawn for this script
alone could disagree with it. The cost is that a station's region can change
when a trip report run redraws the map, so this script is run after one that
does.

## External Commands

None. Both scripts only make HTTP requests, with Node's own `fetch`.
