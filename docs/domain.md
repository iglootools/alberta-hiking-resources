# Domain

What the site models: its regions, the objectives in them, and how the trip
report index decides where an objective is. It is for anyone who curates the
index, adds a blog or a region, or wants to know why an objective is on a page.
How these rules are carried out is in [internals.md](internals.md), and how the
code is organised is in [architecture.md](architecture.md).

<!-- toc -->
**On this page**

- [The Problem Space](#the-problem-space)
- [The Model at a Glance](#the-model-at-a-glance)
- [Region](#region)
- [Source and Report](#source-and-report)
- [Objective](#objective)
  - [When two names are one objective](#when-two-names-are-one-objective)
  - [When one name is two mountains](#when-one-name-is-two-mountains)
- [Claim and Signal](#claim-and-signal)
- [Placement](#placement)
- [Scope](#scope)
- [Tick-List](#tick-list)
- [Avalanche Station](#avalanche-station)
- [Glossary](#glossary)
<!-- tocstop -->

## The Problem Space

Most of what is written about hiking and scrambling in the Canadian Rockies is
on personal blogs. Each blog has its own list, its own spelling of a summit and
its own idea of where one area ends and the next begins. Some say nothing of
the area at all. The site gathers their reports by objective, so that a reader
planning a trip finds every report of a peak in one place, beside the weather
and the places to sleep for the same area.

This shapes the whole model:

- **Names are all the blogs share**, and different mountains can have the same
  one, so the rules say when two names are one place
  ([Objective](#objective)).
- **Blogs disagree on where a peak is**, often because it stands on a boundary,
  so an objective can be in several regions, and says who puts it in each
  ([Claim and Signal](#claim-and-signal)).
- **Some reports state no place**, so the index works it out from other
  evidence, and marks what it worked out ([Placement](#placement)).
- **Blogs travel**, so some reports are about places the site does not cover
  ([Scope](#scope)).

## The Model at a Glance

```mermaid
erDiagram
    SOURCE ||--o{ REPORT : publishes
    REPORT }|--|{ OBJECTIVE : covers
    OBJECTIVE ||--o{ CLAIM : "is placed by"
    CLAIM }o--|| REGION : names
    CLAIM ||--|| SIGNAL : "rests on"
    REGION }o--o{ REGION : borders
    TICK-LIST }o--o{ OBJECTIVE : lists
    REGION ||--|{ PAGE : "has, one per section"
```

- A [region](#region) is one area of the site, with a page in each section.
- A [source](#source-and-report) is a blog or a channel, and a report is one
  trip it published.
- An [objective](#objective) is the summit, ridge or lake a report is about.
- A [claim](#claim-and-signal) puts an objective in a region, and its signal is
  the evidence for it.
- A [tick-list](#tick-list) is a published list of objectives, such as a
  guidebook's.

## Region

A region is an area that trips are filed under, such as Banff National Park or
Waterton. The regions follow how the blogs file their trips, not official
boundaries, so that most reports can be filed without guessing. Canmore is in
the Kananaskis region for that reason.

- The weather, accommodation and trip report sections use the same regions, and
  each region has a page in all three.
- Two regions **border** each other when one trip can straddle both. Which ones
  do is a written list, not a measurement.
- The **catch-all page** lists the objectives that nothing places. It is not a
  region, and has no weather or accommodation page.

## Source and Report

A **source** is a blog, or a video channel, that the index reads. A **report**
is one trip report, video or GPS trace that a source published.

- A report covers one objective or several: a traverse is listed under each of
  its summits.
- A source may file its reports under areas of its own. Each of those labels
  stands for one region, for somewhere the site does not cover, or for nothing,
  when it is too broad to be one region.

## Objective

An objective is one summit, ridge, lake or other goal of a trip, with every
report that covers it, from every source.

### When two names are one objective

Two names are the same objective only when they match exactly, once the
differences that carry no meaning are removed: capitals, accents, punctuation,
"Mt." for "Mount", an elevation, or the order of "Albert, Mount". Names that
are merely alike are never merged, because neighbouring peaks often have
nearly the same name. A person records the two spellings that are one place,
and the pairs that look alike and are not.

### When one name is two mountains

Some names belong to several mountains: there is a Mount Bishop in Kananaskis
and another on the North Shore. The regions the blogs state for a name tell
them apart:

- Regions that border each other are one mountain, which stands on the
  boundary.
- Regions that no border connects are different mountains.
- Regions that one blog files the name under are different mountains, even when
  they border each other, since no blog lists one summit twice.

Each mountain is then an objective of its own, under the same name, with its
own reports. Only what is stated places it: evidence about a shared name could
be about either.

## Claim and Signal

A **claim** says that an objective is in a region. Its **signal** is the
evidence behind it, and the page shows it under the objective. An objective is
listed in every region it has a claim for, so a reader browsing either side of
a boundary finds it.

A signal is **stated** when someone says where the objective is:

| Stated signal | What says so |
|---|---|
| Blog | the area a blog files the report under |
| Curated | a person who corrected the index |
| Tick-list | the region a tick-list gives |

It is **inferred** when the index works it out from other evidence:

| Inferred signal | What it rests on |
|---|---|
| Sub-range | the finer range a blog names, and where its other trips in that range are |
| Companion | where the other objectives of the same report are |
| Linked | where the reports that this one links to are |
| Trailhead | which objectives are near the trailhead the report gives |
| Named place | which objectives are near the place of that name on the map |

An inferred signal is **weak** when its evidence is thin or split, such as a
single linked report or a place between two regions.

## Placement

These rules decide which regions an objective is listed in:

1. A **curated** region replaces every other claim. It exists because the
   sources are wrong.
2. Otherwise every stated claim counts.
3. An inferred claim counts only for a region that is one of the stated ones or
   borders one. When nothing is stated, the strongest inferred claim takes that
   part. A region far from there is about another place of the same name.
4. A weak claim counts only when nothing else places the objective.
5. An objective with no claim left goes on the catch-all page.

Placement by inference is right about nine times in ten, so the page marks each
inferred region, and a person can correct it.

## Scope

The site covers the regions it lists and nothing else. A name is left out of
the index in three cases:

- a person recorded it as out of scope;
- a blog files it somewhere the site does not cover, and nothing stated puts it
  in a region. An inferred region does not bring it back: a peak in Utah that
  shares its name with one in Kananaskis is still in Utah;
- nothing places it, and its position is far from every region.

When an objective is in scope, a report that its blog files elsewhere is about
another place of the same name, and is left off it.

## Tick-List

A tick-list is a list of objectives that hikers work through. The index reads
Adam Laycock's lists of four: the scrambles of Alan Kane and of Andrew Nugara,
the hikes of *Don't Waste Your Time*, and the 11,000ers, the highest peaks of
the Rockies.

- It marks the objective with the list, and with the book's grade or, for an
  11,000er, the elevation.
- It gives a region, which is a stated claim.
- It adds no objective of its own: one that no source has a report of is not in
  the index.

## Avalanche Station

An avalanche station is an automated weather station on Avalanche Canada's
list. It belongs to the region whose shape on the region map holds it, and is
listed on that region's weather page. One outside every shape is listed
nowhere. The shapes are drawn from where the objectives are, so they show where
people go rather than an official boundary.

## Glossary

| Term | Definition |
|---|---|
| Avalanche station | an automated weather station that Avalanche Canada lists |
| Border | what two regions do when one trip can straddle both |
| Canonical name | a name without the differences that carry no meaning, by which reports are matched |
| Carried over | said of a source that refused the last refresh, and whose reports are kept from the one before |
| Catch-all page | the page of the objectives that nothing places |
| Claim | the statement that an objective is in a region |
| Companion | another objective covered by the same report |
| Curated | decided by a person, in place of what the sources say |
| Gazetteer | an official list of place names with their positions, Canadian or American |
| Inferred | worked out by the index from evidence that is not itself a region |
| Objective | a summit, ridge, lake or other goal of a trip, with every report of it |
| Out of scope | outside every region the site covers |
| Region | an area that trips are filed under, with a page in each section |
| Region map | the map of the regions on the three sections' index pages |
| Report | a trip report, video or GPS trace that a source published |
| Signal | the evidence behind a claim |
| Source | a blog or video channel that the index reads |
| Stated | said by a blog, a tick-list or a person, not worked out |
| Sub-range | a finer area a blog names, such as the Opal Range |
| Tick-list | a published list of objectives to complete |
| Weak | said of an inferred signal whose evidence is thin or split |
| Worksheet | what each refresh lists for a person to check and correct |
