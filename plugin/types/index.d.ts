/** What Rulebook keeps beside the journal of a session: `.rulebook/sessions/<id>.todo.json`. */
export interface Todo {
  readonly at: string
  readonly locale?: string
  readonly open: readonly TodoItem[]
  readonly done: readonly { readonly id: string; readonly text: string }[]
  readonly closed: number
  readonly agents: Readonly<Record<string, string>>
}

export interface TodoItem {
  readonly id: string
  readonly text: string
  /** The operator's own words, as opposed to a step the agent registered. */
  readonly typed: boolean
  readonly title?: string
  /** All that was said about it, in the agent's words. */
  readonly said?: string
  readonly waiting?: string
}

export type AgentState = 'failed' | 'working' | 'waiting' | 'finished'

export interface AgentRow {
  readonly id: string
  readonly name: string
  /** As it was started; it may name the request, "r3: …". */
  readonly task: string
  readonly title: string
  readonly line: string
  readonly state: AgentState
  readonly minutes: number
  /** Minutes since its last tool call; null before the first one was seen. */
  readonly silent: number | null
}

export interface Board {
  readonly agents: readonly AgentRow[]
  readonly todo: Todo | null
}

declare module 'claude-code' {
  interface PluginState {
    rulebook: {
      board: Shaped<Board>
      isWhole: boolean
    }
  }
}
