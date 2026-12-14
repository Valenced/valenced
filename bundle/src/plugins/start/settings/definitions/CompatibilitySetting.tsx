import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { getFallbackReport } from '@valenced/modules/finders/fallback'
import { Setting } from '../constants'
import { CopyableSetting } from './shared'
import type { SettingsItem } from '@valenced/discord/modules/settings'

/**
 * Shows how Valenced coped with a Discord version it wasn't ported to.
 * Pressing it copies the full report: which lookups were found by name, and which weren't.
 */
const CompatibilitySetting: SettingsItem = {
    ...CopyableSetting(
        {
            parent: Setting.Valenced,
            IconComponent: () => (
                <TableRowAssetIcon name="TranscriptOutlineIcon" />
            ),
            useTitle: () => 'Compatibility',
            useDescription: () => {
                const { enabled, found, failed } = getFallbackReport()
                if (!enabled) return 'Supported Discord version'
                if (!found && !failed)
                    return 'Other Discord version, nothing needed so far'
                return `Other Discord version: ${found} found by name${failed ? `, ${failed} not found` : ''}. Tap to copy`
            },
        },
        () => {
            const { enabled, log } = getFallbackReport()
            return enabled
                ? log.length
                    ? log.join('\n')
                    : 'No fallback lookups yet'
                : 'Supported Discord version, fallback lookups off'
        },
    ),
}

export default CompatibilitySetting
