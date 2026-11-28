package rf.legionsily.tablet.board

import android.content.Context
import coil.request.CachePolicy
import coil.request.ImageRequest

/** ImageRequest: сначала disk/memory cache, сеть только при промахе. */
fun athletePhotoRequest(context: Context, url: String): ImageRequest {
    return ImageRequest.Builder(context)
        .data(url)
        .memoryCachePolicy(CachePolicy.ENABLED)
        .diskCachePolicy(CachePolicy.ENABLED)
        .networkCachePolicy(CachePolicy.ENABLED)
        .build()
}
