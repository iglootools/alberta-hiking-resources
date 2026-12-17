import assert from 'node:assert/strict'
import { readdir, rm } from 'node:fs/promises'
import { after, describe, it } from 'node:test'
import { createFetcher, fetchJson, fetchUnlessStatus, userCacheDir } from '../fetch.ts'
import { stubFetcher, tempDir } from './support.ts'

describe('fetchUnlessStatus', () => {
  it('answers undefined for the expected status', async () => {
    assert.equal(await fetchUnlessStatus(stubFetcher(() => 404), 'https://x.test/a', 404), undefined)
  })

  it('rethrows any other HTTP status', async () => {
    await assert.rejects(
      fetchUnlessStatus(stubFetcher(() => 500), 'https://x.test/a', 404),
      { name: 'HttpError', status: 500, url: 'https://x.test/a' }
    )
  })

  it('rethrows failures that are not HTTP responses at all', async () => {
    const broken = async () => {
      throw new TypeError('fetch failed')
    }
    await assert.rejects(fetchUnlessStatus(broken, 'https://x.test/a', 404), TypeError)
  })
})

describe('userCacheDir', () => {
  it('uses ~/.cache when XDG_CACHE_HOME is unset', () => {
    assert.equal(userCacheDir('tool', {}, '/home/me'), '/home/me/.cache/alberta-hiking-resources/tool')
  })

  it('uses XDG_CACHE_HOME when it is set', () => {
    assert.equal(userCacheDir('tool', { XDG_CACHE_HOME: '/var/cache/me' }, '/home/me'), '/var/cache/me/alberta-hiking-resources/tool')
  })

  it('ignores a relative or empty XDG_CACHE_HOME, as the specification requires', () => {
    assert.equal(userCacheDir('tool', { XDG_CACHE_HOME: 'cache' }, '/home/me'), '/home/me/.cache/alberta-hiking-resources/tool')
    assert.equal(userCacheDir('tool', { XDG_CACHE_HOME: '' }, '/home/me'), '/home/me/.cache/alberta-hiking-resources/tool')
  })
})

describe('createFetcher', async () => {
  const cacheDir = await tempDir()
  after(() => rm(cacheDir, { recursive: true, force: true }))

  // A clock that jumps a second per reading, so the throttle never sleeps.
  let tick = 0
  const now = () => (tick += 1000)

  it('turns a non-2xx response into an HttpError carrying its status', async () => {
    const fetchImpl = async () => new Response('', { status: 503, statusText: 'Unavailable' })
    await assert.rejects(
      createFetcher(cacheDir, { now, fetchImpl })('https://x.test/down'),
      { name: 'HttpError', status: 503, url: 'https://x.test/down' }
    )
  })

  it('keeps an API key out of a failure it reports', async () => {
    const fetchImpl = async () => new Response('', { status: 403, statusText: 'Forbidden' })
    await assert.rejects(
      createFetcher(cacheDir, { now, fetchImpl })('https://x.test/api?part=id&key=SECRET&max=5'),
      (error: Error & { url: string }) => {
        assert.equal(error.url, 'https://x.test/api?part=id&key=REDACTED&max=5')
        assert.doesNotMatch(error.message, /SECRET/)
        return true
      }
    )
  })

  it('gives up on a host that stalls, naming the URL', async () => {
    // Answers only when aborted, as a stalled connection does.
    const fetchImpl = async (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)))
    await assert.rejects(
      createFetcher(cacheDir, { now, fetchImpl, timeoutMs: 10 })('https://x.test/stalls'),
      { name: 'RequestTimeoutError', url: 'https://x.test/stalls', timeoutMs: 10 }
    )
  })

  it('reports a request that got no response, naming the URL and keeping fetch\'s error', async () => {
    const refused = new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED') })
    const fetchImpl = async () => {
      throw refused
    }
    await assert.rejects(
      createFetcher(cacheDir, { now, fetchImpl })('https://x.test/down?key=SECRET'),
      { name: 'RequestFailedError', kind: 'request-failed', url: 'https://x.test/down?key=REDACTED', cause: refused }
    )
  })

  it('serves a repeat request from the cache', async () => {
    let calls = 0
    const fetchImpl = async () => {
      calls += 1
      return new Response('hello')
    }
    const fetchText = createFetcher(cacheDir, { now, fetchImpl })
    assert.equal(await fetchText('https://x.test/cached'), 'hello')
    assert.equal(await fetchText('https://x.test/cached'), 'hello')
    assert.equal(calls, 1)
  })

  it('leaves only the complete entry in the cache once a response is written', async () => {
    const dir = await tempDir()
    after(() => rm(dir, { recursive: true, force: true }))
    await createFetcher(dir, { now, fetchImpl: async () => new Response('whole') })('https://x.test/whole')
    const entries = await readdir(dir)
    assert.equal(entries.length, 1)
    assert.match(entries[0]!, /^[0-9a-f]{32}\.html$/)
  })

  it('does not cache a failure', async () => {
    const before = (await readdir(cacheDir)).length
    const fetchImpl = async () => new Response('', { status: 500 })
    await assert.rejects(createFetcher(cacheDir, { now, fetchImpl })('https://x.test/fails'))
    assert.equal((await readdir(cacheDir)).length, before)
  })

  it('decodes windows-1252 declared only in a meta tag', async () => {
    const body = Buffer.concat([
      Buffer.from('<meta charset="windows-1252">Mont '),
      Buffer.from([0xE9]) // é in windows-1252, invalid on its own in UTF-8
    ])
    const fetchImpl = async () => new Response(body, { headers: { 'content-type': 'text/html' } })
    assert.match(await createFetcher(cacheDir, { now, fetchImpl })('https://x.test/1252'), /Mont é$/)
  })
})

