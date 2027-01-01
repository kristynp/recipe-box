// Keeping what a newer app version saved that this one doesn't know. A recipe read from
// storage or the sync repo is rebuilt from the fields this version knows; the rest are
// kept here as plain JSON and written back with the recipe, so an older device saving a
// recipe never strips a newer device's fields.

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject
export type JsonObject = { [key: string]: JsonValue }

/** Keys never kept, at any depth: they could change an object's prototype when copied. */
const UNSAFE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype'])

/** Deeper values are dropped: real data is never this deep, and it stops runaway recursion. */
const MAX_DEPTH = 64

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The value as JSON, with object keys sorted (so key order never makes two copies differ)
 * and unsafe keys left out; undefined if it isn't valid JSON (a function, NaN, a cycle).
 */
export function jsonValue(raw: unknown, depth = 0): JsonValue | undefined {
  if (raw === null || typeof raw === 'boolean' || typeof raw === 'string') return raw
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined
  if (depth >= MAX_DEPTH) return undefined
  if (Array.isArray(raw)) {
    const items: JsonValue[] = []
    for (const item of raw) {
      const value = jsonValue(item, depth + 1)
      if (value === undefined) return undefined
      items.push(value)
    }
    return items
  }
  if (isPlainRecord(raw)) return jsonObject(raw, () => false, depth, false)
  return undefined
}

/**
 * An object's entries as JSON, keys sorted, skipping unsafe keys and those `skip` names. A
 * value that isn't JSON makes the whole object undefined, unless `eachKey`, when only that
 * key is dropped (a recipe's other fields are still kept).
 */
function jsonObject(
  raw: Record<string, unknown>,
  skip: (key: string) => boolean,
  depth: number,
  eachKey: boolean,
): JsonObject | undefined {
  const result: JsonObject = {}
  for (const key of Object.keys(raw).sort()) {
    if (UNSAFE_KEYS.has(key) || skip(key)) continue
    const value = jsonValue(raw[key], depth + 1)
    if (value === undefined) {
      if (eachKey) continue
      return undefined
    }
    result[key] = value
  }
  return result
}

/**
 * The keys of `raw` that aren't in `known`, as JSON, or undefined if there are none. Unsafe
 * keys, and values that aren't valid JSON, are dropped.
 */
export function unknownFields(
  raw: Record<string, unknown>,
  known: ReadonlySet<string>,
): JsonObject | undefined {
  const fields = jsonObject(raw, (key) => known.has(key), 0, true)
  return fields && Object.keys(fields).length > 0 ? fields : undefined
}

/**
 * The known fields with the kept unknown ones added after them. A kept field can never
 * replace a known one, even one the recipe leaves out (such as a missing photo).
 */
export function withUnknownFields(
  known: Record<string, unknown>,
  fields: JsonObject | undefined,
  knownKeys: ReadonlySet<string>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...known }
  if (!fields) return result
  for (const key of Object.keys(fields)) {
    if (UNSAFE_KEYS.has(key) || knownKeys.has(key) || Object.hasOwn(result, key)) continue
    result[key] = fields[key]
  }
  return result
}
