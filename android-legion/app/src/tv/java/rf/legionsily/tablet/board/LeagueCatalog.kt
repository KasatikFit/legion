package rf.legionsily.tablet.board

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Справочник лиг почти статичен — храним локально и не зависим от каждого poll.
 * Приоритет: свежий ответ API → диск → дефолты в [RankLeagues].
 */
object LeagueCatalog {
    private const val PREFS = "tv_league_catalog"
    private const val KEY_JSON = "rank_leagues_v1"

    fun load(context: Context): RankLeagues {
        val raw = context.applicationContext
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_JSON, null)
            ?: return RankLeagues()
        return runCatching { fromJson(JSONObject(raw)) }.getOrDefault(RankLeagues())
    }

    fun save(context: Context, leagues: RankLeagues) {
        if (!leagues.isPopulated) return
        context.applicationContext
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_JSON, toJson(leagues).toString())
            .apply()
    }

    /** Берём API, если полный; иначе кэш с диска. */
    fun resolve(fromApi: RankLeagues, cached: RankLeagues): RankLeagues {
        return when {
            fromApi.isPopulated -> fromApi
            cached.isPopulated -> cached
            else -> RankLeagues()
        }
    }

    private fun toJson(leagues: RankLeagues): JSONObject {
        return JSONObject()
            .put("league3Names", JSONArray(leagues.league3Names))
            .put("league3Exercises", JSONArray(leagues.league3Exercises))
            .put("league2Exercises", JSONArray(leagues.league2Exercises))
            .put("league1Exercises", JSONArray(leagues.league1Exercises))
            .put("league3Desc", JSONArray(leagues.league3Desc))
            .put("league2Desc", JSONArray(leagues.league2Desc))
            .put("league1Desc", JSONArray(leagues.league1Desc))
    }

    private fun fromJson(obj: JSONObject): RankLeagues {
        return RankLeagues(
            league3Names = obj.stringList("league3Names"),
            league3Exercises = obj.stringList("league3Exercises"),
            league2Exercises = obj.stringList("league2Exercises"),
            league1Exercises = obj.stringList("league1Exercises"),
            league3Desc = obj.stringList("league3Desc"),
            league2Desc = obj.stringList("league2Desc"),
            league1Desc = obj.stringList("league1Desc"),
        )
    }

    private fun JSONObject.stringList(key: String): List<String> {
        val arr = optJSONArray(key) ?: return emptyList()
        return List(arr.length()) { i ->
            BoardApi.cleanString(arr.optString(i))
        }.filter { it.isNotBlank() }
    }
}
