# Kali website and inference resource investigation — 2026-12-04

## Problem statement

Determine whether Kali can serve the Unite4AI website and whether its inference and evaluation workloads can be resource-bounded without disrupting existing services or loading a model.

## Method

Seven independent investigators examined competing memory, CPU, cgroup, process-boundary, website, service-lifecycle and small-inference hypotheses. They cross-examined alternative explanations; follow-up cross-examination distinguished measurements from untested predictions. Observations are point-in-time, not production load tests. Seven initial scout dispatches failed due to provider capacity; the seven successful investigations used general agents instead.

## Findings ranked by impact

### 1. Evaluator limits do not bound a separate inference service — confirmed, high confidence

`apps/cli/src/eval/client.ts:110–130` sends inference requests over HTTP; the configured server can run outside the evaluator's cgroup. The existing Kali `ollama.service` is in `/system.slice/ollama.service`, outside the user service hierarchy. Its effective CPU and memory limits were unlimited at inspection. Docker-backed coding evaluations also involve an external daemon. No evidence establishes that a particular evaluation used the observed Ollama instance. Do not constrain that shared service as a side effect of a Unite4AI-only change.

A new `unite4aiworkload.slice` provides an aggregate ceiling for processes actually launched beneath it. Two harmless transient probe processes were observed in distinct child units of that slice. The kernel exposed `cpu.max=50000 100000`, `memory.high=805306368`, `memory.max=1073741824`, `memory.swap.max=0` and `pids.max=128`. These are shared limits, not dedicated allocations; external servers, Docker containers or workers outside the slice are not bounded by them. No actual evaluator or inference server was launched in the slice. The limit may be too small for a useful model and is not a demonstrated capacity estimate.

### 2. Static website serving works locally at idle — confirmed, high confidence

The Kali candidate returned HTTP 200 for `/`, `/evals/`, `/data/evals.json`, a CSS asset and `/healthz`. The site server serves built static files without inference. At inspection the website's effective cgroup had `cpu.max=25000 100000`, `memory.max=268435456` and `pids.max=64`. These observations do not establish traffic capacity, external reachability, public-production readiness or behavior while inference is running. The candidate is a transient unit with no automatic reboot or failure restart; the enabled recovery timer does not start it. The existing public site is separate and was not changed.

### 3. Memory headroom warrants caution; actual inference viability is unknown — likely risk, moderate confidence

At about 00:02 PST, Kali had 15.53 GiB physical memory, roughly 4.47 GiB available and about 144 MiB free swap. Memory PSI averages were initially zero. A later ten-second sample showed approximately 70.9 MiB of host-wide swap-ins, but only around 3.96 ms of cumulative memory-pressure stall, with no attribution to the website or inference. No claim of website degradation or unsafe behavior for a specific model follows from those observations. The host has two physical CPU cores and four logical CPUs; observed load and CPU PSI were low during idle sampling, not under inference.

## Hypotheses not supported by the evidence

| Hypothesis | Assessment |
|---|---|
| CPU is currently saturated | Not supported by the observed idle load and CPU PSI; inference under load was not tested. |
| Linux user cgroups cannot enforce limits | Contradicted for the tested parent slice and two probe processes. This says nothing about workloads outside that slice. |
| The website requires inference to serve | Contradicted by the static server's implementation and successful local responses. |
| A small model can safely coexist with the website | Unproven, not disproved; no model load or representative load experiment was authorized. |
| Kali currently has a port collision | Not observed; future collisions remain possible. |

## First-principle research questions

1. **Can an explicitly approved, pinned inference runtime and model fit within a useful budget while preserving website responsiveness?** Measure incremental peak charged memory, CPU throttling, swap and I/O alongside website error rate and latency in a separately authorized, bounded experiment.
2. **Does every process that performs inference or evaluation actually belong to the resource boundary?** Check the full worker process tree, effective cgroup paths and limits; reject external endpoints and Docker backends unless separately bounded and accounted for.
3. **Can the site meet its availability objective through restart, reboot and external routing?** Establish a durable isolated service, monitoring, a non-disruptive rollback path and the previously approved seven-day trial before any public cutover.

## Root-cause actions

| Finding | Root cause | Action |
|---|---|---|
| Evaluator-only limits miss inference | HTTP and Docker cross process/cgroup boundaries | Launch approved inference and evaluator workers in the shared slice; verify every worker and reject unbounded external backends. |
| Limited and uncertain headroom | Existing competing workloads and nearly full swap | Keep conservative aggregate limits and do not load a model until a bounded, separately authorized capacity experiment. |
| Website is not durable across reboot | Current candidate is a transient user unit | Design and verify a persistent service before a public trial; no reboot was performed. |

## Next steps

1. Keep inference and evaluations unstarted until a runtime, model and complete worker boundary are approved and verified.
2. If public trial exposure is authorized, arrange monitored HTTPS access and a durable candidate service without modifying the current public DNS; compare site content and exercise rollback.
3. Perform a separately authorized representative coexistence experiment before raising the resource ceiling or claiming public workload capacity.

## Cross-reference evidence matrix

`+` supports the finding, `−` contradicts it, `?` not assessed. Agent agreement is not independent proof when agents examine the same host.

| Finding | H1 memory | H2 CPU | H3 cgroups | H4 boundary | H5 website | H6 lifecycle | H7 optimist |
|---|---|---|---|---|---|---|---|
| Website served locally | ? | + | + | ? | + | + | ? |
| External inference can escape evaluator limits | ? | + | + | + | ? | ? | + |
| A shared user cgroup can enforce a cap on its own members | ? | ? | + | + | ? | ? | + |
| Safe inference coexistence is demonstrated | − | − | − | − | − | ? | − |
| Candidate survives reboot automatically | ? | ? | ? | ? | − | − | ? |
