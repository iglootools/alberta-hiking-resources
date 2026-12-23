# Project-Specific Guidelines

Where this project departs from the shared
[iglootools guidelines](https://github.com/iglootools/common/blob/main/guidelines/README.md),
and which of their sections do not apply. Read it before any change: it
overrides the shared guidelines where the two conflict. Departures that apply at
one place are comments there, as
[Documented Exceptions](https://github.com/iglootools/common/blob/main/guidelines/applying-the-guidelines.md#documented-exceptions)
describes, and are indexed below. The project's own rules come first. Decisions
about the stack are in the
[architecture decision record](../architecture-decision-record.md), and how far
the app follows its upstream template in
[divergence-from-the-template.md](../divergence-from-the-template.md).

<!-- toc -->
**On this page**

- [Area conventions](#area-conventions)
- [Out of scope](#out-of-scope)
- [Exceptions](#exceptions)
  - [Exempt replacement, pin and lock-file-maintenance updates from `minimumReleaseAge`](#exempt-replacement-pin-and-lock-file-maintenance-updates-from-minimumreleaseage)
  - [Tolerate StackBlitz's unlocked, unverified install while it cannot start](#tolerate-stackblitzs-unlocked-unverified-install-while-it-cannot-start)
  - [Install the dev container's mise unpinned, from its apt repository](#install-the-dev-containers-mise-unpinned-from-its-apt-repository)
- [Rules](#rules)
  - [Type every change to `content/` as `feat(content)` or `fix(content)`](#type-every-change-to-content-as-featcontent-or-fixcontent)
  - [Publish every content section to llms.txt](#publish-every-content-section-to-llmstxt)
- [Documentation](#documentation)
<!-- tocstop -->

## Area conventions

Read the linked document in full before changing files under these paths.

| Paths | Conventions |
|-------|-------------|
| `**/*.test.ts`, `scripts/trip-report-index/test/support.ts` — and adding a parameter a test needs to control | [testing.md](testing.md) — what the suite covers, what tests are built from, and what is checked by hand |

## Out of scope

This is not a Python project as
[python-tooling.md](https://github.com/iglootools/common/blob/main/guidelines/project-setup/python-tooling.md)
defines one: `pyproject.toml` only installs the iglootools command. The
Python-only guidelines do not apply. The ty-lsp plugin is enabled in
[.claude/settings.json](../../.claude/settings.json), as in every project, but
has no Python of the project's own to serve.

That leaves an assistant here with no language server for the app to resolve
symbols against. The `.mcp.json` servers ground answers about Nuxt and this
app's resolved config instead, as
[setup-development-environment.md](../setup-development-environment.md#ai-assistant-setup-mcp)
describes, until a Vue/TS LSP plugin becomes available at project scope.

## Exceptions

### Exempt replacement, pin and lock-file-maintenance updates from `minimumReleaseAge`

Overrides
[dependency-automation.md › Extend the shared Renovate presets](https://github.com/iglootools/common/blob/main/guidelines/project-setup/dependency-automation.md#extend-the-shared-renovate-presets):
[renovate.json](../../renovate.json) lifts the base preset's 14-day hold for
these updates.

**Why:** they carry no release timestamp. The base preset's
`minimumReleaseAgeBehaviour: "timestamp-optional"` is documented to let such
updates through, which would make the exemption redundant, but nobody has yet
seen on the Dependency Dashboard that it does for these three. Until then the
exemption keeps an undated update from waiting on a hold it can never satisfy.

**Retires when:** the preset alone is seen to suffice: remove the packageRule
and the `lockFileMaintenance` override, and check on the Dependency Dashboard
that the next lock-file maintenance update is not held for
`renovate/stability-days`. Restore them if it is.

### Tolerate StackBlitz's unlocked, unverified install while it cannot start

Overrides
[dependency-automation.md › Extend the shared Renovate presets](https://github.com/iglootools/common/blob/main/guidelines/project-setup/dependency-automation.md#extend-the-shared-renovate-presets)
and
[security.md › Pin every dependency to its content, and have CI assert the pin](https://github.com/iglootools/common/blob/main/guidelines/cross-cutting-concerns/security.md#pin-every-dependency-to-its-content-and-have-ci-assert-the-pin):
[.stackblitzrc](../../.stackblitzrc) opens two holes.

- It boots via npm, which cannot read `pnpm-lock.yaml`, so it resolves fresh
  from the `package.json` ranges on every boot and bypasses the base preset's
  14-day hold entirely.
- Its `npm_config_sqlite3_binary_host_mirror` has prebuild-install fetch the
  native `sqlite3` binding from `registry.npmmirror.com`, a third-party host
  the project does not control, with no checksum.

**Why:** the holes are tolerable only because nothing can start that way:
StackBlitz cannot run this project, as
[setup-development-environment.md](../setup-development-environment.md#stackblitz-does-not-currently-work)
records. The mirror stays because it is what gets the boot as far as it goes,
so that the day WebContainer allows native addons the project simply starts.

**Retires when:** StackBlitz becomes able to run the project. Close both holes
*before* anyone relies on it, not after: install from the lock, and fetch the
`sqlite3` binding from its own release or drop the mirror.

### Install the dev container's mise unpinned, from its apt repository

Overrides
[security.md › Pin every dependency to its content, and have CI assert the pin](https://github.com/iglootools/common/blob/main/guidelines/cross-cutting-concerns/security.md#pin-every-dependency-to-its-content-and-have-ci-assert-the-pin):
[.devcontainer/setup.sh](../../.devcontainer/setup.sh) installs whatever mise
release mise's apt repository carries when the container is built.

**Why:** that repository's index carries only the current release, so a pinned
`apt-get install mise=<version>` would fail the day the version is superseded,
and it is GPG-verified, unlike `curl | sh`. mise is not what is pinned but what
reads the pins: the tools come from `mise.toml` and `mise.lock` whichever mise
installs them. The full reasoning is in
[setup-development-environment.md](../setup-development-environment.md#what-the-dev-container-installs-and-why).

**Retires when:** mise itself needs a pin, such as a `mise.lock` format only
newer releases read. Download that release's binary instead and verify it
against its `SHASUMS256.txt`, as that section describes.

## Rules

### Type every change to `content/` as `feat(content)` or `fix(content)`

The pages under `content/` are the site, not documentation about the project,
so a commit that changes them is typed as a change to the product, as common's
[Type a change users read as `feat:` or `fix:`, never `docs:`](https://github.com/iglootools/common/blob/main/guidelines/coding/git.md#type-a-change-users-read-as-feat-or-fix-never-docs)
asks: `feat(content): ...` for new or refreshed content, `fix(content): ...`
for a correction. That holds for generated pages too. A trip report index or
avalanche station refresh is `feat(content): refresh the trip report index`,
not `chore:`. `docs:` stays for `docs/`, `CONTRIBUTING.md`, `AGENTS.md` and the
other files about the project.

**Why:** `.releaserc.json` uses semantic-release's default rules, which cut a
release only for `feat:`, `fix:` and `perf:`, and `publish.yml` deploys only a
release tag. A content change typed `docs:` or `chore:` merges to `main` but
never reaches the site, and the release workflow reports "no release" when it
is dispatched. The trip report index refreshes of 2026-11-26 were typed
`chore:` and waited on a later release.

**Checked by:** `lint-commits` (`docs-published`), which fails a `docs:` commit
that changes `content/**` (`published` in
[pyproject.toml](../../pyproject.toml)).

**Not checked:** a `chore:` or other type on a change to `content/` fails no
check, so a regenerated page relies on this rule.

### Publish every content section to llms.txt

Every top-level folder of `content/` has a section in `llmsSections` in
[nuxt.config.ts](../../nuxt.config.ts), with a `contentFilters` value of
`/<folder>%`, the folder's name without its numeric prefix. A change that adds a
content section adds its llms section too.

**Why:** the site publishes all of its content to agents through `llms.txt` and
`llms-full.txt`, and `@nuxt/content` emits only the documents some section's
filters match. A folder with no section is left out of both files, with no
warning. That is how every Accommodation page went missing.

**Checked by:** `lint-typecheck`, through the `unindexedFolders` check in
`nuxt.config.ts`, which throws
on every dev, build and typecheck when a folder has no matching section. It
compares filter values exactly, so a section that filters the folder some other
way, such as by a subpath or with another operator, does not satisfy it. Keep
the check whole rather than teaching it to skip a folder: content that should
stay out of `llms.txt` departs from this rule, and is recorded under
[Exceptions](#exceptions) like any other departure.

## Documentation

Each kind of change, and the documents it updates in the same pull request, as
common's
[Name which document each kind of change updates](https://github.com/iglootools/common/blob/main/guidelines/documentation/layout.md#name-which-document-each-kind-of-change-updates)
asks. Where a row restates a common rule, it links to it:

| Change | Update |
|---|---|
| A mise task added, renamed or removed | its `description`, which `mise tasks` lists; the entry points and families in [building-and-testing.md › Task reference](../building-and-testing.md#task-reference); a `ci-*` task also in [CI pipeline](../building-and-testing.md#ci-pipeline) |
| A workflow added or a trigger changed | the table in [continuous-integration.md › Workflows](../continuous-integration.md#workflows), and [releasing-and-publishing.md](../releasing-and-publishing.md) for `release.yml` and `publish.yml` |
| A repository setting the pipeline depends on | its apply and verify commands in [continuous-integration.md › GitHub Config](../continuous-integration.md#github-config), as [Record repository settings as commands in one place](https://github.com/iglootools/common/blob/main/guidelines/documentation/documents/continuous-integration.md#record-repository-settings-as-commands-in-one-place) requires |
| A trip report source adapter | its entries in [sources/catalog.ts](../../scripts/trip-report-index/sources/catalog.ts) and [sources/index.ts](../../scripts/trip-report-index/sources/index.ts), as [architecture.md › Where new code goes](../architecture.md#where-new-code-goes) lists, which the docs link to rather than count; a source that needs a credential is also an environment variable (below) |
| A top-level content folder | its llms section in [nuxt.config.ts](../../nuxt.config.ts), as [Publish every content section to llms.txt](#publish-every-content-section-to-llmstxt) requires |
| A region | all three sections at once, with the same id, title, icon and order, as [ADR-006](../architecture-decision-record.md#adr-006--one-region-taxonomy-across-trip-reports-weather-and-accommodation) requires: the trip report regions, the weather pages and the accommodation pages |
| An environment variable | the table in [setup-development-environment.md › Environment variables](../setup-development-environment.md#environment-variables), and [.env.example](../../.env.example) |
| An editor extension or a committed `.vscode/settings.json` key | both [.vscode/extensions.json](../../.vscode/extensions.json) and the dev container's list, and [setup-development-environment.md › VS Code](../setup-development-environment.md#vs-code) |
| A dependency hold, override or tolerated advisory | a comment beside it with its reason and the condition that retires it, as [Name the condition that retires it](https://github.com/iglootools/common/blob/main/guidelines/applying-the-guidelines.md#name-the-condition-that-retires-it) requires; see [pnpm-workspace.yaml](../../pnpm-workspace.yaml) and [renovate.json](../../renovate.json) |
| A departure from the shared guidelines | a comment where it applies, indexed under [Exceptions](#exceptions), as [Write each departure, and its reason, where a reader will hit it](https://github.com/iglootools/common/blob/main/guidelines/applying-the-guidelines.md#write-each-departure-and-its-reason-where-a-reader-will-hit-it) requires |
| An architectural decision | a new entry in [architecture-decision-record.md](../architecture-decision-record.md), as [Record architectural decisions in an append-only log](https://github.com/iglootools/common/blob/main/guidelines/documentation/documents/architecture-decision-record.md#record-architectural-decisions-in-an-append-only-log) requires |
| A change to anything the Nuxt UI Docs template provides | [divergence-from-the-template.md](../divergence-from-the-template.md) |
