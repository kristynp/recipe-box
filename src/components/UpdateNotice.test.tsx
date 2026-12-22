// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UPDATE_CHECK_MS, useAppUpdate, type WorkerContainer } from '../hooks/useAppUpdate'
import { SKIP_WAITING } from '../lib/serviceWorker'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'
import { UpdateNotice } from './UpdateNotice'

beforeEach(copyIndexHtmlLangAndTitle)
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function inPage(ready: boolean, onReload = () => {}) {
  return (
    <main>
      <button type="button">Something being edited</button>
      <UpdateNotice ready={ready} onReload={onReload} />
    </main>
  )
}

describe('UpdateNotice', () => {
  it('is an empty status region until a new version is ready', async () => {
    render(inPage(false))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(screen.queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('shows one line with a Reload button, without taking focus', async () => {
    const onReload = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(inPage(false, onReload))
    const editing = screen.getByRole('button', { name: 'Something being edited' })
    editing.focus()
    rerender(inPage(true, onReload))
    expect(screen.getByRole('status')).toHaveTextContent('A new version is ready. Reload')
    expect(editing).toHaveFocus()
    expect(onReload).not.toHaveBeenCalled()
    expect(await axeViolations()).toEqual([])

    await user.tab()
    expect(screen.getByRole('button', { name: 'Reload' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onReload).toHaveBeenCalledOnce()
  })
})

/** A stand-in for a service worker: a state and the messages posted to it. */
class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installing'
  messages: unknown[] = []
  postMessage(message: unknown) {
    this.messages.push(message)
  }
  setState(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

class FakeRegistration extends EventTarget {
  waiting: FakeWorker | null = null
  installing: FakeWorker | null = null
  update = vi.fn(() => Promise.resolve())
  /** A new version starts installing. */
  find(worker: FakeWorker) {
    this.installing = worker
    this.dispatchEvent(new Event('updatefound'))
  }
}

class FakeContainer extends EventTarget {
  controller: object | null
  registration = new FakeRegistration()
  register = vi.fn(() => Promise.resolve(this.registration))
  constructor(controlled: boolean) {
    super()
    this.controller = controlled ? {} : null
  }
}

function setUp(controlled = true) {
  const container = new FakeContainer(controlled)
  const reload = vi.fn()
  const hook = renderHook(() =>
    useAppUpdate({ container: container as unknown as WorkerContainer, base: '/recipe-box/', reload }),
  )
  return { container, reload, hook, registration: container.registration }
}

async function settle() {
  await act(async () => {})
}

describe('useAppUpdate', () => {
  it('registers the worker under the base, with the base as its scope', async () => {
    const { container } = setUp()
    await settle()
    expect(container.register).toHaveBeenCalledWith('/recipe-box/sw.js', { scope: '/recipe-box/' })
  })

  it('does nothing without service workers (development builds, old browsers)', () => {
    const { result } = renderHook(() => useAppUpdate({ container: null }))
    expect(result.current.ready).toBe(false)
  })

  it('is ready once a new version has installed, and never reloads by itself', async () => {
    const { registration, hook, reload } = setUp()
    await settle()
    const worker = new FakeWorker()
    act(() => registration.find(worker))
    expect(hook.result.current.ready).toBe(false)
    act(() => worker.setState('installed'))
    expect(hook.result.current.ready).toBe(true)
    expect(reload).not.toHaveBeenCalled()
    expect(worker.messages).toEqual([])
  })

  it('is ready at once when a new version was already waiting', async () => {
    const container = new FakeContainer(true)
    const waiting = new FakeWorker()
    waiting.state = 'installed'
    container.registration.waiting = waiting
    const { result } = renderHook(() => useAppUpdate({ container: container as unknown as WorkerContainer, base: '/' }))
    await settle()
    expect(result.current.ready).toBe(true)
  })

  it('stays quiet on a first visit, when the first version installs', async () => {
    const { registration, hook } = setUp(false)
    await settle()
    const worker = new FakeWorker()
    act(() => registration.find(worker))
    act(() => worker.setState('installed'))
    expect(hook.result.current.ready).toBe(false)
  })

  it('on Reload, lets the new version take over, then reloads once', async () => {
    const { registration, hook, reload, container } = setUp()
    await settle()
    const worker = new FakeWorker()
    act(() => registration.find(worker))
    act(() => worker.setState('installed'))
    act(() => hook.result.current.reload())
    expect(worker.messages).toEqual([SKIP_WAITING])
    expect(reload).not.toHaveBeenCalled()
    act(() => {
      container.dispatchEvent(new Event('controllerchange'))
      container.dispatchEvent(new Event('controllerchange'))
    })
    expect(reload).toHaveBeenCalledOnce()
    act(() => hook.result.current.reload())
    expect(worker.messages).toEqual([SKIP_WAITING])
  })

  it("doesn't reload when another tab lets the new version take over", async () => {
    const { registration, reload, container } = setUp()
    await settle()
    const worker = new FakeWorker()
    act(() => registration.find(worker))
    act(() => worker.setState('installed'))
    act(() => {
      container.dispatchEvent(new Event('controllerchange'))
    })
    expect(reload).not.toHaveBeenCalled()
  })

  it('just reloads if the new version already took over elsewhere', async () => {
    const { registration, hook, reload } = setUp()
    await settle()
    const worker = new FakeWorker()
    act(() => registration.find(worker))
    act(() => worker.setState('installed'))
    act(() => worker.setState('activated'))
    act(() => hook.result.current.reload())
    expect(worker.messages).toEqual([])
    expect(reload).toHaveBeenCalledOnce()
  })

  it('reloads anyway if the new version fails to take over, so the button never goes dead', async () => {
    const { registration, hook, reload, container } = setUp()
    await settle()
    const worker = new FakeWorker()
    act(() => registration.find(worker))
    act(() => worker.setState('installed'))
    act(() => hook.result.current.reload())
    act(() => worker.setState('redundant'))
    expect(reload).toHaveBeenCalledOnce()
    act(() => {
      container.dispatchEvent(new Event('controllerchange'))
    })
    expect(reload).toHaveBeenCalledOnce()
  })

  it('looks for a new version when the app is shown again, at most once an hour', async () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const { registration } = setUp()
    await settle()
    const show = () =>
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
    show()
    expect(registration.update).not.toHaveBeenCalled()
    now += UPDATE_CHECK_MS
    show()
    show()
    expect(registration.update).toHaveBeenCalledOnce()
    now += UPDATE_CHECK_MS - 1
    show()
    expect(registration.update).toHaveBeenCalledOnce()
    now += 1
    show()
    expect(registration.update).toHaveBeenCalledTimes(2)
  })

  it("doesn't look for a new version while offline", async () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { registration } = setUp()
    await settle()
    now += UPDATE_CHECK_MS
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(registration.update).not.toHaveBeenCalled()
  })
})
