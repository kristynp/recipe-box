// New ids for recipes, ingredients and steps.

/**
 * A short random string of letters and digits. Uses crypto.getRandomValues, which (unlike
 * crypto.randomUUID) also works on plain-http pages such as a phone testing the dev server.
 */
export function randomPart(): string {
  const [a, b] = crypto.getRandomValues(new Uint32Array(2))
  return a.toString(36) + b.toString(36)
}

/**
 * A new id, `prefix-<random>`, that is not in `taken`. If the random part ever repeats a
 * taken id, a counter is added ("-2", "-3", ...) until it is free, so ids never clash.
 */
export function newId(
  prefix: string,
  taken: Iterable<string>,
  random: () => string = randomPart,
): string {
  const used = new Set(taken)
  const base = `${prefix}-${random()}`
  let id = base
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`
  return id
}

/**
 * `count` new ids, `prefix-<random>`, unused by `taken` and by each other. Faster than
 * calling newId once per id with a growing list, for a long pasted recipe.
 */
export function newIds(
  prefix: string,
  count: number,
  taken: Iterable<string> = [],
  random: () => string = randomPart,
): string[] {
  const used = new Set(taken)
  const ids: string[] = []
  while (ids.length < count) {
    const id = newId(prefix, [], random)
    if (used.has(id)) continue
    used.add(id)
    ids.push(id)
  }
  return ids
}
