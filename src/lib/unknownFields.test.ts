import { describe, expect, it } from 'vitest'
import { jsonValue, unknownFields, withUnknownFields, type JsonObject } from './unknownFields'

const KNOWN = new Set(['id', 'title'])

describe('jsonValue', () => {
  it('keeps JSON values, sorting object keys at every depth', () => {
    const value = jsonValue({ b: [1, 'two', true, null, { z: 1, a: 2 }], a: { y: 0, x: -1.5 } })
    expect(value).toEqual({ a: { x: -1.5, y: 0 }, b: [1, 'two', true, null, { a: 2, z: 1 }] })
    expect(JSON.stringify(value)).toBe('{"a":{"x":-1.5,"y":0},"b":[1,"two",true,null,{"a":2,"z":1}]}')
  })

  it('rejects values that are not JSON', () => {
    expect(jsonValue(undefined)).toBeUndefined()
    expect(jsonValue(Number.NaN)).toBeUndefined()
    expect(jsonValue(Number.POSITIVE_INFINITY)).toBeUndefined()
    expect(jsonValue(() => 1)).toBeUndefined()
    expect(jsonValue([1, undefined])).toBeUndefined()
    expect(jsonValue({ a: { b: Symbol('x') } })).toBeUndefined()
  })

  it('stops at a cycle instead of recursing forever', () => {
    const cycle: Record<string, unknown> = {}
    cycle.self = cycle
    expect(jsonValue(cycle)).toBeUndefined()
  })

  it('drops __proto__, constructor and prototype keys, at any depth', () => {
    const raw: unknown = JSON.parse('{"a":1,"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"prototype":2,"ok":3}}')
    const value = jsonValue(raw)
    expect(value).toEqual({ a: 1, nested: { ok: 3 } })
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('unknownFields', () => {
  it('keeps only the keys that are not known, sorted', () => {
    expect(unknownFields({ id: 'x', title: 't', rating: 5, cuisine: 'Thai' }, KNOWN)).toEqual({
      cuisine: 'Thai',
      rating: 5,
    })
  })

  it('is undefined when every key is known', () => {
    expect(unknownFields({ id: 'x', title: 't' }, KNOWN)).toBeUndefined()
    expect(unknownFields(JSON.parse('{"id":"x","__proto__":{"a":1}}') as Record<string, unknown>, KNOWN)).toBeUndefined()
  })

  it('drops a value that is not JSON, keeping the other unknown keys', () => {
    expect(unknownFields({ id: 'x', bad: Number.NaN, good: [1] }, KNOWN)).toEqual({ good: [1] })
  })
})

describe('withUnknownFields', () => {
  it('adds the kept fields after the known ones', () => {
    const json = withUnknownFields({ id: 'x', title: 't' }, { rating: 5 }, KNOWN)
    expect(Object.keys(json)).toEqual(['id', 'title', 'rating'])
  })

  it('never lets a kept field replace a known one, even a known one left out', () => {
    const json = withUnknownFields({ id: 'x' }, { id: 'evil', title: 'evil', extra: 1 }, KNOWN)
    expect(json).toEqual({ id: 'x', extra: 1 })
  })

  it('never writes an unsafe key', () => {
    const fields = JSON.parse('{"__proto__":{"polluted":true},"constructor":1}') as JsonObject
    const json = withUnknownFields({ id: 'x' }, fields, KNOWN)
    expect(Object.keys(json)).toEqual(['id'])
    expect(Object.getPrototypeOf(json)).toBe(Object.prototype)
  })
})
