import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

/**
 * A small React hooks runtime for TaskBoard: persistent hook slots, memoized
 * deps, effects after commit, and the render loop when a state setter runs.
 * It is only enough for the TaskBoard hooks and the element shape the Client
 * builds itself; it is not a general React implementation.
 */
function createHookRuntime() {
  const slots = []
  let cursor = 0
  let dirty = false
  let effects = []

  const React = {
    Fragment: Symbol.for('react.fragment'),
    createElement: (type, props, ...children) => ({
      type,
      props: props || {},
      children: children.flat(Infinity).filter(child =>
        child !== null && child !== undefined && child !== false && child !== true),
    }),
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) {
        slots[index] = {
          kind: 'state',
          value: typeof initial === 'function' ? initial() : initial,
        }
      }
      const slot = slots[index]
      return [slot.value, value => {
        const next = typeof value === 'function' ? value(slot.value) : value
        if (Object.is(next, slot.value)) return
        slot.value = next
        dirty = true
      }]
    },
    useMemo(factory, deps) {
      const index = cursor++
      let slot = slots[index]
      if (slot === undefined) {
        slot = slots[index] = { kind: 'memo', deps, value: factory() }
        return slot.value
      }
      if (depsChanged(slot.deps, deps)) {
        slot.deps = deps
        slot.value = factory()
      }
      return slot.value
    },
    useCallback(callback, deps) {
      const index = cursor++
      let slot = slots[index]
      if (slot === undefined || depsChanged(slot.deps, deps)) {
        slot = slots[index] = { kind: 'callback', deps, value: callback }
      }
      return slot.value
    },
    useEffect(effect, deps) {
      const index = cursor++
      let slot = slots[index]
      if (slot === undefined) slot = slots[index] = { kind: 'effect', deps: undefined, cleanup: undefined }
      if (!depsChanged(slot.deps, deps)) return
      slot.deps = deps
      effects.push({ slot, effect })
    },
    useSyncExternalStore(_subscribe, getSnapshot) {
      return getSnapshot()
    },
  }

  function depsChanged(previous, next) {
    if (previous === undefined || next === undefined) return true
    if (previous.length !== next.length) return true
    for (let index = 0; index < next.length; index += 1) {
      if (!Object.is(previous[index], next[index])) return true
    }
    return false
  }

  let definition
  const window = {
    __ModuleLoader__: { load(value) { definition = value } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    setInterval: () => 0,
    clearInterval: () => {},
  }
  const marker = "    return {\n      inject: ['slots', 'locale', 'uiWorkspace', 'sessions', 'workspaces', 'remote', 'remote.commands', 'uiSession.sessionStatus'],"
  assert.ok(source.includes(marker), 'client export marker')
  const instrumented = source.replace(
    marker,
    `    window.__HOOK_TEST__ = { TaskBoard }\n${marker}`,
  )
  vm.runInNewContext(instrumented, { window, console })
  assert.equal(definition.id, 'dsh-task-board')
  const plugin = definition.factory(() => React)
  void plugin
  const { TaskBoard } = window.__HOOK_TEST__

  let renders = 0
  return {
    get renders() { return renders },
    /** Render until effects and their state updates settle. */
    render(props) {
      for (let pass = 0; pass < 80; pass += 1) {
        cursor = 0
        dirty = false
        effects = []
        const tree = TaskBoard(props)
        for (const item of effects) {
          if (typeof item.slot.cleanup === 'function') item.slot.cleanup()
          const cleanup = item.effect()
          item.slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined
        }
        renders += 1
        if (!dirty) return tree
      }
      throw new Error('hook runtime did not settle')
    },
    unmount() {
      for (const slot of slots) {
        if (slot && slot.kind === 'effect' && typeof slot.cleanup === 'function') slot.cleanup()
      }
    },
  }
}

const t = (key, params) => params
  ? `${key}:${Object.values(params).join(',')}`
  : key

function makeProps({ workspaceState, sessionState, statuses = new Map(), tracker, refresh }) {
  return {
    useSessions: select => select(sessionState),
    useWorkspaces: select => select(workspaceState),
    useSessionStatus: select => select(statuses),
    openSession: () => {},
    refresh,
    tracker,
    stopTask: async () => {},
    t,
  }
}

