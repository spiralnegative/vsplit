import type { CommandRunInput, SessionMessage } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { USAGE, nthLastReply, parseArgs, titleFrom } from '../hooks/register'

const said = (role: 'user' | 'assistant', text: string): SessionMessage => ({ role, text, toolUses: [] })

// What the engine stamps on a command the person typed in the fullscreen TUI.
const typed = (command: string, args: string): CommandRunInput => ({
  command,
  args,
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
})

const TRANSCRIPT: SessionMessage[] = [
  said('user', 'how do I deploy?'),
  said('assistant', '## Deploy steps\n\n1. `bin/deploy staging`\n2. Check Sentry'),
  said('user', 'and rollback?'),
  said('assistant', 'Rollback: `bin/rollback`.'),
  said('assistant', ''),
]

const pane = (requestId: string) =>
  ({
    plugin: 'vsplit',
    surface: 'terminal',
    component: 'Pane',
    requestId,
    props: {
      title: 'pin',
      isFocused: false,
      bodyColumns: 40,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 20 },
      view: {},
    },
  }) as const

test('titles come from the first heading, else the first line', () => {
  expect(titleFrom('## Deploy steps\n\nbody')).toBe('Deploy steps')
  expect(titleFrom('Rollback: `bin/rollback`.')).toBe('Rollback: bin/rollback')
  expect(titleFrom('A very long first line that will not fit in a tab')).toBe('A very long first line …')
  expect(titleFrom('```\n```')).toBe('Pin')
})

test('parseArgs reads n, close and close all, and nothing else', () => {
  expect(parseArgs('')).toEqual({ kind: 'pin', n: 1 })
  expect(parseArgs('  3 ')).toEqual({ kind: 'pin', n: 3 })
  expect(parseArgs('0')).toEqual({ kind: 'pin', n: 1 })
  expect(parseArgs('close')).toEqual({ kind: 'close', isAll: false })
  expect(parseArgs('Close ALL')).toEqual({ kind: 'close', isAll: true })
  expect(parseArgs('close 2')).toEqual({ kind: 'usage' })
  expect(parseArgs('3 4')).toEqual({ kind: 'usage' })
  expect(parseArgs('help')).toEqual({ kind: 'usage' })
})

test('nthLastReply skips user turns and empty assistant messages', () => {
  expect(nthLastReply(TRANSCRIPT, 1)).toBe('Rollback: `bin/rollback`.')
  expect(nthLastReply(TRANSCRIPT, 2)).toContain('Deploy steps')
  expect(nthLastReply(TRANSCRIPT, 3)).toBe('')
})

test('/vsplit 2 opens a tab that draws that reply; /vsplit close all closes it', async ($, on) => {
  const opened: string[] = []
  const closed: string[] = []
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.messages', () => ({ value: TRANSCRIPT }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    closed.push(e.id)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect((await $.command.run(typed('vsplit', '2'))).text).toBe('Pinned "Deploy steps".')
  expect((await $.command.run(typed('vsplit', '2'))).text).toBe('Already pinned, showing "Deploy steps".')
  expect(opened.length).toBe(2)
  expect(opened[0]).toBe(opened[1])

  const ui = await $.ui.mount(pane(opened[0] ?? ''))
  expect((await ui.find({ type: 'Text', text: /pinned · Deploy steps/ }))?.text).toBe('pinned · Deploy steps')
  await ui.unmount()

  expect((await $.command.run(typed('vsplit', 'close all'))).text).toBe('Unpinned "Deploy steps".')
  expect(closed).toEqual([opened[0]])
  expect((await $.command.run(typed('vsplit', 'close'))).text).toBe('Nothing is pinned.')
})

test('/vsplit with no reply says so', async ($, on) => {
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.messages', () => ({ value: [said('user', 'hi')] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect((await $.command.run(typed('vsplit', ''))).text).toBe('No reply to pin yet.')
  expect((await $.command.run(typed('vsplit', 'nope'))).text).toBe(USAGE)
})
