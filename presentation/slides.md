<p class="eyebrow">COMP7607A · NATURAL LANGUAGE PROCESSING PROJECT</p>

# ∅ne

## Lightweight remote execution for coding agents

<p class="caption">Yu, Jiawei · 3036809907</p>

Notes:
∅ne is pronounced “One.” The command is one. This deck presents the prototype and its evaluation.

---

<h1 class="chapter-title">Background</h1>

---

# I started with a CLI on the remote machine

When my agent CLI was small, I ran it directly on a remote host or VM.

| Harness | Install footprint | Reported RSS |
| --- | ---: | ---: |
| <img class="brand-icon" src="brand-icon:claude-code.png" alt=""> Claude Code | 356 MiB | 310.9 MB (cli) |
| <img class="brand-icon" src="brand-icon:codex.svg" alt=""> Codex CLI | 478 MiB | 123.4 MB (cli) |
| <img class="brand-icon" src="brand-icon:opencode.svg" alt=""> OpenCode | 241 MiB | 576.1 MB (cli + service) |
| <img class="brand-icon" src="brand-icon:grok.svg" alt=""> Grok Build | 199 MiB | 96.7 MB (cli) |
| <img class="brand-icon" src="brand-icon:deepseek.png" alt=""> DeepSeek Harness | ≈811 MiB | 185.6 MB (cli) |
| <img class="brand-icon" src="brand-icon:nanobot.svg" alt=""> HKUDS nanobot | ≈161 MB (wheel) | ≈420 MB (gateway) |

<p class="caption">On a shared machine, each user brought their own agent and configuration. Each session wrote more logs to disk.</p>

Notes:
As the tools I used grew heavier, setting up credentials, tools, and network access for each user on each machine became tedious. The table gives size and memory snapshots for several tools. My experience describes the change over time.

Install figures for Claude Code 2.1.327, Codex 0.170.0, and OpenCode 2.3.2 are image increments from Harness Resource Bench. Grok Build 1.0.92 is the Linux executable. nanobot 0.4.2 is the unpacked wheel. Harness Perf Benchmark reports mean RSS for Claude Code 2.1.277, Codex 0.155.1, OpenCode v2 2.0.10, Grok Build 1.0.41, and DeepSeek 0.1.5-rc.2. The RSS benchmark sampled macOS process trees without browser or desktop clients. OpenCode used its standalone service mode. Grok and OpenCode ran in separate batches. The nanobot gateway measurement is from 0.1.5.post2.

---

# I moved the agent to my laptop

<!-- diagram: gateway.d2 -->
<!-- alt: A rover, phone, Arduino, and Raspberry Pi connect through a shared gateway to five model providers. The gateway handles network access, model routing, and logs. -->

<p class="caption">I configured the agent once on my laptop. Remote commands still had to cross the transport, and each fresh interpreter lost its in-memory data.</p>

Notes:
The diagram illustrates the gateway idea. In my setup, the local agent sent commands over SSH or Docker. For Docker, the local shell parsed the command, the CLI encoded the arguments as JSON, and a shell in the container parsed the script. For example, I might load a large sales view, find the top region, then rank its products. My first setup started a fresh interpreter for each command. For the follow-up, I had to reload the view or save and reopen an intermediate result. In a Python or Node.js REPL, the table and the winning region can stay in memory between calls. Code Mode lets the agent write a block that filters, groups, and ranks the rows on the target. The model only needs the small result. The database view is an illustrative workload. The later launch experiment measures the Docker command path.

---

<h1 class="chapter-title">Design</h1>

---

# Where should the agent run?

| Design | Agent deployment | State across calls |
| --- | --- | --- |
| Remote agents | Full agent and model API access in each target | Managed by each agent |
| Direct commands | One local agent invokes target commands | Fresh interpreter per invocation |
| Remote REPLs | One local agent and thin target workers | Live objects persist per target |

A remote agent repeats setup, authentication, and network configuration across targets. Direct commands centralize setup but may repeat imports and data loading.

Notes:
The direct baseline can still reuse SSH connections and running containers, batch commands, filter output, and save files.

---

# A full agent in every target

<!-- diagram: remote-agent.d2 -->
<!-- alt: The user connects to separate agents on SSH, Docker, and WSL targets. Each agent has its own context and Model API configuration. -->

<p class="caption">Each installation has its own task context, tools, and model API configuration.</p>

---

# Direct commands start new processes

<!-- diagram: direct-execution.d2 -->
<!-- alt: The user starts the local agent, which invokes SSH, docker exec, and wsl --exec through a PowerShell launcher. Python commands on the SSH host, Node.js commands in Docker, and shell commands in WSL each start a fresh process. -->

