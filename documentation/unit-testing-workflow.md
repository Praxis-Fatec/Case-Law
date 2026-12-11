# Unit Testing Workflow

## 1. Scope

This standard defines how the development team plans, implements, executes and documents unit tests, and establishes the quality gates for merging into `dev`. It also defines the functional validation required after deployment to `dev` and before promotion to production.

Unit testing verifies isolated behavior. Functional validation verifies delivered functionality in the deployed application. Both are mandatory and must be recorded separately.

## 2. Units and test design

| Layer | Unit | Priority |
| --- | --- | --- |
| Backend | Classes or functions and their observable behavior | Business rules, services and utilities |
| Frontend | Individual UI components | Rendering, interactions and conditional states |

Unit tests must isolate external dependencies using controlled inputs, mocks, stubs or other test doubles as needed. Tests that require a real database, live API or interactions between connected application modules must be classified as integration tests. Classification must reflect each test's boundary; a test file or CI suite may contain multiple test types.

Scenarios must follow Behavior-Driven Development (BDD):

- **Given:** the initial context and inputs.
- **When:** the action performed on the unit.
- **Then:** the observable expected result.

A specific BDD framework or `.feature` file is not required. Tests must cover normal behavior, meaningful boundaries and relevant error or missing-data cases defined by the acceptance criteria.

## 3. Unit testing procedure

```mermaid
flowchart TD
    A["Sprint Planning: define units, criteria and BDD scenarios in Jira"]
    B["Author: implement behavior and isolated unit tests"]
    C["Run local tests and relevant regression checks"]
    D{"Tests pass and planned criteria covered?"}
    E["Open or update PR into dev with evidence"]
    F["Run CI; author verifies criteria and evidence"]
    G{"Criteria satisfied and required CI checks successful?"}
    H["Correct issues and update tests and evidence"]
    I["Ready for merge into dev"]
    A --> B --> C --> D
    D -->|No| H
    H --> B
    D -->|Yes| E --> F --> G
    G -->|No| H
    G -->|Yes| I
```

### 3.1. Sprint Planning — development team

The development team must record the following in the corresponding Jira task:

- Selected units, classification, dependencies and implementation owner.
- Testable acceptance criteria and associated Given / When / Then scenarios.
- Test scope, including relevant boundaries, error cases and exclusions.

Unit-level criteria must identify the behavior covered without implying coverage of the entire user story.

### 3.2. Implementation and local execution — PR author

The author must implement isolated tests that assert observable results and execute the focused tests and relevant regression checks locally using the project's testing tools.

The author must inspect failures and skipped tests, correct issues and rerun affected checks. Required scenarios must not be skipped. Database-dependent integration tests must use a dedicated test database, never development or production data.

### 3.3. Pull request evidence — PR author

The PR into `dev` must include:

- Jira task URL and applicable story and requirement links.
- Selected units, classification and acceptance criteria mapped to BDD scenarios and tests.
- Implementation and test paths, isolation strategy and test boundaries.
- Exact commands, working directory, tested commit and actual local results, including failures and skipped tests.
- CI check or run links for the current changes.
- Relevant logs or reproducible evidence, plus any coverage exclusions or limitations.

Local results and CI results must be identified separately. Evidence must be updated after changes that affect the tested behavior or results.

### 3.4. Merge gate — author and CI

Before merging into `dev`, the author must verify that:

- All acceptance criteria assigned to the unit-testing scope are satisfied.
- Tests are correctly classified and isolated.
- Required tests pass and evidence matches the current changes.
- All required CI checks have completed successfully for the current changes.

Missing, pending, failed or cancelled required checks block merge. New commits require fresh applicable CI checks and updated evidence.

**Independent approval by another developer is not required before merge into `dev`.** The author is responsible for validating the criteria and evidence. Peer review may be performed but is not a prerequisite for this gate.

Failures or conflicts introduced by the PR are the author's responsibility. Before merge, the author must correct them in the open PR, rerun tests and CI, and repeat the merge-gate verification. Infrastructure or pre-existing failures must be identified and escalated; required checks must still pass before merge.

## 4. Deployment and functional validation

Functional validation must use the successfully deployed revision in `dev`. Passing unit tests, successful CI, deployment completion and health checks do not replace functional validation.

```mermaid
flowchart TD
    A["Merge into dev after unit testing gate passes"]
    B["Pass required post-merge CI and deploy to dev"]
    C["Implementation owner validates feature in dev"]
    D{"Feature validation passes?"}
    E["At Sprint end: all developers validate all delivered functionality in dev"]
    F{"Sprint validation complete and no blocking failures?"}
    G["Eligible for promotion to production"]
    H["Post-merge failure: open a new correction PR"]
    I["Correct issue; run tests; update evidence; pass CI and author gate"]
    J["Merge correction; pass required post-merge CI; redeploy dev"]
    A --> B
    B -->|Successful deployment| C --> D
    B -->|Failure| H
    D -->|No| H
    D -->|Yes| E --> F
    F -->|No| H
    H --> I --> J
    J -->|Successful deployment| C
    J -->|Failure| H
    F -->|Yes| G
```

### 4.1. After deployment to dev — implementation owner

After each successful deployment of their changes to `dev`, the implementation owner must validate the implemented functionality against its acceptance criteria. This validation must occur before the functionality is considered ready for Sprint delivery.

### 4.2. End of Sprint — all developers

At the end of the Sprint, all developers must validate all functionality delivered during that Sprint in `dev`. This collective validation is mandatory before promotion to production and does not replace the implementation owner's post-deployment validation.

### 4.3. Validation evidence

Each functional validation record must identify the participants, environment, deployed revision, scenarios, expected and observed results, outcome and supporting evidence. Records must be linked from the relevant PR, Jira task or release record.

### 4.4. Failures after merge

Any failure identified after merge must follow this correction cycle:

1. Open a new correction PR linked to the affected task or delivery.
2. Correct the issue and add or update applicable regression tests.
3. Execute local tests, update evidence and pass all required CI checks and the author merge gate.
4. Merge the correction, pass required post-merge CI and redeploy to `dev`.
5. Have the implementation owner revalidate the corrected functionality and affected scenarios in the deployed revision.
6. Repeat affected collective validation when the failure impacts a Sprint delivery already validated by the team.

Failed or incomplete validation must be completed successfully before release. Blocking failures prevent promotion to production. Production promotion must follow the team's release procedure after both functional validation gates are satisfied.

## 5. Responsibilities

| Activity | Responsible |
| --- | --- |
| Define units, acceptance criteria and BDD scenarios | Development team |
| Implement tests, run local checks and record PR evidence | PR author |
| Verify criteria, isolation and merge readiness | PR author |
| Execute configured automated checks | CI |
| Validate functionality after deployment to dev | Implementation owner |
| Validate all Sprint functionality before production | All developers |
| Resolve post-merge failures through a new PR and revalidation | Implementation owner |
