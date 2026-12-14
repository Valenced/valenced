/**
 * Fallback for Discord versions Valenced wasn't ported to.
 *
 * Most lookups match a module by what it exports (props, name) AND by a fingerprint of its
 * dependencies. Fingerprints change with every Discord build, names rarely do. When a lookup
 * finds nothing, this retries it with the dependency parts removed, the way Revenge looked up
 * modules. On the Discord version Valenced was made for, strict lookups succeed and this never runs.
 *
 * Matching by exports needs modules to be initialized, so the first fallback initializes the
 * remaining modules, with the same safeguards Revenge used for that.
 */

import { callNativeMethodSync } from '@valenced/modules/native'
import { getErrorStack } from '@valenced/utils/error'
import { mInitialized, mUninitialized } from '../metro/patches'
import { metroRequire } from '../metro/runtime'
import { onAnyModuleInitialized } from '../metro/subscriptions'
import { getInitializedModuleExports } from '../metro/utils'
import { exportsFromFilterResultFlag, runFilter } from './_internal'
import { FilterScopes } from './filters/constants'
import type { Metro } from '../types'
import type { RunFilterOptions } from './_internal'
import type { Filter } from './filters'

type Kind = 'and' | 'or' | 'deps'

interface FilterMeta {
    __gen?: ((...args: any[]) => Filter) & {
        __kind?: Kind
        /** A generator that hides its fingerprint inside itself gives its relaxed form here. */
        __relax?: (args: any[]) => Filter | null
    }
    __args?: unknown[]
}

/**
 * Set on a relaxed filter when different modules can re-export the same thing:
 * matches with the same identity count as one.
 */
export interface RelaxedFilterIdentity {
    __identity?: (exports: Metro.ModuleExports) => unknown
}

const Drop = null

const isFilter = (value: unknown): value is Filter & FilterMeta =>
    typeof value === 'function' && typeof (value as Filter).key === 'string'

/**
 * Removes dependency fingerprints from a filter.
 *
 * @returns The relaxed filter, `undefined` if it has no fingerprint to remove,
 * or `null` if nothing is left once it is removed.
 */
export function relaxFilter(filter: Filter): Filter | null | undefined {
    const { __gen: gen, __args: args } = filter as Filter & FilterMeta
    if (!gen || !args) return undefined
    if (gen.__kind === 'deps') return Drop
    if (gen.__relax) return gen.__relax(args)

    let changed = false
    const relaxed = args.map(arg => {
        if (!isFilter(arg)) return arg
        const r = relaxFilter(arg)
        if (r === undefined) return arg
        changed = true
        return r
    })
    if (!changed) return undefined

    if (gen.__kind === 'and' || gen.__kind === 'or') {
        // A fingerprint branch can't be checked any more: keep the branches that can
        const kept = relaxed.filter(isFilter)
        if (!kept.length) return Drop
        if (kept.length === 1) return kept[0]!
        const [a, b] = kept as [Filter, Filter]
        return (gen.__kind === 'and' ? a.and(b) : a.or(b)) as Filter
    }

    // A wrapper (namespaceOnly, withDefaultExport, ...) around a filter that is now gone
    if (relaxed.some(arg => arg === Drop)) return Drop

    const rebuilt = gen(...relaxed) as Filter
    // Keep marks such as NamespaceOnlyMark, which live on symbol keys
    for (const key of Object.getOwnPropertySymbols(filter))
        (rebuilt as any)[key] = (filter as any)[key]
    return rebuilt
}

/// INITIALIZING THE REMAINING MODULES

let allInitialized = false

function initializeRemainingModules() {
    if (allInitialized) return
    allInitialized = true

    const start = Date.now()
    const ErrorUtils = (globalThis as any).ErrorUtils
    const originalHandler = ErrorUtils?.getGlobalHandler?.()
    ErrorUtils?.setGlobalHandler?.(() => {})

    // Revenge's safeguards for modules initialized out of Discord's order
    let patchedRegistry = false
    const unsubscribe = onAnyModuleInitialized((_id, exports: any) => {
        try {
            if (!exports || typeof exports !== 'object') return

            // Some modules register the same native component twice, which throws
            if (
                !patchedRegistry &&
                typeof exports.register === 'function' &&
                exports.customBubblingEventTypes &&
                exports.customDirectEventTypes &&
                exports.get
            ) {
                const register = exports.register
                exports.register = function (name: string, cb: unknown) {
                    try {
                        return register.call(this, name, cb)
                    } catch {
                        return name
                    }
                }
                patchedRegistry = true
            }

            // Moment locale modules would otherwise switch the app's locale (e.g. to Hindi)
            if (
                exports.isMoment &&
                typeof exports.defineLocale === 'function'
            ) {
                const defineLocale = exports.defineLocale
                exports.defineLocale = function (...args: unknown[]) {
                    const locale = exports.locale()
                    const result = defineLocale.apply(this, args)
                    exports.locale(locale)
                    return result
                }
            }
        } catch {}
    })

    let count = 0
    try {
        for (const id of [...mUninitialized]) {
            if (!mUninitialized.has(id)) continue
            try {
                metroRequire(id)
                count++
            } catch (e) {
                nativeLoggingHook(
                    `[valenced.fallback] module ${id} failed: ${getErrorStack(e)}`,
                    2,
                )
            }
        }
    } finally {
        unsubscribe()
        if (originalHandler) ErrorUtils.setGlobalHandler(originalHandler)
    }

    nativeLoggingHook(
        `[valenced.fallback] initialized ${count} modules in ${Date.now() - start}ms`,
        1,
    )
}

