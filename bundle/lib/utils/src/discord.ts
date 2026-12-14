import { getAssetByName } from '@valenced/assets'
import { ImportTrackerModuleId } from '@valenced/discord/common/import-tracker'
import { TokensModuleId } from '@valenced/discord/common/tokens'
import { lookupModule } from '@valenced/modules/finders'
import { isAppStarted } from '@valenced/modules/finders/fallback'
import {
    createFilterGenerator,
    withDependencies,
    withProps,
} from '@valenced/modules/finders/filters'
import { isModuleExportBad } from '@valenced/modules/metro/utils'
import { React } from '@valenced/react'
import { FilterScopes } from '../../modules/src/finders/filters/constants'
import type { DiscordModules } from '@valenced/discord/types'
import type { Filter, FilterGenerator } from '@valenced/modules/finders/filters'
import type { Metro } from '@valenced/modules/types'

const { last } = withDependencies

const depsFilters: Record<string, Filter> = {}

/**
 * Builds a dependency filter for an icon component.
 *
 * **349205+**:
 * `[_objectWithoutProperties, React, (ReactNative), ReactJsxRuntime, ReactCompiler, c, Tokens, Asset, BaseIconImage, (...Assets), ImportTracker]`
 *
 * **Assets are sorted by module ID, with `BaseIconImage` after the first one.**
 *
 * **Before**:
 * `[React, (ReactNative), ReactJsxRuntime, Tokens, (BaseIconImage), (...Assets), ImportTracker]`
 *
 * `ReactNative` is only present on components with multiple assets, and it sits right after `React`,
 * so everything from `ReactJsxRuntime` onwards is at a fixed distance from the end on both shapes.
 *
 * @param names The component name, then the asset names if the component has multiple assets.
 * @returns The filter, or `undefined` if any of the assets aren't registered yet.
 */
function depsFilterFor(names: string[]) {
    const key = names.join(',')
    const cached = depsFilters[key]
    if (cached) return cached

    // Components with multiple assets are named separately from their assets
    const assets = names.length > 1 ? names.slice(1) : names
    const mids: Metro.ModuleID[] = []

    for (const name of assets) {
        const mid = getAssetByName(name)?.moduleId
        // Module ID can never be zero, so if it's falsy, it means the asset was not found.
        if (!mid) return

        mids.push(mid)
    }

    const [firstMid, ...restMids] = [...mids].sort((a, b) => a - b)

    return (depsFilters[key] = withDependencies(
        last([
            TokensModuleId,
            firstMid,
            // BaseIconImage
            null,
            ...restMids,
            ImportTrackerModuleId,
        ]),
    ))
}

export type WithGeneratedIconComponent = FilterGenerator<
    <N extends string>(
        name: N,
        ...assets: string[]
    ) => Filter<{
        Result: { [K in N]: DiscordModules.Components.BaseIconImage }
        Scopes: [
            typeof FilterScopes.Uninitialized,
            typeof FilterScopes.Initialized,
        ]
    }>
>

/**
 * Filter by icon component name and asset names.
 *
 * @param names The component name, then the asset names if the component has multiple assets. *
 * @example
 * ```ts
 * const [CopyIconModule] = lookupModule(
 *   withGeneratedIconComponent('CopyIcon'),
 * )
 * if (CopyIconModule) {
 *   const { CopyIcon } = CopyIconModule
 *   // Use CopyIcon as a React component
 * }
 * ```
 * @example
 * ```ts
 * const [CircleXIconModule] = lookupModule(
 *   withGeneratedIconComponent(
 *     'CircleXIcon',
 *     'CircleXIcon-secondary',
 *     'CircleXIcon-primary',
 *   ),
 * )
 * ```
 */
export const withGeneratedIconComponent = createFilterGenerator<
    Parameters<WithGeneratedIconComponent>
>(
    (names, id, exports, initialized) => {
        // Icon components always export their component, so unusable exports can never match
        if (initialized && isModuleExportBad(exports)) return false

        return depsFilterFor(names)?.(id, exports, initialized) ?? false
    },
    names =>
        `valenced.utils.discord.generatedIconComponent(${names.join(',')})`,
    FilterScopes.Uninitialized | FilterScopes.Initialized,
) as WithGeneratedIconComponent

// On Discord versions Valenced wasn't ported to, the fallback lookup matches icons by name only.
// Icon barrels re-export the same component, so matches are told apart by the component itself.
;(withGeneratedIconComponent as any).__relax = (names: string[]) => {
    const [name] = names
    const filter = withProps(name!)
    ;(filter as any).__identity = (exports: any) => exports?.[name!]
    return filter
}

/**
 * Looks up a generated icon component by its name and asset names.
 *
 * @param names The component name, then the asset names if the component has multiple assets.
 * @returns The icon component, or `undefined` if it could not be found.
 */
export function lookupGeneratedIconComponent<N extends string>(
    ...names: [N, ...string[]]
) {
    for (const name of names) {
        let badFind = false
        if (__DEV__) {
            if (!getAssetByName(name)) {
                badFind = true
                warnUnregisteredAsset(name)
            }
        } else if (!getAssetByName(name)) return
        if (__DEV__ && badFind) return
    }

    const [module] = lookupModule(withGeneratedIconComponent(...names))
    const Icon = module?.[names[0]] as
        | DiscordModules.Components.BaseIconImage
        | undefined
    if (Icon || !isAppStarted()) return Icon ?? lazyIconComponent(names)
    return Icon
}

/**
 * Icons looked up while Discord is still starting (at module scope) can miss on Discord versions
 * Valenced wasn't ported to, because the name-only fallback can't initialize modules yet.
 * This looks the icon up again the first time it renders, when the fallback can.
 */
function lazyIconComponent(names: [string, ...string[]]) {
    let Icon: DiscordModules.Components.BaseIconImage | null | undefined
    const LazyIcon = (props: any) => {
        if (Icon === undefined) {
            const [module] = lookupModule(withGeneratedIconComponent(...names))
            const found = module?.[names[0]] as typeof Icon
            // Only give up for good once the fallback could have initialized modules
            if (found || isAppStarted()) Icon = found ?? null
            if (!found) return null
        }
        return Icon ? React.createElement(Icon as any, props) : null
    }
    LazyIcon.displayName = names[0]
    return LazyIcon as unknown as DiscordModules.Components.BaseIconImage
}

function warnUnregisteredAsset(name: string) {
    nativeLoggingHook(
        `\u001b[31mAsset "${name}" is not registered. Cannot get module ID to filter by.\u001b[0m`,
        2,
    )
}
