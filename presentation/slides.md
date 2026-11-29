<p class="eyebrow">COMP7607A · NATURAL LANGUAGE PROCESSING PROJECT</p>

# ∅ne

## Lightweight remote execution for a local coding agent

<p class="caption">Group 38 · Yu, Jiawei · 3036809907</p>

Notes:
∅ne is pronounced “One.” The command is `one`. The prototype keeps the agent on a laptop and runs its code on remote targets.

---

<h1 class="chapter-title">Motivation</h1>

---

# An agent on every machine

Deploying agents separately means configuring tools, credentials, and network access on each machine. On shared servers and VMs, installations and session logs accumulate.

| Agent harness | Install size | Reported memory (RSS) |
| --- | ---: | ---: |
| <img class="brand-icon" src="brand-icon:claude-code.png" alt=""> Claude Code | 356 MiB | 310.9 MB (cli) |
| <img class="brand-icon" src="brand-icon:codex.svg" alt=""> Codex CLI | 478 MiB | 123.4 MB (cli) |
| <img class="brand-icon" src="brand-icon:opencode.svg" alt=""> OpenCode | 241 MiB | 576.1 MB (cli + service) |
| <img class="brand-icon" src="brand-icon:grok.svg" alt=""> Grok Build | 199 MiB | 96.7 MB (cli) |
| <img class="brand-icon" src="brand-icon:deepseek.png" alt=""> DeepSeek Harness | ≈811 MiB | 185.6 MB (cli) |
| <img class="brand-icon" src="brand-icon:nanobot.svg" alt=""> HKUDS nanobot | ≈161 MB (wheel) | ≈420 MB (gateway) |

Notes:
These published figures show the scale of a full agent installation. The sources use different setups and memory measurement methods. REPORT.md records the source and boundary for each figure.

---

# One setup for multiple targets

<p>A shared gateway suggests a simple setup. One agent on the main machine sends commands to several targets. It works, but each call starts fresh. Encoding and wrapping a command for each tool takes time, and one misplaced quote can break the call.</p>

<!-- diagram: gateway.d2 -->
<!-- alt: A development board, phone, Arduino, and Raspberry Pi connect to a shared gateway. The network proxy and LLM gateway connect to separate provider groups. The gateway stores logs, configuration, and authentication information. -->

Notes:
Follow one Docker command through PowerShell and Docker to Bash. Along the way, tools have to wrap the command, serialize its arguments, and parse what comes back. A quoting error can stop the command from running. If the next call needs a Python object from the previous one, a fresh process has to rebuild it. A persistent REPL lets a Code Mode follow-up reuse it.

Android is a trademark of Google LLC. The Android robot is reproduced or modified from work created and shared by Google and used according to terms described in the Creative Commons 3.0 Attribution License.

---

<h1 class="chapter-title">Design</h1>

---

# Three ways to run code on a target

| Design | Where the agent runs | State between commands |
| --- | --- | --- |
| Remote agents | Full agent on each target, with its own model access | Each agent manages its own state |
| Direct commands | One local agent sends commands | Each call starts a fresh interpreter |
| Remote REPLs | One local agent sends code to lightweight workers | Each target keeps its interpreter state |

A persistent session lets a follow-up command reuse data already loaded on the target.

Notes:
The direct-command baseline can reuse SSH connections and containers. It can also batch commands, filter outputs, and save results to files. The interpreter itself starts fresh for each call in this comparison.

---

# A full agent on every target

<p>Each target manages its own task context, tools, and model access.</p>

<!-- diagram: remote-agent.d2 -->
<!-- alt: A user on Windows connects to a remote server over SSH, a Docker container, and a WSL environment. Each target runs its own agent and connects to the model API. The logos show example agent choices. -->

Notes:
An agent deployed on a target has direct access to its local tools and files. Repeat the setup for each environment that needs an agent.

---

# A fresh process for every direct command

<p>The agent stays on Windows. Each direct command starts a new process, so follow-ups may have to reload the same data.</p>

<!-- diagram: direct-execution.d2 -->
<!-- alt: A local agent uses PowerShell to send commands via SSH, Docker exec, or WSL exec. On each target, two successive commands illustrate two separate processes. -->

Notes:
Trace one Docker call. PowerShell parses the command, Docker forwards the arguments, and Bash starts in the container. A warm PowerShell process still launches Docker CLI and container Bash on each call in this setup.

---

# Remote sessions keep state between calls

<p>On SSH, a worker keeps Bash or Python running across reconnects. Node.js illustrates a possible extension.</p>

<!-- diagram: architecture.d2 -->
<!-- alt: The local agent calls the ∅ne session manager over MCP. The diagram shows example targets and runtimes. The SSH prototype keeps Bash and Python sessions alive. The Node.js REPL illustrates a possible extension. -->

Notes:
Codex calls the local session manager via MCP. A worker on the SSH target owns the interpreter. Each call submits a code block to the same session, so later calls can reuse variables, imports, or loaded data. The diagram also shows how the design could extend to other environments.

---

<h1 class="chapter-title">Experiments</h1>

---

