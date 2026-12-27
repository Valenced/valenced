@file:OptIn(kotlin.experimental.ExperimentalNativeApi::class, kotlinx.cinterop.ExperimentalForeignApi::class)

package app.valenced.ios

import app.valenced.core.ValencedJson
import app.valenced.plugins.external.ExternalManifest
import app.valenced.plugins.external.validate
import kotlinx.cinterop.ByteVar
import kotlinx.cinterop.CPointer
import kotlinx.cinterop.CPointerVarOf
import kotlinx.cinterop.toKString
import kotlinx.serialization.Serializable

@CName("ValencedCore_ManifestParse")
fun manifestParse(
    json: CPointer<ByteVar>?,
    errorOut: CPointer<CPointerVarOf<CPointer<ByteVar>>>?,
): CPointer<ByteVar>? = guard(errorOut) {
    val parsed = ValencedJson.decodeFromString<ExternalManifest>(json?.toKString() ?: error("missing manifest JSON"))
    parsed.validate()
    val manifest = parsed.toPluginManifest()
    ValencedJson.encodeToString(
        NormalizedManifest.serializer(),
        NormalizedManifest(
            format = parsed.format,
            id = manifest.id,
            name = manifest.name,
            description = manifest.description,
            author = manifest.author,
            contributors = manifest.contributors,
            icon = manifest.icon,
            version = manifest.version.toString(),
            dependencies = manifest.dependencies.mapValues { (_, dep) ->
                NormalizedDependency(version = dep.version.toString(), optional = dep.optional)
            },
            dist = NormalizedDist(
                script = parsed.dist?.script?.takeIf { it.isNotEmpty() },
                ios = parsed.dist?.ios?.path?.takeIf { it.isNotEmpty() }?.let { NormalizedIosDist(path = it) },
            ).takeIf { it.script != null || it.ios != null },
        ),
    )
}

@Serializable
internal data class NormalizedDependency(val version: String, val optional: Boolean)

@Serializable
internal data class NormalizedIosDist(val path: String)

@Serializable
internal data class NormalizedDist(val script: String? = null, val ios: NormalizedIosDist? = null)

@Serializable
internal data class NormalizedManifest(
    val format: Int,
    val id: String,
    val name: String,
    val description: String,
    val author: String,
    val contributors: List<String> = emptyList(),
    val icon: String? = null,
    val version: String,
    val dependencies: Map<String, NormalizedDependency> = emptyMap(),
    val dist: NormalizedDist? = null,
)
