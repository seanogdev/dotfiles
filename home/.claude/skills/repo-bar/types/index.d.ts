export type Repo = { root: string; branch: string; isWorktree: boolean; github: string | null }
export type Checks = { passed: number; failed: number; pending: number }
export type Pr = {
  number: number
  title: string
  url: string
  state: string
  review: string
  checks: Checks
  comments: number
}
export type Limit = { label: string; percent: number; resets: string }

declare module 'claude-code' {
  interface PluginState {
    'repo-bar': { repo: Repo | null; ports: number[]; limits: Limit[]; pr: Pr | null }
  }
}