# Experiment 1 · The worker adds 9 MiB

On the same Alpine base, the standalone Codex bundle adds 478 MiB per target.

<!-- chart: codex-bundle -->

Notes:
Read the numbers above the bars as added disk space. The shared Alpine layer is shown separately. The full Codex bundle is deployed on the target in the baseline. In the ∅ne design, Codex stays local.

---

# Experiment 1 · Target memory falls to 22 MiB

Both targets ran the same Python workload on Alpine. The Codex target used 153 MiB at the measurement checkpoint.

<!-- chart: memory-footprint -->

Notes:
This is one target-memory checkpoint for a matched Python workload. The chart reports proportional set size (PSS), which apportions shared pages across processes. The local Codex process is outside the worker target. File-backed Codex pages account for about 87% of the measured gap.

---

# Experiment 2 · 10.2% fewer command tokens

Both execution paths passed all 64 evaluations across four tasks, through checkpoint eight of each task.

<!-- chart: evolution-tokens -->

Notes:
Count Python tokens submitted by the agent, including retries. The SSH baseline starts a fresh interpreter per call. The REPL keeps the interpreter running. Both can save files. Values below zero mean the REPL used fewer tokens. Shading shows the range across two paired runs per task. REPORT.md presents the separate result for all 16 Inventory checkpoints.

---

# Experiment 3 · Median launch falls to 2.28 ms

<p class="launch-context">The test reproduced the PowerShell and <code>docker exec</code> path on Linux and timed ∅ne through a local worker socket.</p>

**Every path ran the same Bash script. Launch time ends at the first Bash statement.**

| Execution path | Launch median | Launch p95 | Peak RSS | Commands/s |
| --- | ---: | ---: | ---: | ---: |
| Fresh PowerShell + Docker exec + Bash | 171.30 ms | 179.46 ms | 131.8 MiB | 4.56 |
| Warm PowerShell + Docker exec + Bash | 50.00 ms | 52.65 ms | 152.4 MiB | 18.96 |
| Warm ∅ne worker + Bash | **↓ 2.28 ms** | **↓ 2.47 ms** | **↓ 13.0 MiB** | **↑ 398.26** |

Notes:
Compare the warm PowerShell row with the warm ∅ne row. Median launch time measures dispatch to the first Bash statement. Throughput counts completed commands. These figures describe local command dispatch. See REPORT.md for the measurement boundaries and the other script sizes.

---

<h1 class="chapter-title">Conclusion</h1>

---

# Local agent, persistent remote execution

**∅ne keeps the agent local and Bash or Python running on the SSH target.** After a reconnect, a follow-up command can reuse objects already in memory.

- **Less to deploy.** The worker adds **9 MiB per target** versus **478 MiB** for the Codex bundle. In the Python test, target memory fell from **153 to 22 MiB**.
- **Fewer command tokens.** Across four tasks, the persistent REPL used **10.2% fewer** command tokens. Both paths passed every evaluation in the first eight checkpoints.
- **Faster local dispatch.** The worker reached the first Bash statement in **2.28 ms** and completed **398 commands/s**, versus **50 ms** and **19 commands/s** for warm PowerShell with Docker.

Notes:
Close on the design choice. The agent keeps the task context on the laptop, and each worker keeps the execution state beside the data. The figures summarize separate pilots with the scopes shown on the experiment slides.

---

# Related work and references

**Codex exec-server.** OpenAI released the experimental server in v0.170.0 on November 18, 2026, after the ∅ne course proposal took shape. [Release notes](https://github.com/openai/codex/releases/tag/rust-v0.170.0)

**DeepSeek Harness.** Version 0.2.1-alpha.2 documented Code Mode over SSH on October 9, 2026. [Release notes](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.1-alpha.2) · [SSH documentation](https://github.com/deepseek-ai/deepseek-harness/blob/2e39e70496aa02986ca6a820c5d497e816b69d7e/docs/subsystems/ssh.md)

<h2 class="references-heading">References</h2>

- [Harness Resource Bench, run manifest and raw summary](https://github.com/leonardcser/harness-resource-bench/tree/main/results/2026-11-19)
- [Harness Perf Benchmark, process-tree RSS results](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results)
- [Session-Bench v1](https://jazzyalex.github.io/agent-sessions/blog/session-bench-v1/), session storage
- Grok Build · [Linux release binary](https://x.ai/cli/grok-1.0.92-linux-x86_64) · [Session log report](https://github.com/farion1231/cc-switch/issues/6660)
- DeepSeek Harness · [npm package metadata](https://registry.npmjs.org/@deepseek-ai/dsh/0.2.2-rc.5) · [Web server RSS report](https://github.com/deepseek-ai/deepseek-harness/discussions/13639)
- HKUDS nanobot · [PyPI release files](https://pypi.org/project/nanobot-ai/0.4.2/#files) · [History storage](https://github.com/HKUDS/nanobot/blob/main/docs/memory.md) · [Gateway RSS profile](https://github.com/HKUDS/nanobot/issues/3410)
- [SlopCodeBench](https://arxiv.org/abs/2603.24755), evolving specifications and regression tests
