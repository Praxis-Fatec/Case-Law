# JurisFonte • Contribution guide — Req Track

One standard for identifying code changes and tying them back to the
requirements. It applies to new branches, commits and pull requests.

The flow these names are used in — where the work comes from, who merges, what
happens afterwards — is in [Team process](team-process.md).

---

## 1. Branch

Format: `type/TASK-REQUIREMENT-description`

```
feat/SCRUM-244-RF18-concentration-endpoint
```

- Use the Jira task key; with no task, use the US key.
- A short description in English, lowercase and hyphen-separated.
- If the change touches several requirements, use the main one in the branch name
  and list all of them in the pull request.
- The source branch and the pull request's target follow the repository's
  integration flow, described in [Team process](team-process.md). This standard
  defines the naming.

### Documentation

Published documentation lives on `main`. A documentation change is therefore born
on a branch of its own and enters through a pull request into `main`.

```
Format, with a requirement:     docs/TASK-REQUIREMENT-description
Format, without one:            docs/TASK-NOREQ-description

docs/SCRUM-206-RNF10-update-setup-instructions
docs/SCRUM-206-NOREQ-sprint-3-retrospective
```

**Which key to use.** Always prefer the specific task or US when one exists: a
story's documentation is part of that story. Only when there is none — a text
correction, an outdated instruction, a new guide — use `SCRUM-206`, the Project
Development story, which holds defects, integrations, tests and documentation
without a story of their own.

Using `SCRUM-206` does not excuse describing what changed. Since the key repeats
across many changes, it is the branch description and the pull request title that
make each one identifiable.

**Which requirement to use.** The requirement the document is about. A text on
performance carries `RNF04`; the requirement catalogue and this guide carry
`RNF01`. Technical documentation almost always has a requirement: `RNF10` —
maintainability — covers "keeping the code tested, documented and organised", and
is the natural home of the README, the run instructions and the folder layout.

**When to use NOREQ.** Only when the document is not about the product: meeting
minutes, a retrospective, a sprint backlog, presentation material. `NOREQ`
declares that the absence was decided, not forgotten — it is what separates an
incomplete name from a deliberate one.

`NOREQ` is not a shortcut for skipping the search for a requirement. If the
document describes the system, it has one. The abbreviation also stays outside
the `RF`/`RNF` format on purpose: any text in that format becomes a link through
the repository's autolinks, and would point at an anchor that does not exist.

**What is not a documentation branch.** A document that is evidence of a story
travels with that story's code, in the same pull request: the note recording a
measurement, the data dictionary produced by the change, the design of what was
implemented. Separating them makes the evidence arrive before or after the thing
it proves.

**After the merge.** Since the change went straight into `main`, bring `main`
back into `dev` on the same occasion. Without it the two drift apart, and the
next change to the same file is born in conflict.

---

## 2. Commit

Format: `type(TASK): description [REQUIREMENT]`

```
feat(SCRUM-244): add concentration endpoint [RF18]
fix(SCRUM-244): preserve filters in concentration query [RF18]
test(SCRUM-244): cover concentration totals [RF18]
```

- A short description in English, saying what changed.
- Each commit holds one coherent change and names the requirement it actually
  affects.
- For several requirements: `[RF18,RF12]`. For quality, use the matching `RNF`
  ID.
- Do not invent IDs. If the work has no defined requirement, record where it came
  from and settle the link on the task before implementing.

---

## 3. Types of change

| Type | When to use it |
|---|---|
| `feat` | New functionality. |
| `fix` | Defect correction. |
| `test` | Adding or adjusting tests. |
| `docs` | Documentation. |
| `perf` | Performance improvement. |
| `refactor` | Reorganising code without changing the expected behaviour. |
| `chore` | Maintenance of tooling, dependencies or configuration. |

---

## 4. Pull request

Title: `[TASK][REQUIREMENT] Description`

```
[SCRUM-244][RF18] Add concentration endpoint
```

Description: replace the fields below with the change's links and information.

```
Traceability
- Task: link
- US: link
- Requirements: direct links

Change
- Summary of what was done.

Validation
- Criteria verified, tests and result.
- Evidence, environment and SHA tested.

Open items
- None, or an objective list.
```

The whole body of the pull request is written in English, field labels included.

Before merging or squashing, check that the final message keeps the task and the
requirements. Record the pull request and the integrated SHA in Jira.

---

