---
name: Isolated coding exercises
summary: Two self-authored Python function exercises, compared against JSON test outputs by an external supervisor.
category: quality
version: "2"
metric:
  name: tests passed
  unit: "%"
  higher_is_better: true
  min: 0
  max: 100
scoring: exact-match
items: 2
source_url: https://raw.githubusercontent.com/bigshort2022/unite4ai.github.io/main/scripts/benchmarks/code-exec-v1.jsonl
source_sha256: a207a157864f592fee1c1bb2ef3907aae89a42b5fccbecb5e99e7698e3e6de4a
license: mit
updated: 2026-11-28
---

## Method and limitations

The self-authored source and its JSON input/output tests are in `scripts/benchmarks/code-exec-v1.jsonl`, licensed under the repository's MIT license. The URL becomes available once this source is published on the main branch. Prompt version `code-exec-2` requests raw Python source. Tests are public, limited and susceptible to overfitting.

For each test, the trusted host supervisor starts a fresh isolated container and sends only the candidate source (the reply with reasoning blocks removed), function name and input arguments. The candidate returns JSON; the host compares it structurally with the expected value, which is not sent to the container. An explicit approved Docker endpoint and digest-pinned image are required. The runner checks isolation settings and fails closed; it never executes candidate code on the host. A reply cut off at the token limit fails without being executed; candidate code that runs past the timeout or prints more than 64 KiB also fails. A container that never starts the candidate is an operator error: the run stops and no score is recorded. Containers are not a complete hostile-code security boundary: use an approved disposable Linux VM as an outer boundary. Isolation must be validated on the operator's backend.
