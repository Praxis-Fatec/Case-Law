# Team process

This document is for whoever just joined. It describes the whole path of a
change: where the work comes from, how it is named, what has to pass before it
goes in, how the code reaches the server and who validates it afterwards.

Branch, commit and pull request names are in
[Contribution guide](contribution-guide.md). What the tests do and where they run
is in [Testing and continuous integration](testing-and-continuous-integration.md).
This document is the flow around both.

---

## The whole path, at once

```mermaid
flowchart TD
    A["Requirement<br/>RF or RNF"] --> B["User Story<br/>in Jira"]
    B --> C["Sub-tasks,<br/>estimated"]
    C --> D["Branch for the US,<br/>opened from dev"]
    D --> E["One commit<br/>per sub-task"]
    E --> F["Tests on the<br/>author's machine"]
    F --> G["Pull request<br/>into dev"]
    G --> H["CI: three fronts<br/>in parallel"]
    H --> I{Green?}
    I -->|No| E
    I -->|Yes| J["The author<br/>merges"]
    J --> K["Automatic deploy<br/>to dev"]
    K --> L["The implementer validates<br/>the feature"]
    L --> M["End of sprint:<br/>the team validates everything"]
    M --> N["Pull request from dev<br/>into producao"]
    N --> O["Automatic deploy<br/>to production"]
```

---

## 1. Where the work comes from

The chain is **requirement → US → sub-task → branch → commits → PR → tests →
released version**.

| Where | What is there |
|---|---|
| [`requirements.md`](requirements.md) | The catalogue. Each requirement has an ID (`RF18`, `RNF04`) and a way to verify it |
| Jira | The User Stories, with the requirement links and the acceptance criteria `CA01`, `CA02`… |
| [`sprints/`](sprints/) | Each sprint's backlog and the team's [DoR and DoD](sprints/Artefatos.md) |

Two rules when picking up work:

- **Check the assignee in Jira before you start.** Each US is assigned to one
  person.
- **One US per person, one branch per US.** The branch carries the code of the
  whole story, not of a single sub-task.

A US only enters the sprint after it meets the **Definition of Ready**:
requirement linked, testable acceptance criteria, estimated sub-tasks and a data
source actually verified rather than assumed. The list is in
[Artefatos](sprints/Artefatos.md).

---

## 2. Before creating the branch

Read the [Contribution guide](contribution-guide.md). It is what defines the
names, and the wrong name is not only cosmetic: the `RF`/`RNF` IDs written in a
commit, an issue or a pull request turn into a link straight to the right section
of the catalogue.

| What | Format | Example |
|---|---|---|
| Branch | `type/TASK-REQUIREMENT-description` | `feat/SCRUM-244-RF18-concentration-endpoint` |
| Commit | `type(TASK): description [REQUIREMENT]` | `feat(SCRUM-244): add concentration endpoint [RF18]` |
| Pull request | `[TASK][REQUIREMENT] Description` | `[SCRUM-244][RF18] Add concentration endpoint` |

Branch, commit and the whole body of the pull request are written **in English**,
field labels included.

---

## 3. Implementing

- The branch is opened from `dev` and returns to `dev` through a pull request.
- **One commit per sub-task.** Each commit holds one coherent change and names
  the requirement it actually affects.
- Never push straight to `dev`, `producao` or `main`.

---

## 4. Testing on your own machine

This is the **first pass**: fast and partial, deliberately. You run the test file
for the part you touched, see the result in seconds and fix it on the spot. It
guarantees nothing — it uses your database, your dependencies and only the piece
you touched.

A test that depends on a real database, on an external API or on several modules
wired together is an **integration test**, not a unit test. The classification
follows the test's real boundary, and one file may hold both kinds.

The test database is dedicated, **never** the development or the production one:

| Variable | Database |
|---|---|
| `TEST_DATABASE_URL` | `caselaw_test` |
| `PIPELINE_TEST_DATABASE_URL` | `pipeline_test` |

A required scenario must not stay skipped. If a test shows up as `skipped`, find
out why before opening the pull request.

The detail of each front is in
[Testing and continuous integration](testing-and-continuous-integration.md).

---

## 5. Opening the pull request

Your branch's pull request goes into `dev`, and the body records the evidence:

- Links to the Jira task, to the US and to the requirements affected.
- The units chosen, their classification, and the acceptance criteria mapped to
  the scenarios and the tests.
- The paths of the implementation and of the tests, and how the unit was
  isolated.
- Exact commands, working directory, the commit tested and the **actual
  result** — failures and skipped cases included.
- Links to the CI run for the current changes.

Local results and CI results are identified separately. If you push more code
afterwards, the evidence is updated.

---

## 6. The merge gate

CI runs **on every pull request opened, on every new push to an open pull
request**, and on merges into `dev`, `producao` and `main`. Pushing a new commit
cancels the previous run on the same branch.

Three fronts run in parallel, nine steps in all:

| Front | Steps |
|---|---|
| Backend | lint, formatting, types, tests — brings up a fresh PostgreSQL and installs the PDF renderer |
| Pipeline | tests — brings up a database of its own, separate from the backend's |
| Frontend | lint, formatting, types, tests |

**A green CI is the condition of the merge.** With the three fronts green,
whoever opened the pull request checks the evidence and **merges it**. There is
no approval from another developer: the criteria and the evidence are the
responsibility of whoever opened it.