function fixture() {
  const activity = {
    updatedAt: 500,
    phase: 'thinking',
    phaseSince: 500,
    turn: 1,
    step: 1,
    items: [],
    outcome: null,
  }
  const workspaceState = {
    items: [
      { workspaceId: 'w1', path: '/w1', title: 'One', sessionIds: ['s1'] },
      { workspaceId: 'w2', path: '/w2', title: 'Two', sessionIds: ['s2', 's3'] },
    ],
    archivedSessionIds: ['s3'],
    state: 'ready',
    phase: 'ready',
    error: null,
  }
  const sessionState = {
    phase: 'ready',
    byId: {
      s1: {
        id: 's1', displayTitle: 'Session one', running: true,
        projectionValues: {
          taskBoardActivity: activity,
          agentPreset: 'cordis',
          subagentCatalog: [{ id: 'sub1', mode: 'continuable', label: 'Worker' }],
        },
      },
      sub1: {
        id: 'sub1', displayTitle: 'Worker', running: true,
        projectionValues: { taskBoardActivity: activity, agentPreset: 'standard' },
      },
      s2: { id: 's2', displayTitle: 'Session two', running: true, projectionValues: {} },
      s3: { id: 's3', displayTitle: 'Session three', running: true, projectionValues: {} },
    },
    projectionsBySession: {},
  }
  return { workspaceState, sessionState }
}

test('the board pulls activity projections once per active Workspace and includes subagents', async () => {
  const { workspaceState, sessionState } = fixture()
  let activeWorkspace = 'w1'
  const tracker = {
    getSnapshot: () => activeWorkspace,
    subscribe: () => () => {},
    setActive: id => { activeWorkspace = id },
  }
  const calls = []
  const refresh = async sessionIds => { calls.push([...sessionIds]) }
  const runtime = createHookRuntime()
  try {
    const props = makeProps({ workspaceState, sessionState, tracker, refresh })
    runtime.render(props)
    assert.deepEqual(calls, [['s1', 'sub1']])
    const rendersAfterFirst = runtime.renders

    runtime.render(props)
    assert.equal(calls.length, 1, 'rendering again does not refresh again')
    assert.equal(runtime.renders, rendersAfterFirst + 1)

    activeWorkspace = 'w2'
    runtime.render(props)
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1], ['s2'], 'archived Sessions are not refreshed')
  } finally {
    runtime.unmount()
  }
})

test('the board shows the refresh notice after a failed auto refresh without looping', async () => {
  const { workspaceState, sessionState } = fixture()
  const tracker = { getSnapshot: () => 'w1', subscribe: () => () => {}, setActive: () => {} }
  let calls = 0
  const refresh = async () => { calls += 1; throw new Error('refresh failed') }
  const runtime = createHookRuntime()
  try {
    const props = makeProps({ workspaceState, sessionState, tracker, refresh })
    runtime.render(props)
    await new Promise(resolve => setTimeout(resolve, 0))
    const tree = runtime.render(props)
    assert.equal(calls, 1)
    assert.ok(JSON.stringify(tree).includes('board.refreshFailed'), 'failure notice rendered')
    const settled = runtime.renders
    runtime.render(props)
    assert.equal(calls, 1, 'the failed automatic refresh is not retried in a loop')
    assert.equal(runtime.renders, settled + 1)
  } finally {
    runtime.unmount()
  }
})

test('no automatic projection pull happens before the Session list is ready', () => {
  const { workspaceState, sessionState } = fixture()
  const pendingState = { ...sessionState, phase: 'pending' }
  const tracker = { getSnapshot: () => 'w1', subscribe: () => () => {}, setActive: () => {} }
  const calls = []
  const refresh = async sessionIds => { calls.push([...sessionIds]) }
  const runtime = createHookRuntime()
  try {
    const state = { value: pendingState }
    const props = {
      useSessions: select => select(state.value),
      useWorkspaces: select => select(workspaceState),
      useSessionStatus: select => select(new Map()),
      openSession: () => {},
      refresh,
      tracker,
      stopTask: async () => {},
      t,
    }
    runtime.render(props)
    assert.equal(calls.length, 0)
    state.value = sessionState
    runtime.render(props)
    assert.deepEqual(calls, [['s1', 'sub1']])
  } finally {
    runtime.unmount()
  }
})

test('a failed auto refresh notice is cleared after switching to a healthy Workspace', async () => {
  const { workspaceState, sessionState } = fixture()
  let activeWorkspace = 'w1'
  const tracker = {
    getSnapshot: () => activeWorkspace,
    subscribe: () => () => {},
    setActive: id => { activeWorkspace = id },
  }
  const refresh = async () => {
    if (activeWorkspace === 'w1') throw new Error('first Workspace fails')
  }
  const runtime = createHookRuntime()
  try {
    const props = makeProps({ workspaceState, sessionState, tracker, refresh })
    runtime.render(props)
    await new Promise(resolve => setTimeout(resolve, 0))
    let tree = runtime.render(props)
    assert.ok(JSON.stringify(tree).includes('board.refreshFailed'), 'failure notice shown in w1')

    activeWorkspace = 'w2'
    runtime.render(props)
    await new Promise(resolve => setTimeout(resolve, 0))
    tree = runtime.render(props)
    assert.ok(!JSON.stringify(tree).includes('board.refreshFailed'), 'notice cleared after switching')
  } finally {
    runtime.unmount()
  }
})
