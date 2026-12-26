import { atom, read, update } from 'claude-code'
import type { AgentInfo, EngineInterface, Register } from 'claude-code'

import type { AgentRow, AgentState, Board, Todo, TodoItem } from '../types'
import { wordsFor, type Words } from './words'

// The state of each agent comes from Claude Code. Requests, titles and the line of an agent
// come from the file Rulebook keeps beside the journal, so nothing here has to be kept by hand.
const PANE = 'rulebook'
const TITLE = 'Rulebook'
const COLUMNS = 46
const PERIOD_MS = 4000
const SILENT_AFTER = 10
const QUEUE_SHOWN = 12
const DONE_SHOWN = 6

const EMPTY: Board = { agents: [], todo: null }
const board = atom({ plugin: 'rulebook', key: 'board' } as const, EMPTY, { shape: 'board-1' })
const isWhole = atom({ plugin: 'rulebook', key: 'isWhole' } as const, false)

const ORDER: readonly AgentState[] = ['failed', 'working', 'waiting', 'finished']
const COLOR = { working: 'success', waiting: 'warning', finished: 'subtle', failed: 'error' } as const

function stateOf(agent: AgentInfo): AgentState {
  if (agent.status === 'failed' || agent.status === 'killed') return 'failed'
  if (agent.status === 'completed') return 'finished'
  if (agent.status === 'waiting' || agent.status === 'idle') return 'waiting'
  return 'working'
}

const cut = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** The same rule as `isOn` in Rulebook's journal.ts. */
function isOn(item: TodoItem, agent: AgentRow): boolean {
  if (new RegExp(`\\b${item.id}\\b`).test(agent.task)) return true
  if (agent.name === '' || item.said === undefined) return false
  const name = agent.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const before = agent.name.includes('-') ? '(?:^|[^\\w-])' : '\\bagente? '
  return new RegExp(`${before}${name}(?![\\w-])`, 'i').test(item.said)
}

const nameOf = (item: TodoItem): string => cut(item.title ?? item.text, 110)

const lastCall = new Map<string, number>()
let shown = ''

async function readTodo($: EngineInterface): Promise<Todo | null> {
  try {
    const file = `${await $.session.root()}/.rulebook/sessions/${await $.session.id()}.todo.json`
    return JSON.parse(await $.fs.read(file)) as Todo
  } catch {
    // No prompt yet, a project without Rulebook, or a write under way: the next round reads it.
    return null
  }
}

async function load($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const before = await read($, board)
  const todo = (await readTodo($)) ?? before.todo
  const minutes = (since: number): number => Math.max(0, Math.floor((now - since) / 60_000))
  const agents = (await $.agent.list())
    .filter(a => !a.parentId)
    .map((a): AgentRow => {
      const seen = lastCall.get(a.id)
      const line = todo?.agents[a.name ?? '']
      return {
        id: a.id,
        name: a.name ?? '',
        task: a.description,
        title: cut(a.description.replace(/^r\d+(, ?r\d+)*: */, ''), 80),
        line: line ?? '',
        state: stateOf(a),
        minutes: minutes(a.startTime),
        silent: seen === undefined ? null : minutes(seen),
      }
    })
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.minutes - b.minutes)
  const next: Board = { agents, todo }
  const text = JSON.stringify(next)
  if (text === shown) return
  shown = text
  await update($, board, () => next)
}

