package app.valenced.patches.discord

import app.reseam.patch.patch

val disablePhoenix = patch("Disable Phoenix") {
    description("Starts Discord with React Native so Valenced can load its JavaScript plugins.")
    compatibleWith(DISCORD)

    execute {
        manifest.edit {
            val phoenix = findByTag("activity").single { it["android:name"] == "com.discord.nativeapp.MainActivity" }
            phoenix["android:enabled"] = "false"
        }
    }
}
