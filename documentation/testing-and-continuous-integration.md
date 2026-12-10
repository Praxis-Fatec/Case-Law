# Testing and continuous integration

The same tests run twice: on the machine of whoever writes the code, and again on
the server once the code is pushed. This document explains what the developer
does, what CI does, and why both exist.

---

## What the developer does

**1. Chooses what to test.** The Jira task records the unit chosen — a business
rule, a service, a utility or a screen component — and the acceptance criteria
the test has to verify.

**2. Writes the test isolating the unit.** Each scenario follows **Given, When,
Then**: the initial context, the action under test and the expected result. It
covers the normal path, the boundaries that matter and the error cases. A test
that depends on a real database or on several modules wired together is an
integration test, not a unit test.

**3. Runs it on their own machine.** Runs the file for the part they touched,
sees the result in seconds and fixes it on the spot.

**4. Opens the pull request with the evidence.** Records the Jira task, the
scenarios covered, the paths of the test files, the exact commands run and the
actual result — failures and skipped cases included.

**5. Checks the evidence and merges.** With CI green, whoever opened the pull
request checks that the tests match the agreed criteria, that the unit is
isolated and that the evidence matches the code pushed — and merges it. There is
no approval from another developer. A test failure introduced by the pull request
is the responsibility of whoever opened it.

---

## The two passes

```mermaid
flowchart LR
    A["The developer<br/>writes the test"] --> B["Runs it on their<br/>own machine"]
    B --> C{Passed?}
    C -->|No| A
    C -->|Yes| D["Pushes to the<br/>repository"]
    D --> E["CI runs everything<br/>again"]
    E --> F{Passed?}
    F -->|No| A
    F -->|Yes| G["Pull request<br/>green"]
    G --> H["The author checks<br/>the evidence"]
    H --> I["The author<br/>merges"]
    I --> J["Automatic deploy"]
```

### First pass: on the developer's machine

While writing, the developer runs the tests for the part they are changing. It is
a fast, partial pass: they run the test file that matters, see the result in
seconds and fix it on the spot.

That pass is **limited on purpose**. It uses their own database, the dependencies
they already have installed and only the part of the system they touched. It
exists to work fast, not to guarantee anything.

### Second pass: in CI

When the code is pushed, GitHub runs everything again — **from scratch, on a
clean machine**, with nothing that was installed on the developer's computer.

That is the pass that counts as a guarantee. It catches three things the first
one does not:

- **A dependency that only exists on the author's machine.** CI installs
  everything from the project's list. If one was never declared, it fails.
- **A test the developer did not run.** They ran their part; CI runs the whole
  system, and finds out whether the change broke something far away.
- **A database in a different state.** CI brings up an empty, fresh database on
  every run. A test that only passed because of old data on the developer's
  machine fails here.

---

## When CI runs

| Situation | Does CI run? |
|---|---|
| Opening a pull request | Yes |
| Pushing more code to an open pull request | Yes, again |
| Merging into `dev`, `producao` or `main` | Yes |

While CI has not finished, the pull request is marked as pending. If it fails,
the pull request is marked red and must not be merged.

---

## What CI runs

Three fronts run **in parallel**, and the nine steps all have to pass.

### Backend

| Step | What it checks |
|---|---|
| Lint | Code problems the analyser recognises |
| Formatting | Whether the code is in the project's standard format |
| Type check | Whether the declared types match actual use |
| Tests | 1,160 tests |

It brings up a fresh PostgreSQL for the tests, and installs the PDF renderer used
by the export.

### Pipeline

| Step | What it checks |
|---|---|
| Tests | 149 tests |

It brings up a database of its own too, separate from the backend's.

### Frontend

| Step | What it checks |
|---|---|
| Lint | Code problems |
| Formatting | Standard format |
| Type check | TypeScript types |
| Tests | 622 tests |

**Total: 1,931 tests.**

---

## After CI passes

A green CI **is the condition of the merge**. With the three fronts green,
whoever opened the pull request checks the evidence and merges it — there is no
approval from another developer.

A passing test proves the code works; it does not prove it does the right thing.
That is functional validation: after the deploy to `dev`, the implementer checks
the feature against the acceptance criteria, and at the end of the sprint the
whole team validates what was delivered before promoting it to `producao`.

When the code lands on `dev` or `producao`, the deploy **waits for CI to finish**
before it runs. Code that did not pass the tests never reaches the server.

---

## Why run twice

The first pass is for whoever writes: fast, partial, in the middle of the work.

The second is for the team: complete, clean and the same for everyone. It is what
holds up the phrase "it is tested" when the code goes to production.

Neither replaces the other. Whoever only runs locally finds the problem in CI,
after the pull request is already open. Whoever only trusts CI wastes time
waiting on the server for a mistake that would have shown up in ten seconds at
home.
