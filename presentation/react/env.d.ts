/// <reference types="vite/client" />

declare module '*?checkpoint-tokens' {
  const trials: { task: string; mode: string; pair: number; tokens: number[] }[]
  export default trials
}
