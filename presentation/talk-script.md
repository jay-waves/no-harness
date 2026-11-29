# ∅ne Presentation Script

**Target time** — 4 minutes 30 seconds, including slide changes.

## 0:00–0:50 · Background

Hi everyone. My project is called ∅ne, pronounced “One.” It keeps a coding agent on my laptop while the code runs on a remote machine.

I used to install the agent CLI directly on a server or virtual machine. That was easy when the CLI was small. As these tools grew, setup became more work. On a shared machine, each person might use a different agent, with their own credentials and network settings. And every new session adds more logs to the same disk.

So I moved the agent back to my laptop. The gateway diagram shows the motivation. I could configure the agent once and send commands to different targets over SSH or Docker. That worked for one-off commands.

## 0:50–1:55 · Design

I ran into two problems. First, getting the script to the target adds work. With PowerShell and Docker, the local shell parses the command, Docker encodes the arguments as JSON, and Bash parses the script in the container.

Second, a fresh Python process loses the objects from the previous call. Imagine loading a large sales view from a database. I ask which region sold the most, then which products sold best in that region. With a fresh process, I have to reload the data or read back a saved intermediate result.

With a persistent Python REPL, the agent can load the sales data into a DataFrame once, then reuse it for both questions. Code Mode lets the agent send a block of code that filters, groups, and ranks the data on the target. Only the summary comes back.

In ∅ne, Codex talks to the local session manager over MCP. A small worker on the target keeps Bash and Python sessions alive across SSH reconnects.

## 1:55–2:30 · Experiment 1 · Disk and memory

The first experiment measures what each target needs. On the same Alpine base, the full standalone Codex bundle added about **478 MiB**. The ∅ne worker added about **9 MiB**.

With the same Python workload, memory on the target went from about **153 MiB to 22 MiB**. That uses proportional set size, which splits the cost of shared memory across processes. The Codex client stayed on the laptop.

## 2:30–3:20 · Experiment 2 · Command tokens

Next, I gave the agent one new requirement at a time and reran the earlier tests at each checkpoint. Both setups could save files. One started fresh Python over a reused SSH connection, and the other kept the interpreter alive.

Across the first three tasks, both setups passed every checkpoint. The persistent REPL used **4 percent fewer command tokens**.

Inventory was the longest task, with **16 checkpoints and 96 remote calls**. It’s the curve that extends to the right. The REPL used **6.7 percent fewer command tokens** across the two pairs combined. One pair used fewer and the other used more. Both setups also missed some checkpoints.

## 3:20–4:10 · Experiment 3 · Script transport and launch

The last experiment follows the script into Docker. For the same script, sending it through standard input shrank the JSON request from **1,609 bytes to 169 bytes**. The script bytes still crossed the connection through standard input.

I also measured the time until the first Bash statement ran. On one Linux host, warm PowerShell plus Docker took a median of **50 milliseconds**, and the warm ∅ne worker took about **2.3 milliseconds**. That measurement used a local worker socket. A remote connection would add network time.

## 4:10–4:30 · Conclusion

∅ne keeps the agent on the laptop and lets a small remote worker keep Bash and Python sessions alive. That lets later calls reuse data already in memory. In these experiments, the biggest gains were in disk and memory on the target. The command-token savings varied by task. Thank you.
