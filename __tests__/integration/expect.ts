import assert from 'node:assert/strict';

/**
 * A small Jest-style `expect` over node:assert, so the lifecycle suite reads
 * like the Jest specs even though it runs on the Node test runner.
 */
type Matcher = { __matcher: (actual: unknown) => boolean };

const isMatcher = (v: unknown): v is Matcher =>
  !!v && typeof v === 'object' && '__matcher' in (v as object);

const matches = (actual: unknown, expected: unknown): boolean => {
  if (isMatcher(expected)) return expected.__matcher(actual);
  if (expected === null || typeof expected !== 'object')
    return Object.is(actual, expected);
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((e, i) => matches(actual[i], e))
    );
  }
  if (expected instanceof Date)
    return actual instanceof Date && actual.getTime() === expected.getTime();
  if (!actual || typeof actual !== 'object') return false;
  const keys = Object.keys(expected);
  return (
    keys.length === Object.keys(actual).length &&
    keys.every((k) => matches((actual as any)[k], (expected as any)[k]))
  );
};

const partial = (actual: unknown, expected: unknown): boolean => {
  if (isMatcher(expected)) return expected.__matcher(actual);
  if (
    expected === null ||
    typeof expected !== 'object' ||
    expected instanceof Date
  ) {
    return expected instanceof Date
      ? actual instanceof Date && actual.getTime() === expected.getTime()
      : Object.is(actual, expected);
  }
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((e, i) => partial(actual[i], e))
    );
  }
  if (!actual || typeof actual !== 'object') return false;
  return Object.keys(expected).every((k) =>
    partial((actual as any)[k], (expected as any)[k])
  );
};

const show = (v: unknown) => {
  try {
    return JSON.stringify(v, (_k, x) =>
      x instanceof Date ? x.toISOString() : x
    );
  } catch {
    return String(v);
  }
};

const build = (actual: unknown, negate: boolean) => {
  const check = (pass: boolean, message: string) =>
    assert.ok(negate ? !pass : pass, `${negate ? 'NOT ' : ''}${message}`);
  const api = {
    toBe: (e: unknown) =>
      check(Object.is(actual, e), `expected ${show(actual)} to be ${show(e)}`),
    toEqual: (e: unknown) =>
      check(matches(actual, e), `expected ${show(actual)} to equal ${show(e)}`),
    toMatchObject: (e: unknown) =>
      check(partial(actual, e), `expected ${show(actual)} to match ${show(e)}`),
    toContain: (e: unknown) =>
      check(
        typeof actual === 'string'
          ? actual.includes(String(e))
          : Array.isArray(actual) && actual.some((x) => matches(x, e)),
        `expected ${show(actual)} to contain ${show(e)}`
      ),
    toHaveLength: (n: number) =>
      check(
        (actual as { length: number })?.length === n,
        `expected length ${(actual as any)?.length} to be ${n}`
      ),
    toBeNull: () =>
      check(actual === null, `expected ${show(actual)} to be null`),
    toBeDefined: () =>
      check(actual !== undefined, 'expected value to be defined'),
    toMatch: (re: RegExp) =>
      check(re.test(String(actual)), `expected ${show(actual)} to match ${re}`),
    toBeGreaterThan: (n: number) =>
      check((actual as number) > n, `expected ${actual} > ${n}`),
    toBeGreaterThanOrEqual: (n: number) =>
      check((actual as number) >= n, `expected ${actual} >= ${n}`),
    toBeLessThanOrEqual: (n: number) =>
      check((actual as number) <= n, `expected ${actual} <= ${n}`),
    toBeInstanceOf: (c: new (...a: any[]) => unknown) =>
      check(actual instanceof c, `expected instance of ${c.name}`),
  };
  return api;
};

type Api = ReturnType<typeof build>;

export const expect = Object.assign(
  (actual: unknown) => ({
    ...build(actual, false),
    not: build(actual, true),
    rejects: new Proxy(
      {} as Record<string, (...a: unknown[]) => Promise<void>>,
      {
        get:
          (_t, name: string) =>
          async (...args: unknown[]) => {
            let error: unknown;
            let rejected = false;
            try {
              await actual;
            } catch (e) {
              rejected = true;
              error = e;
            }
            assert.ok(rejected, 'expected the promise to reject');
            (build(error, false) as any)[name](...args);
          },
      }
    ),
    resolves: new Proxy(
      {} as Record<string, (...a: unknown[]) => Promise<void>>,
      {
        get:
          (_t, name: string) =>
          async (...args: unknown[]) => {
            (build(await actual, false) as any)[name](...args);
          },
      }
    ),
  }),
  {
    arrayContaining: (items: unknown[]): Matcher => ({
      __matcher: (a) =>
        Array.isArray(a) && items.every((i) => a.some((x) => matches(x, i))),
    }),
    anything: (): Matcher => ({
      __matcher: (a) => a !== null && a !== undefined,
    }),
  }
);

export type { Api };