/// THE FALLBACK LOOKUP

/** Results of fallback lookups, by the original filter's key. */
const results = new Map<string, [Metro.ModuleExports, Metro.ModuleID] | null>()

/** What the fallback did, for debugging on unsupported versions. */
export const fallbackLog: string[] = []

const log = (line: string, level = 1) => {
    fallbackLog.push(line)
    nativeLoggingHook(`[valenced.fallback] ${line}`, level)
}

let enabled: boolean | undefined

function isEnabled() {
    if (enabled === undefined) {
        try {
            const code = Number(
                callNativeMethodSync(
                    'valenced.app.versionCode' as any,
                    [] as any,
                ),
            )
            // The Discord version this Valenced was ported to (Discord.kt, set at build time).
            // On it, a lookup that finds nothing is expected (e.g. probing for an optional module).
            enabled = code !== __BUILD_SUPPORTED_DISCORD_VERSION_CODE__
            nativeLoggingHook(
                `[valenced.fallback] Discord ${code}, fallback lookups ${enabled ? 'on' : 'off'}`,
                1,
            )
        } catch {
            // A loader without the method: only failing lookups reach here anyway
            enabled = true
        }
    }
    return enabled
}

/** For the Compatibility setting: whether fallbacks are on, and what they did. */
export function getFallbackReport() {
    const on = isEnabled()
    const found = fallbackLog.filter(line =>
        line.includes(' -> module '),
    ).length
    return {
        enabled: on,
        found,
        failed: fallbackLog.length - found,
        log: fallbackLog,
    }
}

let running = false

/**
 * Whether `AppRegistry.runApplication` has finished. Before that, plugins are still starting
 * inside Discord's startup, and initializing every module then can hang the app on its splash
 * screen. Until then, only modules Discord already initialized are searched, and misses are not
 * remembered, so the same lookup made later can still initialize the rest and succeed.
 */
let appStarted = false

export function markAppStarted() {
    appStarted = true
}

export function isAppStarted() {
    return appStarted
}

export function fallbackLookup(
    filter: Filter,
    options?: RunFilterOptions & { returnNamespace?: boolean },
): [Metro.ModuleExports, Metro.ModuleID] | undefined {
    // Lookups made while initializing modules must not start another fallback
    if (running) return
    // Lookups limited to initialized modules (getModules, lazy modules) wait for their module instead
    if (!(filter.scopes & (FilterScopes.All | FilterScopes.Uninitialized)))
        return
    if (!isEnabled()) return

    const known = results.get(filter.key)
    if (known !== undefined) return known ?? undefined

    const relaxed = relaxFilter(filter)
    if (!relaxed) {
        results.set(filter.key, null)
        return
    }

    const early = !appStarted
    running = true
    try {
        if (!early && (options?.initialize ?? true))
            initializeRemainingModules()

        const matches: [Metro.ModuleExports, Metro.ModuleID][] = []
        const seen = new Set<unknown>()
        for (const id of mInitialized) {
            const exports = getInitializedModuleExports(id)
            const flag = runFilter(relaxed, id, exports, {
                ...options,
                initialize: false,
            })
            if (!flag) continue

            const result = exportsFromFilterResultFlag(flag, exports, options)
            // The same exports re-exported by another module count once
            const identity =
                (relaxed as Filter & RelaxedFilterIdentity).__identity?.(
                    result,
                ) ?? result
            if (seen.has(identity)) continue
            seen.add(identity)
            matches.push([result, id])
        }

        if (matches.length === 1) {
            log(`${filter.key} -> module ${matches[0]![1]} by ${relaxed.key}`)
            results.set(filter.key, matches[0]!)
            return matches[0]
        }

        // Too early to initialize the rest: don't remember the miss, try again on the next lookup
        if (early) return

        log(
            matches.length
                ? `${filter.key}: ${matches.length} modules match ${relaxed.key} (${matches.map(m => m[1]).join(', ')}), not guessing`
                : `${filter.key}: nothing matches ${relaxed.key} either`,
            2,
        )
        results.set(filter.key, null)
    } finally {
        running = false
    }
}
