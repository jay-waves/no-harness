import { scaleLinear } from '@visx/scale'
import { Area, LinePath } from '@visx/shape'
import baselineTrials from '../../experiments/results/evolution.json?checkpoint-tokens'
import inventoryTrials from '../../experiments/results/inventory-evolution.json?checkpoint-tokens'

const trials = [...baselineTrials, ...inventoryTrials]
const labels = [
  { id: 'ledger', name: 'Ledger', color: 'var(--tol-indigo)' },
  { id: 'configuration', name: 'Configuration', color: 'var(--tol-teal)' },
  { id: 'telemetry', name: 'Telemetry', color: 'var(--tol-rose)' },
  { id: 'inventory', name: 'Inventory', color: 'var(--tol-olive)' },
]
const total = (tokens: number[]) => tokens.reduce((sum, count) => sum + count, 0)
const tasks = labels.map(({ id, ...label }) => {
  const sshRuns = trials.filter(trial => trial.task === id && trial.mode === 'ssh')
  const pairs = sshRuns.map(ssh => {
    const repl = trials.find(trial => trial.task === id && trial.mode === 'one' && trial.pair === ssh.pair)
    if (!repl || repl.tokens.length !== ssh.tokens.length) {
      throw new Error(`Missing matching checkpoint data for ${id}, pair ${ssh.pair}`)
    }
    return { number: ssh.pair, ssh: ssh.tokens, repl: repl.tokens }
  })
  const points = pairs[0].ssh.map((_, index) => {
    const changes = pairs.map(({ ssh, repl }) =>
      100 * (total(repl.slice(0, index + 1)) / total(ssh.slice(0, index + 1)) - 1),
    )
    return {
      checkpoint: index + 1,
      changes,
      low: Math.min(...changes),
      mean: total(changes) / changes.length,
      high: Math.max(...changes),
    }
  })
  return {
    ...label,
    points,
    runs: pairs.map(({ number }, index) => ({
      number,
      points: points.map(({ checkpoint, changes }) => ({ checkpoint, change: changes[index] })),
    })),
    ssh: total(pairs.map(pair => total(pair.ssh))),
    repl: total(pairs.map(pair => total(pair.repl))),
  }
})
const checkpointCount = Math.max(...tasks.map(task => task.points.length))
const checkpoints = Array.from({ length: checkpointCount }, (_, index) => index + 1)
const count = new Intl.NumberFormat('en-US')

const left = 58
const right = 496
const top = 55
const bottom = 255
const axisMax = 20
const axisMin = -40
const ticks = [-40, -30, -20, -10, 0, 10, axisMax]
const clipped = tasks.flatMap(task => task.runs.flatMap(run =>
  run.points.filter(point => point.change > axisMax).map(point => ({ ...point, task })),
))
const x = scaleLinear({ domain: [1, checkpoints.length], range: [left, right] })
const y = scaleLinear({ domain: [axisMin, axisMax], range: [bottom, top] })

function TokenPlot() {
  return <>
    {ticks.map(tick => <g key={tick}>
      <line x1={left} x2={right} y1={y(tick)} y2={y(tick)}
        stroke={tick === 0 ? 'var(--color-text)' : 'var(--color-border)'}
        strokeDasharray={tick === 0 ? '4 4' : undefined} />
      <text x={left - 8} y={y(tick)} dy=".33em" textAnchor="end">{tick > 0 ? '+' : ''}{tick}%</text>
    </g>)}
    {checkpoints.filter(checkpoint => checkpointCount <= 8 || checkpoint === 1 || checkpoint % 2 === 0).map(checkpoint =>
      <text key={checkpoint} x={x(checkpoint)} y={bottom + 20} textAnchor="middle">{checkpoint}</text>,
    )}
    <defs>
      <clipPath id="evolution-token-plot">
        <rect x="0" y={top} width="510" height={bottom - top} />
      </clipPath>
    </defs>
    <g clipPath="url(#evolution-token-plot)">
      {tasks.map(task => <Area key={task.name} data={task.points}
        x={point => x(point.checkpoint)} y0={point => y(point.low)} y1={point => y(point.high)}
        fill={task.color} fillOpacity={0.12} />)}
      {tasks.map(task => <g key={task.name} stroke={task.color}>
        {task.runs.map(run => <g key={run.number}>
          <LinePath data={run.points} x={point => x(point.checkpoint)}
            y={point => y(point.change)} strokeWidth={1.25} strokeDasharray="4 3" />
          {run.points.map(point => <circle key={point.checkpoint} cx={x(point.checkpoint)}
            cy={y(point.change)} r="2.6" fill="var(--color-background)" strokeWidth="1.25">
            <title>{task.name} · Run {run.number} · Checkpoint {point.checkpoint} · {point.change.toFixed(1)}%</title>
          </circle>)}
        </g>)}
      </g>)}
      {tasks.map(task => <g key={task.name} fill={task.color}>
        <LinePath data={task.points} x={point => x(point.checkpoint)}
          y={point => y(point.mean)} stroke={task.color} strokeWidth={2.5} />
        {task.points.map(point => <circle key={point.checkpoint} cx={x(point.checkpoint)} cy={y(point.mean)} r="3" />)}
      </g>)}
    </g>
    {clipped.map(({ task, change, checkpoint }) => <path key={`${task.name}-${checkpoint}-${change}`}
      transform={`translate(${x(checkpoint)} ${top})`} d="M0 -6 L5 2 H-5 Z" fill={task.color}>
      <title>{task.name} · Checkpoint {checkpoint} · +{change.toFixed(1)}%</title>
    </path>)}
    <text x={left} y="36" fontSize="12">Clipped: {tasks.flatMap(task => {
      const values = clipped.filter(point => point.task === task).map(point => `+${point.change.toFixed(1)}%`)
      return values.length ? [`${task.name} ${values.join(', ')}`] : []
    }).join(' · ')}</text>
  </>
}

export function EvolutionTokens() {
  return <>
    <p>Inventory took 96 remote actions across two paired 16-checkpoint runs.</p>
    <div className="command-comparison evolution-comparison">
      <table aria-label="Total submitted Python tokens by task">
        <thead><tr><th>Task</th><th>SSH</th><th>REPL</th></tr></thead>
        <tbody>
          {tasks.map(task => <tr key={task.name}>
            <td><span className="task-swatch" style={{ backgroundColor: task.color }} />{task.name}</td>
            <td>{count.format(task.ssh)}</td>
            <td>{count.format(task.repl)}</td>
          </tr>)}
          <tr><th scope="row">Total</th><th>{count.format(total(tasks.map(task => task.ssh)))}</th>
            <th>{count.format(total(tasks.map(task => task.repl)))}</th></tr>
        </tbody>
      </table>
      <svg viewBox="0 0 510 303" role="img" aria-label="Percentage change in cumulative REPL tokens versus SSH at each checkpoint. Solid lines show means, dashed lines show individual runs, and shading spans the observed range. Values above plus 20 percent are clipped and labeled.">
        <text x={left} y="18">Cumulative token change vs. SSH</text>
        <TokenPlot />
        <text x="277" y="298" textAnchor="middle">Checkpoint</text>
      </svg>
    </div>
  </>
}
