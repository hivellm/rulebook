import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'rulebook',
  component: 'Pane',
  requestId: 'rulebook',
  props: {
    title: 'Rulebook',
    isFocused: false,
    bodyColumns: 46,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const agent = (id: string, name: string, status: string) => ({
  id,
  name,
  status,
  taskStatus: status === 'waiting' ? 'completed' : status,
  description: name === 'build' ? 'r42: task of build' : `task of ${name}`,
  type: 'implementer',
  kind: 'local_agent',
  label: name,
  startTime: 0,
  cwd: '/',
  tokenCount: 0,
})

const request = (n: number) => ({ id: `r${n}`, text: `request number ${n}`, typed: n % 2 === 0 })

const TODO = {
  at: '2026-01-01T00:00:00.000Z',
  locale: 'en-US',
  open: [
    { id: 'r40', text: 'publish', typed: true, waiting: 'May I publish?' },
    { id: 'r41', text: 'move the message to the footer', typed: true, title: 'Footer bar' },
    { id: 'r42', text: 'paint the cover', typed: true },
    { id: 'r43', text: 'port the grammar', typed: true, said: 'agent parser does it\nhalf way' },
    ...Array.from({ length: 20 }, (_, i) => request(i + 1)),
  ],
  done: [{ id: 'r39', text: 'new cover' }],
  closed: 11,
  agents: { parser: 'reading the grammar' },
}

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
  test(`shows agents, questions, queue and what is done on ${surface}`, async ($, on) => {
    mock.clock(on)
    on('command.register', () => ({ value: { command: 'panel' } }))
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('command.run', () => ({ text: '' }))
    on('session.id', () => ({ value: 'abc' }))
    on('session.root', () => ({ value: '/p' }))
    on('fs.read', (_, e) => {
      expect(e.path.replaceAll('\\', '/')).toContain('/p/.rulebook/sessions/abc.todo.json')
      return { value: JSON.stringify(TODO) }
    })
    on('agent.list', () => ({
      value: [
        agent('a1', 'parser', 'running'),
        agent('a2', 'docs', 'completed'),
        agent('a3', 'build', 'waiting'),
      ] as never,
    }))

    await $.session.start({ cwd: '/', surface, isInteractive: true })
    await $.command.run({ command: 'panel', args: '' } as never)

    const ui = await $.ui.mount({ ...PANE, surface })
    const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
    expect(await has(/May I publish\?/)).toBe(true)
    expect(await has(/Agents \(2\)/)).toBe(true)
    expect(await has(/reading the grammar/)).toBe(true)
    expect(await has(/✓ task of docs/)).toBe(true)
    expect(await has(/✓ new cover/)).toBe(true)
    expect(await has(/Under way \(2\)/)).toBe(true)
    expect(await has(/◐ paint the cover · build/)).toBe(true)
    expect(await has(/◐ port the grammar · parser/)).toBe(true)
    expect(await has(/^○ paint the cover/)).toBe(false)
    expect(await has(/To do, nobody on it yet \(21\)/)).toBe(true)
    // By title where there is one; the operator's own requests first.
    expect(await has(/○ Footer bar/)).toBe(true)
    expect(await has(/○ request number 20/)).toBe(true)
    expect(await has(/○ request number 19/)).toBe(false)
    await ui.press({ key: 'whole' })
    expect(await has(/○ request number 19/)).toBe(true)
    await ui.unmount()
  })
}
