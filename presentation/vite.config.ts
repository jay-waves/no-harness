import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import katex from 'katex'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { D2, type Diagram, type Point } from '@d2lang/d2'

const asset = (name: string) => fileURLToPath(new URL(`./assets/${name}`, import.meta.url))
const diagramTheme = fileURLToPath(new URL('./diagrams/theme.d2', import.meta.url))
const palettePath = fileURLToPath(new URL('./styles/index.css', import.meta.url))

function iconData(name: string): string {
  const type = name.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
  return `data:${type};base64,${readFileSync(asset(name)).toString('base64')}`
}

// D2 grids lay out the three columns, but route their cross-column arrows diagonally.
function routeGatewayConnections(diagram: Diagram) {
  const shapes = new Map(diagram.shapes.map(shape => [shape.id, shape]))
  for (const connection of diagram.connections) {
    const source = shapes.get(connection.src)
    const target = shapes.get(connection.dst)
    if (!source || !target || source.pos.x + source.width >= target.pos.x) continue

    const start = { x: source.pos.x + source.width, y: source.pos.y + source.height / 2 }
    const end = { x: target.pos.x, y: target.pos.y + target.height / 2 }
    const joinsGateway = connection.dst === 'core.gateway'
    if (joinsGateway) {
      // Preserve the separate entry points assigned by D2 to the four device links.
      const lastPoint: Point | undefined = connection.route.at(-1)
      if (lastPoint) end.y = lastPoint.y
    }

    const gap = end.x - start.x
    const offset = joinsGateway ? Math.min(gap / 4, Math.abs(start.y - end.y) * 0.4) : 0
    const bendX = start.x + gap / 2 + offset
    connection.route = [
      start,
      { x: bendX, y: start.y },
      { x: bendX, y: end.y },
      end,
    ]
    connection.isCurve = false
    connection.borderRadius = 10
  }
}

function renderDiagrams(): Plugin {
  return {
    name: 'render-d2-diagrams',
    enforce: 'pre',
    async load(id) {
      if (!id.endsWith('.d2?diagram')) return
      const path = id.slice(0, -8)
      this.addWatchFile(path)
      this.addWatchFile(diagramTheme)
      this.addWatchFile(palettePath)
      const styles = readFileSync(palettePath, 'utf8')
      const colors = Object.fromEntries([...styles.matchAll(/--(?:tol-|color-)(\w+): (#[\da-f]+);/gi)].map(([, name, color]) => [name, color]))
      // A theme token such as #@teal/13 blends 13% teal into white.
      const theme = readFileSync(diagramTheme, 'utf8').replace(/#@(\w+)(?:\/(\d+))?/g, (_, name: string, strength?: string) => {
        const color = colors[name]
        if (!color) throw new Error(`Missing D2 palette color: ${name}`)
        if (!strength) return color
        const mix = Number(strength) / 100
        return '#' + [1, 3, 5].map(offset => {
          const channel = Number.parseInt(color.slice(offset, offset + 2), 16)
          return Math.round(255 + (channel - 255) * mix).toString(16).padStart(2, '0')
        }).join('')
      })
      const renderer = new D2()
      try {
        const compiled = await renderer.compile(theme + '\n' + readFileSync(path, 'utf8'), {
          layout: 'elk', pad: 16, noXMLTag: true,
        })
        if (path.endsWith('/gateway.d2')) routeGatewayConnections(compiled.diagram)
        const svg = (await renderer.render(compiled.diagram, compiled.renderOptions))
          .replace(/https:\/\/deck-icons\.invalid\/([\w-]+\.(?:svg|png))/g, (_, name: string) => {
            this.addWatchFile(asset(name))
            return iconData(name)
          })
          .replace(/@font-face\s*\{[^}]*\}/g, '')
          .replace(/<svg\b[^>]*>/, tag => `${tag}<style>text { font-family: Georgia, "Times New Roman", serif !important; } .text-italic { font-style: italic; } .zone > text, .group-title > text { font-weight: 700; font-style: italic; }</style>`)
        return `export default ${JSON.stringify(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`)}`
      } finally {
        await renderer.dispose()
      }
    },
  }
}

// Only the authored deck is transformed. KaTeX never enters the browser module graph.
function prerenderMath(): Plugin {
  return {
    name: 'prerender-slide-math',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('/slides.md?raw')) return
      const path = id.slice(0, -4)
      this.addWatchFile(path)
      const markdown = readFileSync(path, 'utf8')
      // Keep code fences literal; display math uses standalone $$ lines.
      const branded = markdown.replace(/brand-icon:([\w-]+\.(?:svg|png))/g, (_, name: string) => {
        this.addWatchFile(asset(name))
        return iconData(name)
      })
      const rendered = branded.replace(/(^```[^\n]*\n[\s\S]*?^```\s*$)|^\$\$\r?\n([\s\S]*?)^\$\$\s*$/gm, (block, fence, formula) => {
        if (fence) return block
        return `<div class="equation">${katex.renderToString(formula.trim(), {
          displayMode: true,
          output: 'htmlAndMathml',
          throwOnError: true,
          strict: 'error',
          trust: false,
        })}</div>\n`
      })
      return `export default ${JSON.stringify(rendered)}`
    },
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/katex/dist/katex.css')) return
      // Supported modern browsers use WOFF2; avoid shipping duplicate WOFF/TTF fonts.
      return code.replace(/,\s*url\([^)]*\.(?:woff|ttf)\)\s*format\("[^"]*"\)/g, '')
    },
  }
}

function checkpointTokens(): Plugin {
  return {
    name: 'checkpoint-tokens',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('?checkpoint-tokens')) return
      const path = id.split('?')[0]
      this.addWatchFile(path)
      const { trials } = JSON.parse(readFileSync(path, 'utf8')) as {
        trials: { task: string; mode: string; pair: number; stages: { command_tokens: number }[] }[]
      }
      return `export default ${JSON.stringify(trials.map(({ task, mode, pair, stages }) => ({
        task, mode, pair, tokens: stages.map(stage => stage.command_tokens),
      })))}`
    },
  }
}

export default defineConfig(({ mode }) => ({
  server: { fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  base: './',
  plugins: [renderDiagrams(), prerenderMath(), checkpointTokens(), react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}))
