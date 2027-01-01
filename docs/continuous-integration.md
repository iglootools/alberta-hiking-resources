# Continuous Integration

The workflows that run on this repository, and the GitHub settings they and its
merges depend on.

<!-- toc -->
**On this page**

- [Workflows](#workflows)
- [GitHub Config](#github-config)
<!-- tocstop -->

## Workflows

Each workflow in `.github/workflows/` says what it does in its header.

| Workflow | Runs on | What it runs |
|---|---|---|
| `preflight.yml` | every push, which covers pull request branches | job `preflight`: `iglootools repo checks preflight` |
| `release.yml` | dispatched by hand | job `release`: semantic-release, which tags the next version and creates its GitHub release ([releasing-and-publishing.md](releasing-and-publishing.md#release-flow)) |
| `publish.yml` | `release.yml` completing, a pushed `v*` tag, dispatched by hand with a `tag` | job `build`: `pnpm build:pages` on the release tag; job `deploy`: deploys it to GitHub Pages |
| `renovate-mise-lock.yml` | pushes to `renovate/**` branches | the shared `reusable-renovate-mise-lock.yml`, which regenerates `mise.lock` and `uv.lock` and pushes them |
| `uv-dependency-submission.yml` | pushes to `main` that change `uv.lock`, weekly, dispatched by hand | the shared `reusable-uv-dependency-submission.yml`, which submits `uv.lock` to the dependency graph so Dependabot raises alerts for it |
| `check-links.yml` | weekly, dispatched by hand | the shared `reusable-check-links.yml` over `docs/` and the top-level documents, which keeps one issue open listing the broken links ([why not `content/`](guidelines/link-checking.md)) |

All but `renovate-mise-lock.yml` can also be started by hand
(`workflow_dispatch`) or through the API (`repository_dispatch`). A
`repository_dispatch` of `release.yml` always releases: only a run dispatched by
hand can be a dry run.

The `main` ruleset requires the `preflight` job to pass before a pull request
merges ([GitHub Config](#github-config)).

## GitHub Config

The settings every iglootools repository shares, explained in
[repository.md](https://github.com/iglootools/common/blob/main/guidelines/project-setup/repository.md#apply-the-shared-github-settings-with-iglootools):

```text
uv run --no-sync iglootools repo github-settings apply -n   # what differs
uv run --no-sync iglootools repo github-settings apply      # set it
```

The project's own:

- **GitHub Pages builds from GitHub Actions** (Settings → Pages → Source), which
  is what lets [`publish.yml`](../.github/workflows/publish.yml) deploy the site
  — see [releasing-and-publishing.md](releasing-and-publishing.md). Create the
  Pages site with that source, or switch an existing one:

    ```bash
    gh api --method POST repos/iglootools/alberta-hiking-resources/pages -f build_type=workflow   # no Pages site yet
    gh api --method PUT repos/iglootools/alberta-hiking-resources/pages -f build_type=workflow    # existing site
    gh api repos/iglootools/alberta-hiking-resources/pages -q .build_type                         # expect workflow
    ```

- **The `github-pages` environment's branch policy** is release configuration,
  so it is in
  [releasing-and-publishing.md › GitHub configuration](releasing-and-publishing.md#github-configuration).
