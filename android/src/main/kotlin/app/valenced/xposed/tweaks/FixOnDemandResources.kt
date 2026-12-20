package app.valenced.xposed.tweaks

import android.content.Context
import android.content.res.AssetManager
import android.graphics.Typeface
import app.valenced.xposed.hook
import app.valenced.xposed.tweak
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.luckypray.dexkit.wrap.DexMethod
import java.io.File
import java.lang.reflect.Modifier
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicReference

private const val PACKS_ASSET_ROOT = "asset_packs"

private val bundledCache = ConcurrentHashMap<String, Boolean>()
private val extractedPacks = ConcurrentHashMap.newKeySet<String>()
private val ioScope = CoroutineScope(Dispatchers.IO + SupervisorJob())

private fun isBundledPack(assets: AssetManager, packName: String): Boolean {
    if (packName.isEmpty()) return false
    bundledCache[packName]?.let { return it }
    val found = runCatching {
        assets.list("$PACKS_ASSET_ROOT/$packName")?.isNotEmpty() == true
    }.getOrDefault(false)
    bundledCache[packName] = found
    return found
}

private fun extractAssetTree(
    assets: AssetManager,
    assetPath: String,
    targetDir: File,
    minTimestamp: Long,
) {
    val children = runCatching { assets.list(assetPath) }.getOrNull() ?: return
    if (children.isEmpty()) {
        val fileName = assetPath.substringAfterLast('/')
        val target = File(targetDir, fileName)
        if (target.isFile && target.length() > 0L && target.lastModified() >= minTimestamp) return
        target.parentFile?.mkdirs()
        val tmp = File("${target.path}.partial")
        runCatching {
            assets.open(assetPath).use { input ->
                tmp.outputStream().use { output -> input.copyTo(output) }
            }
            if (!tmp.renameTo(target)) tmp.delete()
        }.onFailure { tmp.delete() }
        return
    }
    for (child in children) {
        val sub = if (assetPath.count { it == '/' } >= 1) File(targetDir, child) else targetDir
        if (assets.list("$assetPath/$child")?.isEmpty() != false) {
            extractAssetTree(assets, "$assetPath/$child", targetDir, minTimestamp)
        } else {
            extractAssetTree(assets, "$assetPath/$child", sub, minTimestamp)
        }
    }
}

private fun ensurePackExtracted(ctx: Context, packName: String): File {
    val packDir = File(ctx.noBackupFilesDir, "$PACKS_ASSET_ROOT/$packName")
    if (packName in extractedPacks && packDir.isDirectory) return packDir
    synchronized(packName.intern()) {
        if (packName !in extractedPacks) {
            val minTimestamp = runCatching {
                ctx.packageManager.getPackageInfo(ctx.packageName, 0).lastUpdateTime
            }.getOrDefault(0L)
            extractAssetTree(ctx.assets, "$PACKS_ASSET_ROOT/$packName", packDir, minTimestamp)
            extractedPacks.add(packName)
        }
    }
    return packDir
}

val fixOnDemandResources by tweak {
    val fetchPackMethod = dexFinder.findMethod {
        matcher {
            modifiers(Modifier.STATIC)
            paramTypes(String::class.java.name, "kotlin.jvm.functions.Function1")
            returnType(Void.TYPE.name)
            usingEqStrings("PlayAssetDelivery")
        }
    } ?: return@tweak

    val getPackPathMethod = dexFinder.findMethod {
        matcher {
            declaredClass(fetchPackMethod.declaringClass.name)
            modifiers(Modifier.STATIC)
            paramTypes(String::class.java.name)
            returnType(String::class.java.name)
        }
    }

    val resolveReactTypeface = dexFinder.findMethod {
        matcher {
            modifiers(Modifier.STATIC)
            paramTypes(
                String::class.java.name,
                Int::class.javaPrimitiveType!!.name,
                AssetManager::class.java.name,
            )
            returnType(Typeface::class.java.name)
            usingEqStrings("BoldBold", "ItalicItalic", "fonts/")
        }
    }
    val resolvePackAssetFile = resolveReactTypeface?.let { caller ->
        dexFinder.findMethod {
            matcher {
                modifiers(Modifier.STATIC)
                paramTypes(String::class.java.name)
                returnType(File::class.java.name)
                addCaller(DexMethod(caller).serialize())
            }
        }
    }
    val packClass = resolvePackAssetFile?.declaringClass
    val fontsReadyField = packClass?.let { cls ->
        dexFinder.findField {
            matcher {
                declaredClass(cls.name)
                type(Boolean::class.javaPrimitiveType!!)
                addReadMethod {
                    declaredClass("com.discord.on_demand_resource.OnDemandResourceModule")
                    name("hasOnDemandResource")
                }
            }
        }
    }
    val fontsDirField = packClass?.let { cls ->
        dexFinder.findField {
            matcher {
                declaredClass(cls.name)
                type(File::class.java)
                addReadMethod(DexMethod(resolvePackAssetFile).serialize())
            }
        }
    }

    val appContextRef = AtomicReference<Context?>(null)
    withAppContext { ctx ->
        appContextRef.set(ctx)
    }

    fun preparePack(ctx: Context, name: String): File {
        val dir = ensurePackExtracted(ctx, name)
        if (name == "fonts") {
            runCatching {
                fontsDirField?.set(null, File(dir, "fonts"))
                fontsReadyField?.setBoolean(null, true)
            }
        }
        return dir
    }

    getPackPathMethod?.hook {
        before {
            val name = args.getOrNull(0) as? String ?: return@before
            val ctx = appContextRef.get() ?: return@before
            if (isBundledPack(ctx.assets, name)) {
                result = preparePack(ctx, name).path
            }
        }
    }

    val invokeMethod = runCatching {
        classLoader.loadClass("kotlin.jvm.functions.Function1").getMethod("invoke", Any::class.java)
    }.getOrNull()

    fetchPackMethod.hook {
        before {
            val name = args.getOrNull(0) as? String ?: return@before
            val ctx = appContextRef.get() ?: return@before
            if (isBundledPack(ctx.assets, name)) {
                val callback = args.getOrNull(1)
                if (name in extractedPacks) {
                    preparePack(ctx, name)
                    callback?.let { runCatching { invokeMethod?.invoke(it, true) } }
                } else {
                    ioScope.launch {
                        preparePack(ctx, name)
                        callback?.let { runCatching { invokeMethod?.invoke(it, true) } }
                    }
                }
                result = null
            }
        }
    }
}
