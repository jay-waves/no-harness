# ∅ne Presentation Script

**Target time** — About 4 minutes 10 seconds, including slide changes.

## 0:00–0:45 · Motivation · Slides 1–4

Hi, everyone. ∅ne, pronounced “One,” started with my setup. I use Windows 11 with WSL and Docker, and I connect to a server over SSH.

At first, I installed the agent in each environment. I had to set up tools, API credentials, and network access every time. The installs and logs took up space too.

The gateway pattern gave me an idea. Keep the agent on Windows and configure it once. It could send commands to all three targets. That worked until the next call needed what the previous one had loaded.

## 0:45–1:45 · Design · Slides 5–9

Take a Docker command from my Windows machine. PowerShell parses it, Docker serializes the arguments, and Bash finally runs the script. Wrapping the command for each layer adds work. One misplaced quote can stop it from running.

Then there’s the next call. Say I ask for the top region in a large sales table, then for its best-selling products. If the second command starts a new Python process, the agent has to load the table again or read a saved result.

That’s the idea behind ∅ne. Codex sends code through MCP, and a small worker on the SSH server keeps Bash or Python running. The next Code Mode call can use the same DataFrame, even after an SSH reconnect. Node.js in the diagram shows where another runtime could fit.

## 1:45–2:20 · Experiment 1 · Slides 10–12

With the agent set up locally, how much still needs to go on the target? On the same Alpine base, the standalone Codex bundle adds about 478 MiB. The ∅ne worker adds about 9 MiB.

The second chart shows memory at a checkpoint with the same Python workload. The Codex target used about 153 MiB. The worker target used about 22 MiB. The local agent runs outside that measurement.

## 2:20–3:05 · Experiment 2 · Slide 13

I wanted to see whether keeping Python alive helped as requirements changed. At each checkpoint, the agent got one new requirement, and the grader reran the earlier tests. Both setups could save files.

Below zero on the chart means fewer submitted command tokens than fresh Python over SSH. Across four tasks and their first eight checkpoints, both setups passed all 64 checkpoint evaluations. The persistent session used 10.2 percent fewer command tokens overall. The report covers the full 16-checkpoint Inventory run.

## 3:05–3:45 · Experiment 3 · Slide 14

The last experiment goes back to that PowerShell and Docker command from my setup. The benchmark reproduced that path on Linux, ran the same Bash script through each path, and measured ∅ne through a local socket.

Compare the two warm rows. The first Bash statement ran after 50 milliseconds with PowerShell and Docker, and after about 2.3 milliseconds with ∅ne. Throughput went from about 19 to 398 completed commands per second in that test.

## 3:45–4:10 · Conclusion · Slides 15–16

That’s the setup I wanted. One agent on Windows, a small worker on the server, and a session that stays alive between commands. The pilots showed a smaller target footprint, faster local dispatch, and fewer command tokens in the first eight checkpoints. Thank you.

*Slide 17 provides related work and references for discussion.*