A missing, pending, failed or cancelled check blocks the merge. A failure or a
conflict introduced by the pull request is fixed in that same pull request, with
the tests and CI running again. An infrastructure failure, or one that was
already there, is identified and escalated — but the required checks still have
to pass.

---

## 7. Where the code travels

| Branch | What it is |
|---|---|
| `dev` | what is integrated and published to the development environment |
| `producao` | what is published to production |
| `main` | the project as it is presented: published documentation and delivered code |

A workflow guards the two protected branches: **a pull request into `main` or
`producao` is only accepted from `dev`**. The one exception is a `docs/` branch,
which may open one into `main` — never into `producao`, which is what is live.

That is why documentation is born on a branch of its own and enters through
`main`. And **after that merge, bring `main` back into `dev` on the same
occasion** — without it the two drift apart, and the next change to the same file
is born in conflict.

---

## 8. The automatic deploy

Nobody types anything to publish. The deploy workflows **do not listen to the
push**: they listen for CI to finish successfully on the right branch.

```
merge into dev       ──► CI passes ──► Deploy — dev        ──► Raspberry
merge into producao  ──► CI passes ──► Deploy — producao   ──► VPS
```

What the deploy does, in order:

1. Checks out the commit **the tests passed on**, not the head of the branch.
2. Builds the backend and frontend images and pushes them to `ghcr.io`.
3. Joins the project's tailnet — the servers keep no port open to the internet.
4. Sends the `docker-compose.yml`, the `release.sh` and the SQL scripts over
   `scp`.
5. Runs `release.sh` on the server: `docker compose pull`, `up -d`, and then asks
   `/health` and the interface whether they answered.
6. The health check tries **30 times, every 2 seconds — 60 seconds in all**. If
   nothing answers, the job fails and prints the container status and the last 50
   log lines.

If CI fails, **nothing is published** and the previous version stays up. The
production release runs as a separate job, on the GitHub `producao` environment —
that is where a manual approval would be required, if the team wants one.

| Environment | Where it runs | Address |
|---|---|---|
| Development | Raspberry Pi, behind the tailnet | `dev.jurisfonte.pedrohenribeiro.com`, password protected |
| Production | VPS | `jurisfonte.pedrohenribeiro.com` |

Only the VPS's nginx faces the internet; it is what reaches the Raspberry over
Tailscale. The detail is in [`infra/nginx/`](../infra/nginx/README.md).

---

## 9. Functional validation

A passing test proves the code works. It does not prove it does the right thing.
That is why two gates exist after the deploy, and **neither is replaced by a
green CI**:

**1. After the deploy to `dev` — the implementer.** Validates their own feature
against the acceptance criteria, in the published environment. Until then the
feature is not considered ready for the sprint delivery.

**2. At the end of the sprint — every developer.** The team validates everything
delivered in the sprint, on `dev`. It is mandatory before promoting to
`producao`, and it does not replace the implementer's validation.

Each validation records the participants, the environment, the deployed revision,
the scenarios, the expected and observed results, and the evidence. The record is
linked from the pull request, the Jira task or the release record.

A failed or incomplete validation blocks promotion to production.

---

## 10. When something breaks after the merge

A commit already integrated is not rewritten. The cycle is:

1. Open a **new correction pull request**, linked to the affected task or
   delivery.
2. Fix it and add or adjust the matching regression test.
3. Run the tests, update the evidence, and pass CI and the merge gate.
4. Merge, pass CI again and let the deploy republish.
5. The implementer revalidates the corrected feature in the published
   environment.
6. If the failure affects a delivery the team had already validated, that
   collective validation is repeated.

---

## 11. When a sub-task is done

The full **Definition of Done** is in [Artefatos](sprints/Artefatos.md). In
short: implemented and delivered through a pull request with CI green, with
automated tests covering the acceptance criteria, the test proven by breaking the
code on purpose, and no known critical bug open. A defect found outside the scope
becomes a card of its own, of type Bug, linked to the sub-task that caused it.

---

## 12. What does not run on GitHub

The collection load — the court APIs, `dlt` and the SQLMesh transformations — is
**not** part of CI or of the deploy. It runs in batch, by hand, from a
developer's machine, and writes to the database.

```
court APIs ──dlt──► raw ──SQLMesh──► treated ──► core
```

CI tests that pipeline's code; it does not execute the load. Turning this into a
service that runs on its own is open work, tracked in Jira.

---

## 13. Who does what

| Activity | Responsible |
|---|---|
| Define units, acceptance criteria and scenarios | The development team |
| Implement, run the local tests and record the evidence in the PR | Whoever opened the PR |
| Check criteria, isolation and readiness to merge | Whoever opened the PR |
| Merge | Whoever opened the PR |
| Run the automated checks | CI |
| Validate the feature after the deploy to `dev` | The implementer |
| Validate everything from the sprint before production | Every developer |
| Resolve a failure found after the merge, through a new PR | The implementer |

---

## On the first day, the short path

1. Open Jira and check which US is assigned to you.
2. Read its requirements in [`requirements.md`](requirements.md) and the
   acceptance criteria in the story itself.
3. Read the [Contribution guide](contribution-guide.md) **before** creating the
   branch.
4. Create the branch from `dev`, implement, one commit per sub-task.
5. Run the tests for the part you touched.
6. Open the pull request into `dev` with the evidence.
7. Wait for CI. Green, and you merge it yourself.
8. The deploy happens on its own. Open the development environment and validate
   your feature.
