import { describe, expect, test, vi } from 'vitest'

vi.hoisted(() => {
    Object.assign(globalThis, {
        __DEV__: false,
        __BUILD_SUPPORTED_DISCORD_VERSION_CODE__: 352206,
        nativeLoggingHook: () => {},
    })
})

const mDeps = new Map<number, number[]>()
const mExports = new Map<number, unknown>()

const metroUtils = {
    getModuleDependencies: (id: number) => mDeps.get(id),
    getInitializedModuleExports: (id: number) => mExports.get(id),
    isModuleInitialized: (id: number) => (mExports.has(id) ? 1 : 0),
    isModuleExportBad: (exp: unknown) => exp == null,
}

vi.mock('../metro/utils', () => metroUtils)
vi.mock('@valenced/modules/metro/utils', () => metroUtils)
vi.mock('./lookup', () => ({ lookupModule: () => [undefined, undefined] }))
vi.mock('../metro/patches', () => ({
    mInitialized: new Set<number>(),
    mUninitialized: new Set<number>(),
}))
const metroRequire = vi.hoisted(() => vi.fn((_id: number) => ({})))
vi.mock('../metro/runtime', () => ({ metroRequire }))
vi.mock('@valenced/modules/native', () => ({
    callNativeMethodSync: () => 357013,
}))
vi.mock('../metro/subscriptions', () => ({
    onAnyModuleInitialized: () => () => {},
}))
vi.mock('../caches', () => ({
    cacheFilterResultForId: (_k: string, _id: number, flag: number) => flag,
}))

const { withProps, withName, withDependencies, allOf, anyOf, namespaceOnly } =
    await import('./filters')
const { relaxFilter, fallbackLookup, markAppStarted } = await import(
    './fallback'
)
const { mInitialized, mUninitialized } = await import('../metro/patches')

describe('relaxFilter', () => {
    test('drops the fingerprint from props + dependencies', () => {
        const relaxed = relaxFilter(
            withProps('TableRow', 'Button').and(withDependencies([2, null])),
        )
        expect(relaxed?.key).toBe(withProps('TableRow', 'Button').key)
    })

    test('leaves filters without fingerprints alone', () => {
        expect(relaxFilter(withName('ChatManager'))).toBeUndefined()
        expect(relaxFilter(withProps('a').and(withName('b')))).toBeUndefined()
    })

    test('gives up on fingerprint-only filters', () => {
        expect(relaxFilter(withDependencies([2, null]))).toBeNull()
    })

    test('keeps the checkable branch of an anyOf', () => {
        const relaxed = relaxFilter(anyOf(withName('A'), withDependencies([2])))
        expect(relaxed?.key).toBe(withName('A').key)
    })

    test('relaxes nested composites', () => {
        const relaxed = relaxFilter(
            allOf(withProps('x').and(withDependencies([1])), withName('Y')),
        )
        // Composites may reorder their branches internally
        expect([
            withProps('x').and(withName('Y')).key,
            withName('Y').and(withProps('x')).key,
        ]).toContain(relaxed?.key)
        mExports.set(11, { x: 1, name: 'Y' })
        expect(relaxed!(11, mExports.get(11), true)).toBe(true)
    })

    test('rebuilds wrappers around the relaxed filter', () => {
        const relaxed = relaxFilter(
            namespaceOnly(withProps('x').and(withDependencies([1]))),
        )
        expect(relaxed?.key).toBe(namespaceOnly(withProps('x')).key)
    })

    test('relaxed filters still match by exports', () => {
        mExports.set(10, { TableRow: 1, Button: 2 })
        mDeps.set(10, [99])
        const strict = withProps('TableRow', 'Button').and(
            withDependencies([2]),
        )
        expect(strict(10, mExports.get(10), true)).toBe(false)
        expect(relaxFilter(strict)!(10, mExports.get(10), true)).toBe(true)
    })
})

describe('fallbackLookup', () => {
    test('initializes nothing during startup, and retries a miss once the app started', () => {
        mUninitialized.add(20)
        const filter = withProps('LateThing').and(withDependencies([7]))

        // Plugins starting inside runApplication: no module initialization, nothing remembered
        expect(fallbackLookup(filter)).toBeUndefined()
        expect(metroRequire).not.toHaveBeenCalled()

        markAppStarted()
        metroRequire.mockImplementation((id: number) => {
            mUninitialized.delete(id)
            mInitialized.add(id)
            mExports.set(id, { LateThing: 1 })
            return mExports.get(id)!
        })

        const found = fallbackLookup(filter)
        expect(metroRequire).toHaveBeenCalledWith(20)
        expect(found?.[1]).toBe(20)
    })
})