<p class="caption">In PowerShell, docker exec nlp bash -c 'node --version && hostname' passes through three stages. PowerShell parses the quoted argument, Docker encodes the argument list as JSON, and Bash interprets && in the container.</p>

Notes:
PowerShell passes the single-quoted script as one argument. The Docker CLI serializes the argument list in the Exec API request, and the Docker Engine decodes it. Bash reads the argument after -c as shell source and runs hostname only if node --version succeeds. See the PowerShell quoting rules (https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_quoting_rules) and the Docker exec reference (https://docs.docker.com/reference/cli/docker/container/exec/).

---

# Remote REPLs keep state across calls

<!-- diagram: architecture.d2 -->
<!-- alt: The user starts Codex on the controller, and Codex calls the ∅ne session manager over MCP. The illustrated targets run a Python REPL on the SSH host, a Node.js REPL in Docker, and a shell REPL in WSL. -->

<p class="caption">Each REPL keeps its own session state. The prototype supports Bash and Python. Node.js illustrates another runtime.</p>

Notes:
Model API access stays local. Workload traffic follows the target network. The profiles reuse target dependencies and available proxy or VPN connectivity. Code Mode can combine operations and keep large outputs available by handle.

---

<h1 class="chapter-title">Experiments</h1>

---

# Experiment 1 · Disk footprint

<!-- chart: codex-bundle -->

<p class="caption">Python worker baseline: Alpine rootfs (musl), BusyBox, and Python. The measured 49.77 MiB base also includes OpenSSH.</p>

Notes:
The large figures above the bars are payload increments. The Alpine layer is included in both stacks and drawn at the same scale. The Python worker needs an Alpine rootfs, BusyBox, and Python, alongside the worker executable. The SSH deployment additionally needs an SSH server. Unpacked official Codex 0.170.0 Linux x86-64 musl bundle versus the stripped static ∅ne worker. The voice shared libraries include GLib, GStreamer, Opus, and glibc. See the next slide for the sampled runtime memory.

---

# Experiment 1 · Runtime memory

<!-- chart: memory-footprint -->

<p class="caption">Median proportional set size (PSS), five samples per setup on Alpine with the same Python workload.</p>

Notes:
Values are median proportional set size (PSS) by component from Linux procfs. Codex file-backed pages and anonymous pages are measured separately. The executable mapping is the dominant named mapping, and its PSS overlaps the page categories shown here. The Codex-side Python process is a separately launched workload control. The stack totals sum component medians. Python excludes the separately shown musl mappings. The target bridge and daemon are separate processes. Neither sampled process tree contained Node.js, glibc, or a live shell process. Rootfs size is measured separately.

---

# Experiment 2 · Command tokens as requirements grow

<!-- chart: evolution-tokens -->

<p class="caption">Inventory passed 25/32 strict checkpoints over SSH and 27/32 with the REPL. Solid lines show paired means. Bands span the two runs.</p>

Notes:
Both paths used gpt-6.2-sol at low reasoning. SSH started fresh Python on a reused connection. ∅ne retained its interpreter. Both could save files. The three eight-checkpoint tasks passed 48/48 strict checkpoints per path. Inventory progressively added warehouse priorities, capacity, reservations, minimum fill rates, and substitute SKUs. Each checkpoint retested every previous case. Inventory required 51 SSH decisions and 46 REPL decisions, including retries. Its two paired runs had opposite token outcomes. The table pools submitted Python tokens across both runs. The chart shows the mean and range of the two paired percentage changes. The first three curves end at checkpoint 8. Sources: experiments/results/evolution.json and experiments/results/inventory-evolution.json.

---

# Experiment 3 · How the script reaches Bash

For the same **1,177-byte script**, sending the source on stdin reduced the Docker ExecCreate JSON body from **1,609 to 169 bytes**.

| Measured at the Docker daemon | Inline argument | Standard input |
| --- | ---: | ---: |
| Entire ExecCreate JSON body | 1,609 B | 169 B |
| Encoded Cmd array inside the body | 1,453 B | 13 B |
| Script bytes sent separately on stdin | 0 B | 1,177 B |

Across five scripts, the model used **449 command + stdin tokens** with ∅ne, **484** with PowerShell → SSH, and **489** with PowerShell → Docker. All 15 free-choice calls passed on the first attempt.

Notes:
The top table comes from fixed replays capturing the actual HTTP body at the local Docker socket. Cmd is part of that body. When stdin carries the script, its bytes still cross the transport. The token comparison comes from a separate live trial using gpt-6.2-sol at low reasoning. Both PowerShell paths chose stdin on all five fixtures, while ∅ne sent Bash directly. The model could also save and run a target script. These are submitted payload tokens, excluding the provider envelope. Source: REPORT.md, Model-generated PowerShell wrappers.

---

# Experiment 3 · Command launch on Linux

**∅ne cut median launch time by 95.4% and peak sampled RSS by 91.5%** compared with warm PowerShell and Docker exec in this Linux pilot.

| Execution path | Launch median ↓ | Launch p95 ↓ | Peak RSS ↓ |
| --- | ---: | ---: | ---: |
| Fresh PowerShell + Docker exec | 171.30 ms | 179.46 ms | 131.8 MiB |
| Warm PowerShell + Docker exec | 50.00 ms | 52.65 ms | 152.4 MiB |
| Warm ∅ne worker + Bash | 2.28 ms | 2.47 ms | 13.0 MiB |

<p class="caption">Same 1,073-byte Bash script. Launch ends at the first target statement. ∅ne uses a local worker socket. 30 latency and 5 memory trials per path.</p>

Notes:
PowerShell 7.6.6, Docker 29.9.2, Bash 5.3.9, one Fedora host. A warm PowerShell still launches Docker CLI and Bash for each call. ∅ne connects directly to its already-running worker, with no SSH or MCP overhead in this pilot. The memory peak is sampled at 2 ms and excludes shared Docker services. The separate PowerShell quote and parse measurements and Bash syntax checks are in REPORT.md. Isolated encode and decode took 8.8 µs for Docker’s JSON request and 10.9 µs for ∅ne’s frame. Codec microbenchmarks exclude live socket I/O. The headline measures the complete launch path. At 16,433 bytes, ∅ne's median launch rises to 18.66 ms.

---

<h1 class="chapter-title">Conclusion</h1>

---

# Project contribution and related work

**∅ne** keeps Bash and Python sessions alive across SSH reconnects. The command is `one`.

Across three eight-checkpoint tasks, the persistent REPL used **4.0% fewer command tokens**. Worker deployment **9.17 MiB per target**, versus **478.09 MiB** for the full Codex CLI bundle.

| Related work | Public release |
| --- | --- |
| [DeepSeek Harness SSH](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.1-alpha.2) | Oct. 9, 2026 · v0.2.1-alpha.2. Code Mode over SSH through a custom profile. |
| [Codex exec-server](https://github.com/openai/codex/releases/tag/rust-v0.170.0) | Nov. 18, 2026 · v0.170.0 **[Experimental]**. Released after the course proposal took shape. |

<p class="caption">Lightweight remote execution is an emerging design direction. Broad adoption has yet to be established.</p>

Notes:
The deployment figures compare the worker with the full Codex CLI bundle. The proposal milestone refers to when the course idea took shape.

---

# References

- [Harness Resource Bench, run manifest and raw summary](https://github.com/leonardcser/harness-resource-bench/tree/main/results/2026-11-19)
- [Harness Perf Benchmark, process-tree RSS results](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results)
- [Session-Bench v1](https://jazzyalex.github.io/agent-sessions/blog/session-bench-v1/), two-prompt fix. Claude Code 113 KB, Codex 185 KB, DeepSeek 193 KB, OpenCode 235 KB.
- Grok Build · [Linux release binary](https://x.ai/cli/grok-1.0.92-linux-x86_64) · [Session log report](https://github.com/farion1231/cc-switch/issues/6660)
- DeepSeek Harness · [npm package metadata](https://registry.npmjs.org/@deepseek-ai/dsh/0.2.2-rc.5) · [Web server RSS report](https://github.com/deepseek-ai/deepseek-harness/discussions/13639)
- HKUDS nanobot · [PyPI release files](https://pypi.org/project/nanobot-ai/0.4.2/#files) · [History storage](https://github.com/HKUDS/nanobot/blob/main/docs/memory.md) · [Gateway RSS profile](https://github.com/HKUDS/nanobot/issues/3410)
- Remote execution · [Codex 0.170.0](https://github.com/openai/codex/releases/tag/rust-v0.170.0) · [DeepSeek Harness SSH subsystem](https://github.com/deepseek-ai/deepseek-harness/blob/2e39e70496aa02986ca6a820c5d497e816b69d7e/docs/subsystems/ssh.md)
- Orlanski et al. (2026). [SlopCodeBench](https://arxiv.org/abs/2603.24755), evolving specifications and checkpoint regression tests.