describe('fetchJson', async () => {
  const cacheDir = await tempDir()
  after(() => rm(cacheDir, { recursive: true, force: true }))

  let tick = 0
  const now = () => (tick += 1000)
  /** A fetcher over `cacheDir` answering `bodies` in turn, counting live requests. */
  const answering = (...bodies: string[]) => {
    const live = { count: 0 }
    const fetchImpl = async () => new Response(bodies[live.count++] ?? bodies.at(-1))
    return { fetchText: createFetcher(cacheDir, { now, fetchImpl }), live }
  }
  const rejectError = (value: { error?: string }) => {
    if (value.error) throw new Error(value.error)
  }

  it('parses the body, then serves it from the cache', async () => {
    const { fetchText, live } = answering('{"ok":true}')
    assert.deepEqual(await fetchJson(fetchText, 'https://x.test/ok'), { ok: true })
    assert.deepEqual(await fetchJson(fetchText, 'https://x.test/ok'), { ok: true })
    assert.equal(live.count, 1)
  })

  it('does not cache a body the caller rejects', async () => {
    const { fetchText, live } = answering('{"error":"quota"}', '{"items":[]}')
    await assert.rejects(fetchJson(fetchText, 'https://x.test/api', rejectError), { message: 'quota' })
    assert.deepEqual(await fetchJson(fetchText, 'https://x.test/api', rejectError), { items: [] })
    assert.equal(live.count, 2)
  })

  it('evicts a cached body the caller now rejects', async () => {
    const { fetchText, live } = answering('{"error":"stale"}', '{"items":[]}')
    await fetchJson(fetchText, 'https://x.test/old')
    await assert.rejects(fetchJson(fetchText, 'https://x.test/old', rejectError), { message: 'stale' })
    assert.deepEqual(await fetchJson(fetchText, 'https://x.test/old', rejectError), { items: [] })
    assert.equal(live.count, 2)
  })

  it('fails naming the URL on a body that is not JSON, and does not cache it', async () => {
    const { fetchText, live } = answering('<html>Down for maintenance</html>', '[]')
    await assert.rejects(fetchJson(fetchText, 'https://x.test/json?key=SECRET'),
      { name: 'InvalidJsonError', url: 'https://x.test/json?key=REDACTED' })
    assert.deepEqual(await fetchJson(fetchText, 'https://x.test/json?key=SECRET'), [])
    assert.equal(live.count, 2)
  })

  it('checks the body from a fetcher that ignores the check', async () => {
    await assert.rejects(fetchJson(stubFetcher(() => '{"error":"x"}'), 'https://x.test/stub', rejectError), { message: 'x' })
  })
})
