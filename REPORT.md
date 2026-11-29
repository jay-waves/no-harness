# ∅ne: Lightweight Remote Execution for a Local LLM Agent

COMP7607A Natural Language Processing Project

Group 38 · Yu, Jiawei · 3036809907

## Abstract

∅ne keeps a coding agent on a local controller and runs its code in persistent Bash and Python sessions on a Linux SSH target. On the same Alpine base, the worker adds **9.17 MiB** per target, compared with **478.09 MiB** for the standalone Codex bundle. In a pilot with four evolving programming tasks, the persistent Python session used **10.2% fewer submitted code tokens** over the first eight checkpoints, with **64/64 passes on each path**. In a separate local launch benchmark, median time to the first Bash statement was **2.28 ms** on the warm worker and **50.00 ms** through warm PowerShell and Docker. A controlled repeated-query experiment also shows the tradeoff between fewer data reads and higher resident memory when follow-up commands reuse a live object.

## Motivation and research question

The project began with a Windows 11 controller, WSL, Docker, and a server reached over SSH. Installing a full agent in every environment repeats tool, credential, and network setup. Each agent also manages its own task context.

![A Windows user connects to an SSH server, Docker container, and WSL environment. Each target runs its own agent with model access.](docs/figures/remote-agent-architecture.svg)

*Figure 1. A full agent on every target. Each environment has its own tools, task context, and model access.*

A shared gateway offered a model for centralizing that work. Several devices can use one place for network routing, model access, and credentials. For ∅ne, the controller plays a similar role by running one agent that sends work to multiple targets.

![Several devices share a gateway for network and model access, with centralized logs, configuration, and credentials.](docs/figures/shared-gateway.svg)

*Figure 2. The shared gateway pattern that motivated ∅ne. The gateway centralizes access and configuration for several devices.*

Android is a trademark of Google LLC. The Android robot is reproduced or modified from work created and shared by Google and used according to terms described in the Creative Commons 3.0 Attribution License.

With the agent centralized, direct commands can still start a fresh interpreter on each call, even over a reused SSH connection. Follow-ups can load cached files to reconstruct objects from the previous interpreter.

![Direct execution from a local agent through PowerShell to SSH, Docker, and WSL. Each command runs in a separate process.](docs/figures/direct-command-architecture.svg)

*Figure 3. Direct execution centralizes the agent. In these examples, successive calls start separate processes on the target.*

∅ne asks how much software can stay off the target and when a live interpreter reduces the work of follow-up commands. An SSH connection carries requests, while the interpreter holds the objects those requests create. Giving the interpreter its own lifetime lets the agent reconnect without losing those objects. The three designs differ in where the agent runs and where execution state lives.

| Design | Agent location | What persists between commands |
| --- | --- | --- |
| Full agent per target | Each target has its own agent | Each agent manages its own context and tools |
| Direct commands | One local controller | Connections and files can persist. Each call starts a fresh interpreter in this comparison. |
| ∅ne | One local controller and lightweight target workers | Each worker retains a live interpreter and its state |

## Implementation

Codex keeps the conversation and model access on the controller. To run code, it asks the local ∅ne client over the Model Context Protocol (MCP) to open a Bash or Python session on a named SSH host. The client uses the controller's SSH configuration to reach the target. A per-user worker starts on first use. The SSH bridge forwards requests over a private Unix socket to that worker, which owns the interpreter independently of the SSH connection.

![A local agent calls the ∅ne session manager over MCP. The manager connects to an SSH server with a Python REPL, with Docker and WSL shown as extensions.](docs/figures/remote-repl-architecture.svg)

*Figure 4. The architecture presented in the slides. The implemented SSH path supports Bash and Python. Docker, WSL, and the Node.js runtime illustrate extensions.*

A session ID identifies the interpreter. Each submission receives a separate execution ID, and the worker runs one code block at a time in that session. Bash retains its working directory, variables, and functions. Python retains imports and live objects. For example, one Python call can load and join two tables. A follow-up can query the resulting object by name in the same session, leaving the intermediate rows on the target.

