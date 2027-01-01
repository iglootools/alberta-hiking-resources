# Releasing and Publishing

The site is deployed to [GitHub Pages](https://nuxt.com/deploy/github-pages) via
an automated release pipeline.

<!-- toc -->
**On this page**

- [Release flow](#release-flow)
- [GitHub configuration](#github-configuration)
- [Running them by hand](#running-them-by-hand)
- [Further reading](#further-reading)
<!-- tocstop -->

## Release flow

A release is **started by hand**, and everything after that is automatic
([continuous-integration.md](continuous-integration.md#workflows) lists what
each workflow runs):

1. [`release.yml`](../.github/workflows/release.yml) is dispatched manually
   (`gh workflow run release.yml`). It runs
   [semantic-release](https://github.com/semantic-release/semantic-release),
   configured in [.releaserc.json](../.releaserc.json) with
   `branches: ["main"]`, which analyses the commits and creates a version tag.
2. [`publish.yml`](../.github/workflows/publish.yml) then runs
   `pnpm build:pages` (`nuxt build --preset github_pages`) in its `build`
   job, which uploads the result, and its `deploy` job deploys it to GitHub
   Pages. If only `deploy` fails, retry it with **Re-run failed jobs**
   (`gh run rerun <run-id> --failed`): re-running the whole run uploads a
   second artifact, and `deploy-pages` refuses a run that has two.

**`release.yml` deliberately has no `push` trigger**, so merging to `main` does
*not* cut a release on its own: it runs only when dispatched. Add
`push: branches: [main]` under its `on:` to make releases automatic.

What links step 1 to step 2 is worth knowing, because the obvious reading is
wrong. `publish.yml` does listen for `push: tags: ['v*']`, but a tag created by
a workflow using `GITHUB_TOKEN` does not trigger other workflows — so that path
never fires for an automated release. The one that actually fires is
`workflow_run` on **release** completing. The tag trigger is what covers a tag
pushed by hand.

## GitHub configuration

GitHub Pages has to be the deployment target for `publish.yml` to deploy
anywhere: its source must be **GitHub Actions**. That setting, and every other
repository setting this project depends on, is recorded with the commands that
apply and verify it under
[continuous-integration.md › GitHub Config](continuous-integration.md#github-config).

The `github-pages` environment accepts deployments only from named branches,
`main` among them, and from no tag. That is what makes a `publish.yml` run
dispatched with `--ref <tag>` fail rather than deploy, as
[Running them by hand](#running-them-by-hand) relies on. GitHub creates the
environment on the first Pages deployment; the policy is set on it:

```bash
gh api --method PUT repos/iglootools/alberta-hiking-resources/environments/github-pages --input - <<'JSON'
{ "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
JSON
gh api --method POST repos/iglootools/alberta-hiking-resources/environments/github-pages/deployment-branch-policies \
  -f name=main -f type=branch
gh api repos/iglootools/alberta-hiking-resources/environments/github-pages/deployment-branch-policies \
  -q '[.branch_policies[] | .name]'
# expect: ["gh-pages","main"]
```

`gh-pages` is left from the old deploy, which pushed the site to a `gh-pages`
branch (see the comment in `publish.yml`). `main` is the one that matters, and
no `v*` tag may be added.

## Running them by hand

Preview the next version and its release notes first, tagging nothing:

```bash
gh workflow run release.yml -f dry-run=true
```

Cut a release (this is the normal path, per the flow above):

```bash
gh workflow run release.yml
gh run list --workflow release.yml
```

Both install the dependencies and run semantic-release, with `--dry-run` for the
preview. Outside CI, `mise run release` does the same, with a `GITHUB_TOKEN` in
the environment, but semantic-release only ever reports what it would release.

Re-deploy an existing tag without cutting a new release:

```bash
gh workflow run publish.yml -f tag=<tag>
gh run list --workflow publish.yml
```

Pass the tag as the `tag` input, not as `--ref <tag>`: the `github-pages`
environment accepts deployments only from `main`, so it refuses a run on a tag.

## Further reading

- Nuxt
  [deployment documentation](https://nuxt.com/docs/getting-started/deployment)
- Nuxt [GitHub Pages integration](https://nuxt.com/deploy/github-pages)
