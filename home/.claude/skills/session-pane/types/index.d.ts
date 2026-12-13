export type Repo = { root: string; branch: string; isDefault: boolean; isWorktree: boolean; github: string | null }
export type ChangeStatus = 'M' | 'A' | 'D' | '?' | 'R' | 'U'
export type Change = { path: string; status: ChangeStatus; added: number; removed: number }
export type Session = { id: string; pid?: number; name: string; cwd: string; state: string; isCurrent?: boolean }
export type SkillRun = 'queued' | 'running'
export type Checks = { passed: number; failed: number; pending: number }
export type Pr = {
  number: number
  title: string
  url: string
  state: string
  review: string
  checks: Checks
  failing: string[]
  comments: number
  additions: number
  deletions: number
  files: number
  merge: string
}

export type Review = {
  number: number
  title: string
  url: string
  repo: string
  author: string
  updatedAt: string
  isDraft: boolean
  summary: string | null
}

export type ReviewScope = 'me' | 'teams'
export type PanelId = 'pr' | 'changes' | 'skills' | 'workspace' | 'terminal' | 'sessions' | 'reviews'
export type ReviewLists = Record<ReviewScope, Review[] | null>

declare module 'claude-code' {
  interface PluginState {
    'session-pane': { repo: Repo | null; ports: number[]; changes: Change[]; skills: Record<string, SkillRun>; pr: Shaped<Pr | null>; sessions: Session[]; ending: boolean; reviews: Shaped<ReviewLists>; reviewScope: ReviewScope; collapsed: PanelId[] }
  }
}