const time = (minutes: number, words: Words): string =>
  minutes < 1
    ? words.justNow
    : minutes < 60
      ? `${minutes} min`
      : `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'panel',
      description: 'Open the Rulebook panel: agents, what waits for you, what is still to do',
    })
    // A script (`claude -p`) has nobody to look at it.
    if (e.isInteractive) {
      void $.ui.open({ id: PANE, title: TITLE, columns: COLUMNS })
      void load($)
      $.clock.every(PERIOD_MS, () => load($))
    }
    return next(e)
  })

  on('command.run', { command: 'panel' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE, columns: COLUMNS })
    await load($)
    return { text: wordsFor((await read($, board)).todo?.locale).opened }
  })

  on('tool.call', async ($, e, next) => {
    if (e.agentId) lastCall.set(e.agentId, await $.clock.now())
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Progress, Text } = $.ui.resolve(e)
    const { agents, todo } = await read($, board)
    const whole = await read($, isWhole)
    const words = wordsFor(todo?.locale)

    const open = todo?.open ?? []
    const waiting = open.filter(r => r.waiting !== undefined)
    // What the operator asked for comes before the steps the agent noted for itself.
    const live = agents.filter(a => a.state !== 'finished')
    const rest = open.filter(r => r.waiting === undefined)
    const owned = rest.flatMap(r => {
      const its = live.filter(a => a.state !== 'failed' && isOn(r, a))
      return its.length > 0 ? [{ item: r, who: its.map(a => a.name || a.title).join(', ') }] : []
    })
    const free = rest.filter(r => !owned.some(o => o.item === r))
    const queue = [...free.filter(r => r.typed), ...free.filter(r => !r.typed)]
    const listed = whole ? queue : queue.slice(0, QUEUE_SHOWN)
    const finished = agents.filter(a => a.state === 'finished')
    const closed = todo?.closed ?? 0
    const total = closed + open.length

    return (
      <Box flexDirection="column" gap={1}>
        {total > 0 && (
          <Progress label={words.done} value={closed} max={total} valueText={`${closed}/${total}`} />
        )}

        {waiting.length > 0 && (
          <Box flexDirection="column">
            <Text bold color="claude">
              {words.waitsForYou} ({waiting.length})
            </Text>
            {waiting.map(r => (
              <Text>? {cut(r.waiting === r.text ? nameOf(r) : (r.waiting ?? ''), 220)}</Text>
            ))}
          </Box>
        )}

        <Box flexDirection="column">
          <Text bold>
            {words.agents} ({live.length})
          </Text>
          {live.length === 0 && <Text dimColor>{words.noAgent}</Text>}
          {live.map(a => (
            <Box key={a.id} flexDirection="column">
              <Text>
                <Text color={COLOR[a.state]}>●</Text> {a.title}
              </Text>
              {a.line !== '' && <Text>{a.line}</Text>}
              <Text dimColor>
                {words[a.state]} · {time(a.minutes, words)}
                {a.state === 'working' && a.silent !== null && a.silent >= SILENT_AFTER
                  ? ` · ${words.silent} ${time(a.silent, words)}`
                  : ''}
              </Text>
            </Box>
          ))}
        </Box>

        {owned.length > 0 && (
          <Box flexDirection="column">
            <Text bold>
              {words.underWay} ({owned.length})
            </Text>
            {owned.map(({ item, who }) => (
              <Text>
                ◐ {nameOf(item)} <Text dimColor>· {who}</Text>
              </Text>
            ))}
          </Box>
        )}

        {queue.length > 0 && (
          <Box flexDirection="column">
            <Text bold>
              {words.toDo} ({queue.length})
            </Text>
            {listed.map(r => (
              <Text dimColor={!r.typed}>○ {nameOf(r)}</Text>
            ))}
            {queue.length > QUEUE_SHOWN && (
              <Button key="whole" onPress={() => update($, isWhole, v => !v)}>
                {whole ? words.less : `${words.more} ${queue.length - QUEUE_SHOWN}`}
              </Button>
            )}
          </Box>
        )}

        {(todo?.done.length ?? 0) + finished.length > 0 && (
          <Box flexDirection="column">
            <Text bold dimColor>
              {words.lastDone}
            </Text>
            {finished.slice(0, DONE_SHOWN).map(a => (
              <Text dimColor>✓ {a.title}</Text>
            ))}
            {todo?.done.slice(0, DONE_SHOWN).map(r => <Text dimColor>✓ {cut(r.text, 90)}</Text>)}
          </Box>
        )}

        {todo === null && <Text dimColor>{words.noJournal}</Text>}
      </Box>
    )
  })
}
