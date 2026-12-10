# Capacity and sizing

How much memory the server needs for each number of users, and how many users
each machine size holds. Measured on production on 22/11/2026.

**Machine measured:** 2 vCPU (AMD EPYC 9354P), 7.75 GB of RAM, a collection of
1,360,708 decisions in a 12 GB database.

**Acceptance criterion:** one minute per request.

What all of this costs is in [Infrastructure costs](infrastructure-costs.md).

---

## Summary

| Postgres RAM | Sustainable users | Requests/s | Average case | Worst case | Meets 1 min? |
|---|---:|---:|---:|---:|:---:|
| **8 GB** | 171 | 12.2 | 1.6 s | 8.0 s | Yes, 7.5× of headroom |
| **6 GB** | 173 | 12.3 | 1.8 s | 8.5 s | Yes, 7.1× |
| **4 GB** | **178** | **12.8** | **1.5 s** | **7.6 s** | Yes, 7.9× |
| **2 GB** | 151 | 10.8 | 2.0 s | 8.7 s | Yes, 6.9× |
| **1 GB** | 113 | 8.1 | 2.5 s | 11.4 s | Yes, 5.3× |
| **512 MB** | 110 | 7.9 | 2.7 s | 12.0 s | Yes, 5.0× |

**Sustainable users** assumes one search every 20 seconds per person, with the
server running at 70% of capacity. **Average case** is the response time with 20
searches in flight. **Worst case** is the p95 with 50 in flight.

### What the table says

**4 GB is the sweet spot.** It delivers the same capacity as 8 GB for half the
price. Between 4 GB and 8 GB there is no measurable gain.

**The cut is between 4 GB and 2 GB.** Above it the database finds 97% of what it
looks for in memory. Below it, less than half — and every read that misses goes
to disk.

| RAM | Cache hits |
|---|---:|
| 6 GB | 97.7% |
| 4 GB | 96.7% |
| 2 GB | 48.9% |
| 1 GB | 42.0% |
| 512 MB | 33.4% |

**Every level meets the one-minute criterion**, 512 MB included. The difference
between them is not whether they answer in time: it is how many users fit.

---

## The two kinds of search are not the same load

On the same machine, searching by meaning costs five times what searching by
word costs. It turns the query into a vector and compares it against the
collection; searching by word does not.

| On the same machine | By word | By meaning |
|---|---:|---:|
| Sustainable throughput | 9.0 searches/s | 1.8 searches/s |
| Consumption ceiling per month | 5.7 million | 1.1 million |

The monthly ceiling is that throughput applied to **8 hours a day across 22
working days** — the hours a law firm actually works, not 24×7.

Whatever the contract charges for, these two have to be sized and priced apart.
The money side of it is in [Infrastructure costs](infrastructure-costs.md).

---

## How many users each machine holds

Capacity scales with vCPU, not with memory. The first two rows are both 2 vCPU:
the extra 4 GB moves the peak from 88 to 105 and no further.

| vCPU · RAM | Peak users |
|---|---:|
| 2 · 4 GB | 88 |
| 2 · 8 GB | 105 |
| 4 · 8 GB | 210 |
| 6 · 8 GB | 315 |
| 8 · 32 GB | 420 |

**Peak users** is how many people may press "Search" within the same minute and
still be answered. Normal use — where each person reads a result before asking
again — supports far more people than that.

Which machine sits at each step, and what it costs, is in
[Infrastructure costs](infrastructure-costs.md).

---

## How the two tests were done

There were two different tests, answering different questions. Confusing one for
the other leads to wrong conclusions.

### Test 1 — Continuous load

**Question:** how much can the server process per second?

N connections ask for searches **without stopping**, for 30 seconds. The moment
a response arrives, another question goes out. There is no pause at all — this
is the server being pushed to its limit.

**Measures:** the processing ceiling, in requests per second. It is this number
that the count of how many users fit is derived from.

