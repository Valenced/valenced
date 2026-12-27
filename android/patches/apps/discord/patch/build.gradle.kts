val lspatch =
    tasks.register<VerifiedDownload>("downloadLspatch") {
        url = "https://github.com/JingMatrix/LSPatch/releases/download/v1.2/lspatch-v1.2-487-release.jar"
        sha256 = "d238fdc414d121b7fa454d8b4ccf420df3a8c97d563761861ff92bd9c5da2165"
        output = layout.buildDirectory.file("lspatch/lspatch.jar")
    }

// Reseam bundles only dependencies that resolve to a component, which a bare files() doesn't.
val lspatchElements = configurations.consumable("lspatchElements")

artifacts { add(lspatchElements.name, lspatch) }

dependencies {
    implementation(project(path = path, configuration = lspatchElements.name))
    // LSPatch refers to these annotations without shipping them, which R8 rejects.
    compileOnly("com.google.auto.value:auto-value-annotations:1.11.1")
}

reseamStrings { objectName = "app.valenced.patches.discord.DiscordPatchStrings" }