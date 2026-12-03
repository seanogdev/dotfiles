export type Repo = { root: string; branch: string; isWorktree: boolean; github: string | null }
export type Limit = { label: string; percent: number; resets: string }

declare module 'claude-code' {
  interface PluginState {
    'repo-bar': { repo: Repo | null; ports: number[]; limits: Limit[] }
  }
}