**It does not represent** real use: a real person reads the result before
searching again. That is why "20 simultaneous searches" in the tables **does not
mean 20 users** — it means 20 searches being processed at that instant, which
corresponds to far more people using the system normally.

For each memory level: Postgres restarted with the stated limit, three cache
warm-up passes, then 30 seconds of load at each concurrency level (1, 5, 10, 15,
20, 30, 40 and 50).

### Test 2 — Burst

**Question:** what happens if everybody clicks at the same time?

N requests are held at a barrier and released **at the same instant**. Each
person makes **one** search. The clock only stops when **the last one** gets its
response. Six rounds per level, so the median does not depend on luck.

**Measures:** how the system behaves at a peak, and from how many people on it
stops coping.

Two different clocks, worth telling apart:

| Measure | What it is |
|---|---|
| **Round time** | The group's clock: it starts when everybody clicks and only stops when the last one is served. |
| **Request p95** | The individual clock. 19 out of every 20 people waited less than this. |

With one person the two are the same number. With a hundred, the round is always
the time of the slowest in the group.

---

## Full measurements — continuous load

### 8 GB

| Simultaneous searches | Req/s | Average | p50 | p95 | Maximum |
|---:|---:|---:|---:|---:|---:|
| 1 | 6.7 | 149 ms | 112 ms | 333 ms | 471 ms |
| 5 | 13.1 | 381 ms | 271 ms | 927 ms | 1.4 s |
| 10 | 11.8 | 844 ms | 544 ms | 2.2 s | 4.5 s |
| 15 | 11.4 | 1.3 s | 777 ms | 4.3 s | 6.8 s |
| 20 | 12.5 | 1.6 s | 941 ms | 4.7 s | 8.0 s |
| 30 | 11.8 | 2.5 s | 1.9 s | 6.1 s | 7.9 s |
| 40 | 11.9 | 3.2 s | 2.8 s | 7.3 s | 10.2 s |
| 50 | 12.6 | 3.7 s | 3.6 s | 8.0 s | 10.2 s |

### 6 GB

| Simultaneous searches | Req/s | Average | p50 | p95 | Maximum |
|---:|---:|---:|---:|---:|---:|
| 1 | 7.3 | 137 ms | 110 ms | 295 ms | 325 ms |
| 5 | 14.4 | 345 ms | 261 ms | 805 ms | 998 ms |
| 10 | 14.2 | 699 ms | 485 ms | 1.8 s | 2.3 s |
| 15 | 10.0 | 1.5 s | 989 ms | 3.9 s | 5.9 s |
| 20 | 10.9 | 1.8 s | 1.2 s | 5.0 s | 8.5 s |
| 30 | 12.6 | 2.3 s | 1.6 s | 6.1 s | 8.3 s |
| 40 | 13.2 | 2.9 s | 2.5 s | 6.7 s | 9.1 s |
| 50 | 12.6 | 3.8 s | 3.5 s | 8.5 s | 12.4 s |

### 4 GB

| Simultaneous searches | Req/s | Average | p50 | p95 | Maximum |
|---:|---:|---:|---:|---:|---:|
| 1 | 5.1 | 196 ms | 111 ms | 349 ms | 5.8 s |
| 5 | 13.2 | 377 ms | 274 ms | 894 ms | 1.8 s |
| 10 | 12.8 | 777 ms | 501 ms | 2.0 s | 3.3 s |
| 15 | 12.8 | 1.2 s | 758 ms | 3.2 s | 4.9 s |
| 20 | 13.4 | 1.5 s | 910 ms | 4.2 s | 5.4 s |
| 30 | 13.0 | 2.3 s | 1.7 s | 6.2 s | 7.7 s |
| 40 | 11.9 | 3.2 s | 2.7 s | 7.5 s | 10.5 s |
| 50 | 12.7 | 3.7 s | 4.0 s | 7.6 s | 9.6 s |

### 2 GB

