// Initialize init libraries
import '@valenced/react/init'
import '@valenced/json-storage/init'

import { markAppStarted } from '@valenced/modules/finders/fallback'
import {
    onRunApplication,
    onRunApplicationFinished,
} from '@valenced/react/native'
import { onError } from '~index'

const unsub = onRunApplication(() => {
    unsub()

    try {
        // @as-require
        import('./start')
    } catch (e) {
        onError(e)
    }
})

// Fallback lookups may initialize every module only once Discord's startup is done
const unsubStarted = onRunApplicationFinished(() => {
    unsubStarted()
    markAppStarted()
})

// Run all init plugins
// @as-require
import '~/plugins/init'
// @as-require
import '@valenced/plugins/init'