## 5. Clickable requirements

The catalogue lives in [`requirements.md`](requirements.md), on `main`. Each
requirement has an anchor of its own, and writing `RF18` in a commit, an issue or
a pull request turns it into a link that opens the catalogue at the right
section.

### How it is configured

Two autolinks on the repository (**Settings → Autolink references**):

| Prefix | Target URL |
|---|---|
| `RF` | `https://github.com/Praxis-Fatec/Case-Law/blob/main/documentation/requirements.md#rf<num>` |
| `RNF` | `https://github.com/Praxis-Fatec/Case-Law/blob/main/documentation/requirements.md#rnf<num>` |

Tick **"Alphanumeric"**, not "Numeric": that is what preserves the leading zero,
so `RF06` points at `#rf06` and not at `#rf6`.

> **The target is lowercase, on purpose.** The prefix written in the commit stays
> uppercase (`RF06`); only the URL is lowercase. The reason is below, and it is
> not cosmetic: with `#RF06` the link opens the document and stops at the top.

### How the anchors are written in the catalogue

Each requirement is preceded by an anchor on a line of its own, in lowercase:

```markdown
<a id="rf06"></a>

### RF06 · Ordering by relevance or date
```

Two rules, both learned by breaking them:

**1. The anchor goes in lowercase.** GitHub rewrites every Markdown `id` to
`user-content-` plus the value **in lowercase**. Confirmed against GitHub's own
rendering API:

```
input:   <a id="RF06"></a>
output:  <a id="user-content-rf06"></a>
```

A URL fragment is case-sensitive. Since no emitted `id` will ever carry an
uppercase letter, `#RF06` matches nothing and the browser stays where it is — at
the top. `#rf06` matches, through the same mechanism that makes the clip link
beside each heading work.

**2. The anchor sits outside the heading, on a line of its own.** Inside the
heading, GitHub folds the anchor into the heading's own slug and the independent
anchor stops existing. On the published page, `### RF06 · ... <a id="RF06"></a>`
produced a single `id` — `user-content-rf06--ordering-by-relevance-or-date-` —
and no `rf06` at all. Outside the heading, the anchor becomes a paragraph and
survives.

### Checking

Two links must open at the section, not at the top:

- the one in the index at the start of the catalogue;
- the one generated by the autolink in a commit, an issue or a pull request.

To check the whole document without publishing it, render it through GitHub's API
and compare the emitted anchors with the links' targets:

```bash
python3 - <<'EOF'
import json, re, subprocess, pathlib
texto = pathlib.Path("documentation/requirements.md").read_text(encoding="utf-8")
r = subprocess.run(["curl","-sS","-X","POST","https://api.github.com/markdown",
                    "-H","Accept: application/vnd.github+json","-d","@-"],
                   input=json.dumps({"mode":"gfm","text":texto}),
                   capture_output=True, text=True)
ancoras = set(re.findall(r'id="user-content-(r?n?f\d+)"', r.stdout))
links    = set(re.findall(r'href="#(r?n?f\d+)"', r.stdout))
print(f"{len(ancoras)} anchors, {len(links)} links")
print("every link has an anchor:", links <= ancoras)
EOF
```

### What does not change

- On the branch the ID stays plain text: `feat/SCRUM-244-RF18-...` does not
  become a link.
- `NOREQ` stays outside the `RF`/`RNF` format on purpose, so the autolink does
  not turn it into a link to an anchor that does not exist.
- Clicking the SHA still opens the commit.
- The heading's direct link (the clip icon) is still valid, but it is long and
  changes if the heading changes. In a commit, an issue or a pull request, use
  the ID.

---

## 6. Traceability and completion

**The chain:** requirement → US → task → branch/commits → PR → tests → released
version.

- **US:** requirement links and acceptance criteria identified as `CA01`, `CA02`
  and so on inside the story.
- **Task:** parent US, requirement affected and implementation scope.
- **Completion:** pull request integrated by whoever opened it, criteria
  verified, evidence and SHA recorded in Jira; affected documentation updated.
- **Release:** record the version, the environment and the date when the feature
  is made available. Integrated code does not mean a released version.

A manual test records the steps, the result and the environment; an automated
test links its run. Identify the sample or the data version whenever it
influences the result.

**Existing history:** do not rename branches or rewrite shared commits just to
adopt this standard. Link the old records through their existing pull request and
SHA.
