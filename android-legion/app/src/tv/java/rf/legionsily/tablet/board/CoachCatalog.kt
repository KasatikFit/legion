package rf.legionsily.tablet.board

import android.content.Context
import rf.legionsily.tablet.BuildConfig

data class BoardCoach(
    val slug: String,
    val name: String,
    val photoPath: String,
) {
    val photoUrl: String
        get() = BoardApi.absoluteUrl(photoPath)
}

object CoachCatalog {
    private const val PREFS = "ltv_coach"
    private const val KEY_SLUG = "coach_slug"

    /** Тренеры с доступом к ТВ-борду (порядок = UI). */
    val ALL: List<BoardCoach> = listOf(
        BoardCoach(
            slug = "kasatkin",
            name = "Касаткин Алексей",
            photoPath = "/images/coach-icons/coach-icon-kasatkin.png",
        ),
        BoardCoach(
            slug = "zubchenko-aleksandr",
            name = "Зубченко Александр",
            photoPath = "/images/coach-icons/coach-icon-zubchenko-aleksandr.png",
        ),
    )

    fun find(slug: String?): BoardCoach? =
        ALL.firstOrNull { it.slug == slug }

    fun default(): BoardCoach =
        find(BuildConfig.COACH_SLUG) ?: ALL.first()

    fun loadSavedSlug(context: Context): String? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return prefs.getString(KEY_SLUG, null)?.takeIf { it.isNotBlank() }
    }

    fun saveSlug(context: Context, slug: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SLUG, slug)
            .apply()
    }
}
