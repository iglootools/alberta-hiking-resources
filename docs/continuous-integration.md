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
| `preflight.yml` | every push, which covers pull request branches | job `preflight`: `mise run ci-preflight` |
| `release.yml` | dispatched by hand | job `release`: semantic-release, which tags the next version and creates its GitHub release ([releasing-and-publishing.md](releasing-and-publishing.md#release-flow)) |
| `publish.yml` | `release.yml` completing, a pushed `v*` tag, dispatched by hand with a `tag` | job `build`: `mise run build-pages` on the release tag; job `deploy`: deploys it to GitHub Pages |
| `renovate-mise-lock.yml` | pushes to `renovate/**` branches | the shared `reusable-renovate-mise-lock.yml`, which regenerates `mise.lock` and `uv.lock` and pushes them |
| `uv-dependency-submission.yml` | pushes to `main` that change `uv.lock`, weekly, dispatched by hand | the shared `reusable-uv-dependency-submission.yml`, which submits `uv.lock` to the dependency graph so Dependabot raises alerts for it |

The `main` ruleset requires the `preflight` job to pass before a pull request
merges ([GitHub Config](#github-config)).

## GitHub Config

One-time repository settings, none of which live in the repo. Each is recorded
as the command that applies it and the command that verifies it, so it can be
re-applied rather than reconstructed from the UI.

- **Enable Dependabot security updates.** These are *repository settings*, and
  [.github/dependabot.yml](../.github/dependabot.yml) cannot switch them on —
  that file only shapes the resulting PRs and restricts Dependabot to the
  security half (`open-pull-requests-limit: 0`, because Renovate owns routine
  version updates and delays them 14 days; see
  [building-and-testing.md › Dependency management](building-and-testing.md#dependency-management)).
  A repo with the file committed and these settings off looks configured while
  watching nothing:

    ```bash
    gh api -X PUT repos/iglootools/alberta-hiking-resources/vulnerability-alerts
    gh api -X PUT repos/iglootools/alberta-hiking-resources/automated-security-fixes
    ```

  Both are required, and they are separate switches: `vulnerability-alerts` is
  what notices a vulnerable dependency, `automated-security-fixes` is what opens
  the fix PR. Alerts alone give a Security tab entry and no PR — the easy state
  to land in by accident, since alerts are the more discoverable of the two.

  Each `PUT` returns `204 No Content` and prints nothing, so verify rather than
  assume:

    ```bash
    gh api repos/iglootools/alberta-hiking-resources/vulnerability-alerts -i | head -1   # expect HTTP/2.0 204
    gh api repos/iglootools/alberta-hiking-resources/automated-security-fixes            # expect "enabled": true
    ```

  A `404` from the first is the disabled state, not a missing endpoint. Undo
  with the same two URLs and `-X DELETE`. Needs admin on the repository; the
  dependency graph is a prerequisite and is on by default for public
  repositories.

- **The organization's Renovate lock App secrets reach the repository.**
  [`renovate-mise-lock.yml`](../.github/workflows/renovate-mise-lock.yml) pushes
  the regenerated locks as the iglootools GitHub App, through the
  `RENOVATE_LOCK_APP_CLIENT_ID` and `RENOVATE_LOCK_APP_PRIVATE_KEY` organization
  secrets, so the preflight the push triggers starts without waiting for
  approval. Nothing is set in this repository: the
  [shared workflows guideline](https://github.com/iglootools/common/blob/main/guidelines/project-setup/shared-workflows.md#push-the-regenerated-lock-as-the-iglootools-github-app)
  covers the App and the secrets, which reach every public repository. Verify
  both the secrets and the App's installation:

    ```bash
    gh api repos/iglootools/alberta-hiking-resources/actions/organization-secrets -q '.secrets[].name'   # expect both names
    gh api orgs/iglootools/installations \
      -q '.installations[] | select(.app_slug == "iglootools-renovate-lock") | .repository_selection'
    # expect: all (needs the admin:org scope)
    ```

- **GitHub Pages builds from GitHub Actions** (Settings → Pages → Source), which
  is what lets [`publish.yml`](../.github/workflows/publish.yml) deploy the site
  — see [releasing-and-publishing.md](releasing-and-publishing.md). Create the
  Pages site with that source, or switch an existing one:

    ```bash
    gh api --method POST repos/iglootools/alberta-hiking-resources/pages -f build_type=workflow   # no Pages site yet
    gh api --method PUT repos/iglootools/alberta-hiking-resources/pages -f build_type=workflow    # existing site
    gh api repos/iglootools/alberta-hiking-resources/pages -q .build_type                         # expect workflow
    ```

- **The default workflow token is read-only, and Actions cannot approve pull
  requests**: the floor for a job that forgets its `permissions` block, and no
  workflow can approve its own pull request. Every job here declares its own
  permissions, so neither setting changes what a workflow can do:

    ```bash
    gh api --method PUT repos/iglootools/alberta-hiking-resources/actions/permissions/workflow \
      -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
    gh api repos/iglootools/alberta-hiking-resources/actions/permissions/workflow
    # expect: {"default_workflow_permissions":"read","can_approve_pull_request_reviews":false}
    ```

  An organization policy can override either: if the `GET` disagrees after the
  `PUT`, check `gh api orgs/iglootools/actions/permissions/workflow`.

- **The `github-pages` environment's branch policy** is release configuration,
  so it is in
  [releasing-and-publishing.md › GitHub configuration](releasing-and-publishing.md#github-configuration),
  as common's
  [Record repository settings as commands in one place](https://github.com/iglootools/common/blob/main/guidelines/documentation/layout.md#record-repository-settings-as-commands-in-one-place)
  places the publishing target's environments.

- **Renovate is installed and has run here**, as common's
  [Confirm Renovate has run, from the Dependency Dashboard](https://github.com/iglootools/common/blob/main/guidelines/project-setup/dependency-automation.md#confirm-renovate-has-run-from-the-dependency-dashboard)
  asks. The [Renovate app](https://github.com/apps/renovate) is installed on the
  organization for all repositories:

    ```bash
    gh api orgs/iglootools/installations \
      -q '.installations[] | select(.app_slug == "renovate") | .repository_selection'
    # expect: all (needs the admin:org scope)
    gh issue list -R iglootools/alberta-hiking-resources --author app/renovate \
      --search 'Dependency Dashboard in:title' --state open
    # expect: one open "Dependency Dashboard" issue
    ```

- **The dependency graph is on.** A public repository has it on and cannot turn
  it off
  ([Turn on the dependency graph, alerts and security updates](https://github.com/iglootools/common/blob/main/guidelines/project-setup/dependency-automation.md#turn-on-the-dependency-graph-alerts-and-security-updates));
  [`uv-dependency-submission.yml`](../.github/workflows/uv-dependency-submission.yml)
  submits `uv.lock` to it. To check:

    ```bash
    gh api repos/iglootools/alberta-hiking-resources/dependency-graph/sbom -q .sbom.name
    # expect a name rather than a 404 or 403
    ```

- **Private vulnerability reporting is on**, so the channel the organization's
  [security policy](https://github.com/iglootools/.github/blob/main/SECURITY.md)
  points reporters at actually exists. It is off by default:

    ```bash
    gh api --method PUT repos/iglootools/alberta-hiking-resources/private-vulnerability-reporting
    gh api repos/iglootools/alberta-hiking-resources/private-vulnerability-reporting -q .enabled   # expect true
    ```

- **Protect `main` and the release tags with rulesets.** Configured as the
  shared
  [repository conventions](https://github.com/iglootools/common/blob/main/guidelines/project-setup/repository.md#protect-the-default-branch-and-release-tags)
  describe: `main` cannot be deleted or force-pushed, changes go through a pull
  request merged with a merge commit, and the `preflight` check must pass first;
  `v*` tags cannot be deleted or moved, so a published version keeps pointing at
  the commit it was built from.

  ```bash
  gh api --method POST repos/iglootools/alberta-hiking-resources/rulesets --input - <<'JSON'
  {
    "name": "main",
    "target": "branch",
    "enforcement": "active",
    "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
    "rules": [
      { "type": "deletion" },
      { "type": "non_fast_forward" },
      { "type": "pull_request", "parameters": {
          "required_approving_review_count": 0,
          "dismiss_stale_reviews_on_push": false,
          "require_code_owner_review": false,
          "require_last_push_approval": false,
          "required_review_thread_resolution": false,
          "allowed_merge_methods": ["merge"] } },
      { "type": "required_status_checks", "parameters": {
          "strict_required_status_checks_policy": false,
          "do_not_enforce_on_create": false,
          "required_status_checks": [{ "context": "preflight", "integration_id": 15368 }] } }
    ]
  }
  JSON

  gh api --method POST repos/iglootools/alberta-hiking-resources/rulesets --input - <<'JSON'
  {
    "name": "release tags",
    "target": "tag",
    "enforcement": "active",
    "conditions": { "ref_name": { "include": ["refs/tags/v*"], "exclude": [] } },
    "rules": [{ "type": "deletion" }, { "type": "update" }]
  }
  JSON
  ```

  To change an existing ruleset, `PUT` the same payload to
  `repos/iglootools/alberta-hiking-resources/rulesets/<id>` (ids from
  `gh api repos/iglootools/alberta-hiking-resources/rulesets`). Verify what
  GitHub actually enforces — an `active` ruleset with an empty `include` list
  protects nothing and looks enabled all the same:

  ```bash
  gh api repos/iglootools/alberta-hiking-resources/rules/branches/main -q '[.[].type]'
  # expect: ["deletion","non_fast_forward","pull_request","required_status_checks"]
  ```

  The tag ruleset has no equivalent endpoint, so read its `include` back
  instead:

  ```bash
  id=$(gh api repos/iglootools/alberta-hiking-resources/rulesets -q '.[] | select(.name == "release tags") | .id')
  gh api "repos/iglootools/alberta-hiking-resources/rulesets/$id" -q .conditions.ref_name.include
  # expect: ["refs/tags/v*"]
  ```

  `preflight` (the job in `preflight.yml` that runs `ci-preflight`) must keep
  reporting on every pull request. It runs on every push (the `push` trigger in
  `preflight.yml`), which covers pull request branches; a `paths` or `branches`
  filter added there would leave the pull requests it skips unmergeable.
