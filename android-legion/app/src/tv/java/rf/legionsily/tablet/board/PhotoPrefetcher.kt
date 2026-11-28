package rf.legionsily.tablet.board

import android.content.Context
import coil.imageLoader
import coil.request.CachePolicy
import coil.request.ImageRequest

/**
 * Фоновая прокачка фото всего зала в Coil disk-cache.
 * На тренировке карточки бьют в кэш и почти не ходят в сеть.
 */
object PhotoPrefetcher {
    @Volatile
    private var lastFingerprint: String = ""

    fun prefetch(context: Context, urls: Collection<String>) {
        val clean = urls
            .asSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()
            .toList()
        if (clean.isEmpty()) return

        val fingerprint = clean.sorted().joinToString("|")
        if (fingerprint == lastFingerprint) return
        lastFingerprint = fingerprint

        val appCtx = context.applicationContext
        val loader = appCtx.imageLoader
        for (url in clean) {
            loader.enqueue(
                ImageRequest.Builder(appCtx)
                    .data(url)
                    .memoryCachePolicy(CachePolicy.ENABLED)
                    .diskCachePolicy(CachePolicy.ENABLED)
                    .networkCachePolicy(CachePolicy.ENABLED)
                    .build(),
            )
        }
    }
}
