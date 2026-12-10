# Infrastructure costs

What the service costs to run, and what it will cost as it grows. Every figure
here comes from the capacity measured on the production machine, not from a
vendor's claim — the method and the raw numbers are in
[Capacidade e dimensionamento](capacidade-e-dimensionamento.md).

---

## What is running today

| | Machine | vCPU · RAM | Monthly |
|---|---|---|---:|
| Production | Hostinger KVM 2 | 2 · 8 GB | **R$ 42,99** |
| Development | Raspberry Pi 5 | — | hardware already owned |

The development environment costs nothing per month: it runs on a Raspberry Pi
on the team's own network, reached over Tailscale. Only production is rented.

---

## From requests per second to the price of consumption

A machine price alone says nothing about whether the service is viable. What
matters is how much work that price buys. Measured on the production machine:

| On the same machine | By word | By meaning |
|---|---:|---:|
| Sustainable throughput | 9,0 searches/s | 1,8 searches/s |
| Consumption ceiling per month | 5,7 million | 1,1 million |
| Machine cost | R$ 42,99 | R$ 42,99 |
| **Cost per million searches** | **R$ 7,57** | **R$ 38,77** |

**The two kinds of search are not the same product.** Searching by word is five
times cheaper per search than searching by meaning, on the identical machine,
because searching by meaning turns the query into a vector and compares it
against the collection. Whatever the contract charges for, these two have to be
priced apart.

The monthly ceiling is the sustainable throughput applied to **8 hours a day
across 22 working days** — the hours the firm actually works, not 24×7. Billing
a law firm for midnight capacity it never uses would overstate the machine.

---

## The scaling ladder

The machine is not sized for the end state. It is replaced when the number of
users passes what the current one sustains:

| Step | Machine | vCPU · RAM | Monthly | Peak users | Covers until |
|---:|---|---|---:|---:|---|
| **1** | **HostGator VPS NVMe 4** | 2 · 4 GB | **R$ 30,39** | 88 | month 16 |
| 2 | Hostinger KVM 2 | 2 · 8 GB | R$ 42,99 | 105 | month 20 |
| 3 | HostGator VPS NVMe 8 | 4 · 8 GB | R$ 45,49 | 210 | month 41 |
| 4 | KingHost VPS 8GB | 6 · 8 GB | R$ 63,90 | 315 | month 62 |
| 5 | Hostinger KVM 8 | 8 · 32 GB | R$ 119,99 | 420 | month 83 |

**Peak users** is how many people may press "Search" within the same minute and
still be answered. It is the hard limit; normal use, where each person reads a
result before asking again, supports far more people than that.

Three things the ladder shows:

**Doubling the machine does not double the cost.** Step 3 holds twice the peak
of step 2 for R$ 2,50 more a month — four vCPU instead of two, at almost the
same price from a different provider. The jump that costs real money is step 5.

**More RAM alone buys nothing.** Step 1 and step 2 are both 2 vCPU; the extra
4 GB moves the peak from 88 to 105 and no further. Capacity scales with vCPU,
which is why the measured sweet spot for Postgres memory is 4 GB and there is no
measurable gain between 4 GB and 8 GB.

**Seven years of growth fits under R$ 120 a month.** At the modelled growth
rate, step 5 carries the service into its seventh year — month 83 — for less
than the price of three times the machine running today.

---

## The growth behind "covers until"

The months in the last column assume the service gains **five new users per
month, starting from five**. Each step is the last month in which that number
still fits under the machine's peak.

Change that assumption and every month in the column changes with it — the
machines, the prices and the peaks do not.

---

## What is paid out rather than consumed

Three operations are metered: `busca` (a search), `exportacao` (a scope export
to PDF) and `tese` (a thesis read by the model). The first two are machine time
and are already paid for by the monthly rent above.

**`tese` is the exception: it is money paid out**, per call, to the model
provider. It does not fit in the cost-per-million table, because it does not
compete for the machine's capacity — it competes for the budget.

What each account consumed in a period is read from `GET /usage?period=YYYY-MM`,
a manager-only route.

---

## What this does not cover yet

Three costs are not in the figures above, because they were never measured:

- **The domain**, charged yearly.
- **The model provider's API**, which backs the `tese` operation.
- **The Raspberry Pi**, if the hardware is to be written off rather than treated
  as already owned.

The rest of the delivery chain — GitHub Actions, the `ghcr.io` registry,
Tailscale and the TLS certificates — runs on free tiers at the current volume.