| Simultaneous searches | Req/s | Average | p50 | p95 | Maximum |
|---:|---:|---:|---:|---:|---:|
| 1 | 4.8 | 209 ms | 127 ms | 510 ms | 677 ms |
| 5 | 8.2 | 602 ms | 437 ms | 1.7 s | 2.0 s |
| 10 | 8.8 | 1.1 s | 760 ms | 3.1 s | 4.2 s |
| 15 | 9.3 | 1.6 s | 1.0 s | 4.9 s | 6.5 s |
| 20 | 10.0 | 2.0 s | 1.3 s | 6.1 s | 7.8 s |
| 30 | 10.9 | 2.7 s | 2.1 s | 6.8 s | 9.2 s |
| 40 | 11.2 | 3.4 s | 2.9 s | 8.1 s | 10.8 s |
| 50 | 11.1 | 4.2 s | 4.0 s | 8.7 s | 11.6 s |

### 1 GB

| Simultaneous searches | Req/s | Average | p50 | p95 | Maximum |
|---:|---:|---:|---:|---:|---:|
| 1 | 4.4 | 227 ms | 143 ms | 597 ms | 793 ms |
| 5 | 8.2 | 604 ms | 441 ms | 1.7 s | 2.2 s |
| 10 | 8.0 | 1.2 s | 862 ms | 3.6 s | 4.7 s |
| 15 | 8.1 | 1.8 s | 1.3 s | 5.4 s | 7.1 s |
| 20 | 7.7 | 2.5 s | 1.8 s | 7.6 s | 9.4 s |
| 30 | 7.7 | 3.7 s | 2.9 s | 10.5 s | 12.6 s |
| 40 | 8.3 | 4.5 s | 3.9 s | 9.7 s | 13.1 s |
| 50 | 8.6 | 5.4 s | 5.0 s | 11.4 s | 14.8 s |

### 512 MB

| Simultaneous searches | Req/s | Average | p50 | p95 | Maximum |
|---:|---:|---:|---:|---:|---:|
| 1 | 4.0 | 249 ms | 157 ms | 654 ms | 869 ms |
| 5 | 6.7 | 738 ms | 538 ms | 2.1 s | 2.6 s |
| 10 | 6.7 | 1.5 s | 1.0 s | 4.2 s | 5.4 s |
| 15 | 7.1 | 2.1 s | 1.5 s | 6.1 s | 7.9 s |
| 20 | 7.3 | 2.7 s | 1.9 s | 7.8 s | 9.8 s |
| 30 | 7.9 | 3.6 s | 2.9 s | 9.4 s | 12.1 s |
| 40 | 7.9 | 4.6 s | 4.1 s | 11.0 s | 14.2 s |
| 50 | 8.4 | 5.5 s | 5.2 s | 12.0 s | 15.6 s |

---

## Full measurements — burst

The tables above assume people using the system normally, each at their own
pace. The opposite scenario is a peak: everybody presses "Search" at the same
instant.

Measured on the production configuration (7.75 GB, `shared_buffers` 2 GB), six
rounds per level:

| People at the same instant | Everyone served in (median) | Worst round | Failures | Meets 1 min? |
|---:|---:|---:|---:|:---:|
| 50 | 4.2 s | **5.3 s** | 0 of 300 | Yes |
| 100 | 31.6 s | 32.7 s | 115 of 600 (19%) | At the limit |
| 118 | 33.4 s | **62.6 s** | 212 of 708 (30%) | **No** |

With 50 people the system serves everyone in little over 5 seconds, losing none.
With 118, one round in two passes half a minute, the worst passes a minute, and
three in ten people get no answer at all.

**The peak limit sits between 50 and 100 simultaneous people, and it is not
memory.** It is the number of connections the application keeps open to the
database: 15 per process, 2 processes, 30 in all. Above that a request waits for
a free connection and gives up.

Adding memory to the server does not move that limit. What moves it is a larger
connection pool or more application processes.