The client reads stdout and stderr in bounded chunks. Each reply includes a cursor that tells the client where to resume reading. After an SSH disconnect, the client can list existing sessions and continue reading a known execution if the worker is still alive and the output is retained. The worker bounds output storage and can evict old executions. Restarting the worker clears both interpreter state and execution history. [Open-source repository](https://github.com/jay-waves/no-harness) · [Session worker implementation](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/ssh-mcp/internal/mcp/sessions_linux.go)

## Evaluation

The first experiment measures target-side deployment and memory costs. The second tests how the agent's submitted code changes as requirements accumulate. The third measures local dispatch with a fixed script. Each uses a baseline chosen for that question.

### Experiment 1 · Deployment footprint and target memory

#### Per-target deployment footprint

Both deployments use the same x86-64 Alpine 3.23 root filesystem with Python and OpenSSH. The baseline installs the published Codex 0.170.0 musl bundle. The ∅ne target adds the stripped Go worker and relies on the controller's Codex installation. Sizes sum regular file contents in the unpacked payloads and base filesystem. [1](#ref-1) · [Appendix A](#appendix-a-deployment-and-memory)

![Stacked deployment comparison showing 9.17 MiB for the ∅ne worker and 478.09 MiB for the standalone Codex bundle above the same 49.77 MiB Alpine base.](docs/figures/deployment-footprint.svg)

*Figure 5. Added software per target. Both deployments share the same 49.77 MiB base. The standalone bundle includes the Codex executable, Code Mode host, exec server, and bundled helpers.*

The full bundle adds about 52 times as many bytes as the worker. The measured payloads exclude task outputs and session logs, and the bundle is the official distribution. Its main executable alone is 284.49 MiB. Both environments passed the fixed file, CSV, and SSH configuration checks, and both passed the C compilation check with the same toolchain installed.

#### Headless CLI and worker memory

Five fresh containers per configuration were sampled 250 ms after the workload checkpoint. In the Codex target, headless Codex waited on a local scripted endpoint while a separate Python process held a list of 100,000 integers. In the ∅ne target, the worker's Python session retained the same list. Proportional set size (PSS) apportions shared memory pages across processes. The chart sums per-component medians for selected target processes. Its worker total excludes the local Codex process. [Appendix A](#appendix-a-deployment-and-memory)

![Stacked PSS comparison. Codex CLI target totals 156,328 KiB, including 116,825 KiB of file-backed Codex pages. ∅ne worker target totals 22,733 KiB.](docs/figures/target-memory-footprint.svg)

*Figure 6. Target memory at one matched workload checkpoint. File-backed Codex pages account for about 87% of the difference.*

This checkpoint measures the memory cost of where the agent runs. Interpreter persistence has a separate memory cost when it retains live data, as the repeated-query control below shows.

<a name="extended-experiment-1-evolving-python-implementations"></a>

### Experiment 2 · Code tokens as requirements evolve

The agent receives one requirement per checkpoint and extends its own Python implementation. The verifier reruns all earlier cases along with one withheld case for the new rule. The four tasks cover ledger reconciliation, layered configuration, telemetry aggregation, and inventory allocation. Each task has two paired runs with the same controller, `gpt-6.2-sol` at low reasoning, and up to three model decisions per checkpoint. Fresh Python runs over multiplexed SSH and imports an on-disk solution. The persistent path resolves the same `solve(data)` callable in the retained namespace. Both can save files. [2](#ref-2) · [Appendix B](#appendix-b-evolving-task-runs)

![Submitted code tokens by task. SSH and the persistent REPL use 6,223 and 6,395 for Ledger, 8,345 and 7,800 for Configuration, 6,977 and 6,483 for Telemetry, and 9,304 and 7,033 for Inventory.](docs/figures/command-tokens-by-task.svg)

*Figure 7. Submitted Python tokens over checkpoints 1–8, summed over two runs per task on each path. The offline count uses `o200k_base` and includes retries.*

Fresh Python used **30,849** submitted tokens and the persistent REPL used **27,711**, a **10.2%** reduction. Inventory contributed 2,271 of the 3,138 tokens saved. Ledger used 172 more tokens in the persistent session. Both paths passed **64/64** checkpoint visits in this window. [Ledger, Configuration, and Telemetry counts](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/results/evolution-checkpoint-tokens.json) · [Inventory counts and checks](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/results/inventory-evolution.json)

<a name="experiment-2-progressively-disclosed-inventory-allocation"></a>

#### Full 16-checkpoint Inventory pilot

Inventory adds safety stock, fill-rate rules, and shared substitution stock in the later checkpoints. A strict pass requires all tests introduced up to that checkpoint to pass.

| Across two runs per path | Fresh Python over SSH | Persistent Python |
| --- | ---: | ---: |
| Submitted Python tokens | 24,994 | 23,307 |
| Checkpoint visits passing all disclosed tests | 25/32 | 27/32 |
| Trajectories passing all checks at checkpoint 16 | 0/2 | 1/2 |

The persistent path used 6.7% fewer submitted tokens overall, with one pair favoring fresh Python. Fill-rate and shared-substitution checks caused late failures on both paths. Two pairs and one withheld case per new rule support a description of these runs. The result leaves broader task quality open. [Full trajectory plot](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/results/inventory-evolution.svg) · [Appendix B](#appendix-b-evolving-task-runs)

<a name="command-serialization-and-launch-on-linux"></a>

### Experiment 3 · Local command launch

The test reproduced the PowerShell and Docker command path on one Fedora Linux host. Each path ran the same 1,073-byte Bash script. Warm PowerShell still launched the Docker CLI and a new Bash process each time. The warm ∅ne path called an existing Bash session through a private Unix socket. Launch time stops at the first Bash statement. This comparison measures local dispatch and excludes SSH round trips, MCP, and model inference. [Appendix C](#appendix-c-command-launch)

| Execution path | Median launch | p95 launch | Peak sampled RSS | Commands/s |
| --- | ---: | ---: | ---: | ---: |
| Fresh PowerShell + Docker exec | 171.30 ms | 179.46 ms | 131.8 MiB | 4.56 |
| Warm PowerShell + Docker exec | 50.00 ms | 52.65 ms | 152.4 MiB | 18.96 |
| Warm ∅ne worker + Bash | **2.28 ms** | **2.47 ms** | **13.0 MiB** | **398.26** |

Each row uses 30 latency trials, five separate memory trials, and five throughput batches of 25 serial commands. RSS sums the sampled launcher and target process memory within the benchmark boundary. Throughput counts completed commands. For the same script, JSON encode and decode together took 8.80 µs for the Docker request body and 10.94 µs for the ∅ne request frame in microbenchmarks. Process startup, communication, and dispatch all contribute to the much larger launch times.

## What persistence changes

### Repeated queries against a remote join

A fixed-code control kept the SSH path, ∅ne worker, and queries the same and varied whether Python retained the joined table. The 128 MiB fixture was queried eight times. A disk-cache baseline used the same packed joined rows as the in-memory policy. Each policy ran once at this size and returned eight verified answers.

| Policy | Logical source reads | Cache writes + reads | Target RSS after query 8 |
| --- | ---: | ---: | ---: |
| ∅ne, reset Python between queries | 1,024.01 MiB | 0 | 42.90 MiB |
| ∅ne, retain joined rows | 128.00 MiB | 0 | 55.69 MiB |
| Direct SSH, cache joined rows on disk | 128.00 MiB | 103.31 MiB | 13.78 MiB |

Retaining joined rows saved about **896 MiB** of logical source reads for **12.79 MiB** more resident memory relative to resetting Python. The file cache achieved the same savings on source reads and paid for cache I/O. In a separate three-pair model pilot, the model reopened the fact table on 23 of 24 ∅ne actions, so access to a persistent session did not by itself yield the fixed-code result. [Appendix D](#appendix-d-data-reuse-control)

<a name="two-target-agent-pilot"></a>
<a name="agent-tasks-over-ssh-docker-and-∅ne"></a>

### Implications for agent tasks

Submitted code is only one component of model usage. Provider input also includes instructions, history, and tool results. In the separate two-target pilot, each of three execution paths passed all three tasks and used about 89,000 provider input tokens. Compared with direct SSH, ∅ne reduced total target action time from 0.611 s to 0.182 s, while the end-to-end task totals were 44.54 s and 43.37 s. Model decisions dominated both totals. This comparison used one run per task and path over local loopback and Docker.

## Conclusion

The measured results support a small SSH worker that keeps Bash or Python available between commands. The deployment and memory savings come from moving the full agent off the target. A live interpreter can reduce repeated loading and submitted setup code when follow-ups reuse its state. Model choice, file caching, and tool outputs affect how much of that benefit carries over to a full task.

The evaluation covers a deployment comparison, local launch measurements, and small model pilots. The proposal's larger three-way study remains future work, including full agents on the target and end-to-end runs over external SSH hosts. Future implementation work includes the Docker and WSL adapters. Restart recovery is a target for further evaluation.

## Related work

CodeAct uses executable code as an action interface. Cloudflare Code Mode applies the same idea to composing tool calls. ∅ne uses a code interface and keeps execution state on the remote target. [3](#ref-3), [4](#ref-4)

Codex v0.170.0 shipped an experimental exec-server for remote process and file operations. DeepSeek Harness v0.2.1-alpha.2 documented a separate SSH helper for remote Code Mode. [5](#ref-5), [6](#ref-6)

## Measurement notes

The presentation's introductory memory table uses external reports. The numbers for Claude Code, Codex, OpenCode, Grok Build, and DeepSeek Harness are mean process-tree RSS from scripted workloads measured on macOS. The Grok Build and OpenCode rows come from separate probe batches. The nanobot figure comes from a maintainer's profile of a v0.1.5.post2 gateway. Figure 6 reports the project's own Alpine PSS checkpoint. [7](#ref-7), [8](#ref-8)

## Appendix A. Deployment and memory

The measurement used a stripped, statically linked build of the pre-rename `ssh-mcp` 0.2.0 worker. The second Alpine profile adds GCC and musl development headers. Footprint excludes container-layer overhead, session logs, and task outputs. For the scripted checks, the baseline ran the task scripts directly and verified that `codex --version` started. The worker path ran the same scripts in its persistent Python session and verified the handshake, output, and exit status. The container bridge used stdin and stdout with networking disabled.

| Footprint | Base only | With standalone Codex | With ∅ne |
| --- | ---: | ---: | ---: |
| Added software | — | 478.09 MiB | 9.17 MiB |
| Alpine + Python + OpenSSH | 49.77 MiB | 527.85 MiB | 58.94 MiB |
| Same base plus C toolchain | 236.80 MiB | 714.89 MiB | 245.97 MiB |

PSS came from `/proc/<pid>/smaps_rollup` and musl-specific shares came from `/proc/<pid>/smaps`. The total sums per-component medians across five independent containers per configuration. The measurement excludes the driver, the local mock HTTP server, and kernel caches.

| Component | Codex target (KiB PSS) | ∅ne target (KiB PSS) |
| --- | ---: | ---: |
| File-backed Codex pages | 116,825 | — |
| Anonymous Codex pages | 29,164 | — |
| ∅ne bridge | — | 4,927 |
| ∅ne worker | — | 6,421 |
| Python excluding musl mappings | 10,039 | 11,085 |
| musl mappings | 300 | 300 |
| **Total** | **156,328** | **22,733** |

The footprint and memory measurements use x86-64 Linux with Docker, Go, and Python 3. [Footprint and memory runner](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/run.sh)

## Appendix B. Evolving task runs

Each trajectory starts with its own Linux workspace. The grader is outside the model's tool interface. For Inventory, the clarified contract keeps zero-quantity requests in `unmet`, omits zero-stock SKUs from `allocations`, and shares substitution stock and warehouse capacity across requests. The late failures arose on fill-rate and shared-substitution checks.

| Task | Pair 1 SSH / ∅ne tokens | Pair 2 SSH / ∅ne tokens | Window |
| --- | ---: | ---: | --- |
| Ledger | 2,990 / 3,058 | 3,233 / 3,337 | 1–8 |
| Configuration | 4,623 / 4,094 | 3,722 / 3,706 | 1–8 |
| Telemetry | 3,490 / 3,096 | 3,487 / 3,387 | 1–8 |
| Inventory | 5,270 / 3,746 | 4,034 / 3,287 | 1–8 |
| Inventory, full run | 12,667 / 13,106 | 12,327 / 10,201 | 1–16 |

The full Inventory runs passed 13/16 checkpoints on each path in pair 1. In pair 2, fresh Python passed 12/16 and ∅ne passed 14/16. A passing checkpoint requires all tests disclosed by that point to pass.

The model runs use Go, Docker, OpenSSH, uv, `tiktoken` 0.12.0, and an authenticated Codex CLI. [Evolving-task runner](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/evolution_bench.py) · [Fixture image definition](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/Dockerfile)

## Appendix C. Command launch

Measurements were collected on a Fedora 44 x86-64 host with a Ryzen 7 5800H, Go 1.27.4, PowerShell 7.6.6, Docker 29.9.2, and Bash 5.3.9 in the same pinned image on both paths. The latency suite used two warm-up calls and then 30 measured calls per row. RSS was sampled every 2 ms in five separate memory trials. The driver and shared Docker daemon were outside the RSS boundary. Completion ends when the driver receives the result.

| Script bytes | Path | Median launch (ms) | p95 launch (ms) | Median completion (ms) | Peak RSS (MiB) |
| ---: | --- | ---: | ---: | ---: | ---: |
| 49 | Fresh PowerShell + Docker | 171.77 | 177.22 | 218.54 | 131.8 |
| 49 | Warm PowerShell + Docker | 50.12 | 51.33 | 53.30 | 151.9 |
| 49 | Warm ∅ne | 1.13 | 1.25 | 1.43 | 12.4 |
| 1,073 | Fresh PowerShell + Docker | 171.30 | 179.46 | 217.80 | 131.8 |
| 1,073 | Warm PowerShell + Docker | 50.00 | 52.65 | 53.20 | 152.4 |
| 1,073 | Warm ∅ne | 2.28 | 2.47 | 2.80 | 13.0 |
| 16,433 | Fresh PowerShell + Docker | 176.33 | 183.88 | 224.01 | 133.0 |
| 16,433 | Warm PowerShell + Docker | 50.87 | 52.89 | 54.57 | 154.4 |
| 16,433 | Warm ∅ne | 18.66 | 19.95 | 19.30 | 16.1 |

The launch benchmark uses Docker Engine with cgroup v2 and a pinned Bash image. [Launch benchmark source](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/serialization_test.go) · [Experiment runner](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/run.sh)

## Appendix D. Data reuse control

The fixed-code control uses 8 MiB and 128 MiB fact tables plus a dimension table. Four policies each ran once per size, giving 64 verified answers across eight sequential questions. The two ∅ne policies use the same transport and query code. One replaces the interpreter between questions. The file-backed and in-memory policies use the same packed 32-bit representation. Source-read totals count logical application bytes, which Linux can serve from its page cache.

On the 8 MiB fixture, retaining joined rows saved 56.01 MiB in logical source reads and used 1.05 MiB more target RSS after the last answer than the reset control. On the 128 MiB fixture, direct SSH with no cache read 1,024.01 MiB and ended at 13.49 MiB target RSS. The three other 128 MiB policies are reported in the main table.

[Fixed-code control and fixture setup](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/reuse_fixed.py) · [Model-driven reuse experiment](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/reuse_live.py) · [Replay and file-open measurement](https://github.com/jay-waves/no-harness/blob/dc34262acbf074747c059bb70932afbbc23f5fbf/experiments/reuse_trace.py)

## References

1. <a id="ref-1"></a> OpenAI. 2026. [Codex 0.170.0 release and Linux distributions](https://github.com/openai/codex/releases/tag/rust-v0.170.0).
2. <a id="ref-2"></a> Gabriel Orlanski et al. 2026. [SlopCodeBench: Benchmarking How Coding Agents Degrade Over Long-Horizon Iterative Tasks](https://arxiv.org/abs/2603.24755).
3. <a id="ref-3"></a> Xingyao Wang et al. 2024. [Executable Code Actions Elicit Better LLM Agents](https://arxiv.org/abs/2402.01030). ICML.
4. <a id="ref-4"></a> Cloudflare. [Code Mode](https://developers.cloudflare.com/agents/tools/codemode/). Agents documentation.
5. <a id="ref-5"></a> OpenAI. 2026. [Codex exec-server documentation, v0.170.0](https://github.com/openai/codex/blob/rust-v0.170.0/codex-rs/exec-server/README.md).
6. <a id="ref-6"></a> DeepSeek. 2026. [DeepSeek Harness v0.2.1-alpha.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.1-alpha.2) and its [SSH subsystem documentation](https://github.com/deepseek-ai/deepseek-harness/blob/2e39e70496aa02986ca6a820c5d497e816b69d7e/docs/subsystems/ssh.md).
7. <a id="ref-7"></a> KonghaYao. 2026. [Harness Perf Benchmark results and methodology](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results).
8. <a id="ref-8"></a> HKUDS nanobot. 2026. [Maintainer's v0.1.5.post2 gateway memory profile](https://github.com/HKUDS/nanobot/issues/3410).
