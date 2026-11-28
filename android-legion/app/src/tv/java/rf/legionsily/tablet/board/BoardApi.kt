package rf.legionsily.tablet.board

import org.json.JSONArray
import org.json.JSONObject
import rf.legionsily.tablet.BuildConfig
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets

object BoardApi {
    private val baseUrl: String
        get() = BuildConfig.BASE_URL.trimEnd('/')

    fun absoluteUrl(path: String?): String {
        val raw = cleanString(path)
        if (raw.isEmpty()) return ""
        if (raw.startsWith("http://", ignoreCase = true) ||
            raw.startsWith("https://", ignoreCase = true)
        ) {
            return raw
        }
        return "$baseUrl/${raw.trimStart('/')}"
    }

    fun fetchState(coach: String = BuildConfig.COACH_SLUG): BoardState {
        val url = URL(
            "$baseUrl/api/board/state.php?coach=${java.net.URLEncoder.encode(coach, "UTF-8")}"
        )
        val conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 12_000
            readTimeout = 12_000
            requestMethod = "GET"
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Cache-Control", "no-cache")
        }
        try {
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.use { input ->
                BufferedReader(InputStreamReader(input, StandardCharsets.UTF_8)).readText()
            }.orEmpty()
            if (code !in 200..299) {
                val err = runCatching {
                    cleanString(JSONObject(body).optString("error"))
                }.getOrNull()
                throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "HTTP $code")
            }
            return parseState(JSONObject(body))
        } finally {
            conn.disconnect()
        }
    }

    /** JSONObject.optString returns literal "null" for JSON null — strip that. */
    fun cleanString(raw: String?): String {
        val s = (raw ?: "").trim()
        return if (s.isEmpty() || s.equals("null", ignoreCase = true)) "" else s
    }

    private fun parseState(json: JSONObject): BoardState {
        val sessionObj = json.optJSONObject("session") ?: JSONObject()
        val coachObj = json.optJSONObject("coach") ?: JSONObject()
        val ranksObj = json.optJSONObject("rankLeagues") ?: JSONObject()
        val present = parseAthletes(json.optJSONArray("present"))
        val photoUrls = parsePhotoUrls(json.optJSONArray("rosterAll"))
            .ifEmpty { present.map { it.photo }.filter { it.isNotBlank() } }
        return BoardState(
            date = json.cleanString("date"),
            planText = json.cleanString("planText"),
            presentCount = json.optInt("presentCount"),
            present = present,
            photoUrls = photoUrls,
            session = SessionInfo(
                label = sessionObj.cleanString("label").ifBlank { "Перерыв" },
                endsLabel = sessionObj.cleanString("endsLabel"),
                displaySlot = sessionObj.optIntOrNull("displaySlot"),
                clockSlot = sessionObj.optIntOrNull("clockSlot"),
                activeSlot = sessionObj.optIntOrNull("activeSlot"),
                slotEndMinute = sessionObj.optInt("slotEndMinute", 55),
            ),
            events = parseEvents(json.optJSONArray("events")),
            serverTime = json.optLong("serverTime", System.currentTimeMillis() / 1000L),
            coachName = coachObj.cleanString("name").ifBlank {
                coachObj.cleanString("slug")
            },
            slotEndMinute = sessionObj.optInt("slotEndMinute", 55),
            rankLeagues = RankLeagues(
                league3Names = ranksObj.stringList("league3Names"),
                league3Exercises = ranksObj.stringList("league3Exercises"),
                league2Exercises = ranksObj.stringList("league2Exercises"),
                league1Exercises = ranksObj.stringList("league1Exercises"),
                league3Desc = ranksObj.stringList("league3Desc"),
                league2Desc = ranksObj.stringList("league2Desc"),
                league1Desc = ranksObj.stringList("league1Desc"),
            ),
        )
    }

    private fun parsePhotoUrls(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val out = LinkedHashSet<String>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val url = absoluteUrl(o.cleanString("photo"))
            if (url.isNotBlank()) out.add(url)
        }
        return out.toList()
    }

    private fun parseAthletes(arr: JSONArray?): List<AthleteRow> {
        if (arr == null) return emptyList()
        val out = ArrayList<AthleteRow>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val progress = o.optJSONObject("rankProgress")
            out.add(
                AthleteRow(
                    key = o.cleanString("key"),
                    name = o.cleanString("name"),
                    photo = absoluteUrl(o.cleanString("photo")),
                    place = o.optIntOrNull("place"),
                    rankName = o.cleanString("rankName"),
                    league = o.optInt("league"),
                    leagueLabel = o.cleanString("leagueLabel"),
                    progressCompleted = progress?.optInt("completed") ?: 0,
                    progressTotal = progress?.optInt("total") ?: 20,
                    rankMarks = parseMarks(o.optJSONArray("rankMarks")),
                    focus = parseFocus(o.optJSONObject("focus")),
                )
            )
        }
        return out
    }

    private fun parseFocus(obj: JSONObject?): AthleteFocus? {
        if (obj == null || obj === JSONObject.NULL) return null
        val weak = obj.optJSONObject("weak")
        val strong = obj.optJSONObject("strong")
        val focus = AthleteFocus(
            firstName = obj.cleanString("firstName"),
            weakLabel = weak?.cleanString("label").orEmpty(),
            weakPlace = weak?.optIntOrNull("place"),
            weakAction = weak?.cleanString("action").orEmpty(),
            strongLabel = strong?.cleanString("label").orEmpty(),
            strongPlace = strong?.optIntOrNull("place"),
        )
        return if (focus.hasContent || focus.firstName.isNotBlank()) focus else null
    }

    private fun parseMarks(arr: JSONArray?): List<Boolean> {
        if (arr == null) return emptyList()
        // PHP отдаёт 60 значений 0/1; длина может быть меньше — дополним false
        val raw = List(arr.length()) { i ->
            when (val v = arr.opt(i)) {
                is Boolean -> v
                is Number -> v.toInt() != 0
                is String -> {
                    val s = cleanString(v)
                    s == "1" || s.equals("true", true)
                }
                JSONObject.NULL, null -> false
                else -> false
            }
        }
        return if (raw.size >= 60) raw else raw + List(60 - raw.size) { false }
    }

    private fun parseEvents(arr: JSONArray?): List<BoardEvent> {
        if (arr == null) return emptyList()
        val out = ArrayList<BoardEvent>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val payload = o.optJSONObject("payload") ?: JSONObject()
            val progress = payload.optJSONObject("rankProgress")
            out.add(
                BoardEvent(
                    id = o.cleanString("id"),
                    type = o.cleanString("type"),
                    athleteKey = o.cleanString("athleteKey"),
                    name = o.cleanString("name"),
                    photo = absoluteUrl(o.cleanString("photo")),
                    ts = o.optLong("ts"),
                    payload = EventPayload(
                        exercise = payload.cleanString("exercise"),
                        exerciseLabel = payload.cleanString("exerciseLabel"),
                        value = payload.optDoubleOrNull("value"),
                        previousValue = payload.optDoubleOrNull("previousValue"),
                        valueDelta = payload.optDoubleOrNull("valueDelta"),
                        resultLine = payload.cleanString("resultLine"),
                        place = payload.optIntOrNull("place"),
                        prevPlace = payload.optIntOrNull("prevPlace"),
                        placeDelta = payload.optIntOrNull("placeDelta"),
                        rankName = payload.cleanString("rankName"),
                        league = payload.optInt("league"),
                        leagueLabel = payload.cleanString("leagueLabel"),
                        markIndex = payload.optIntOrNull("markIndex"),
                        progressCompleted = progress?.optIntOrNull("completed"),
                        progressTotal = progress?.optIntOrNull("total"),
                    ),
                )
            )
        }
        return out
    }

    private fun JSONObject.cleanString(key: String, fallback: String = ""): String {
        if (!has(key) || isNull(key)) return fallback
        return BoardApi.cleanString(optString(key, fallback)).ifBlank { fallback }
    }

    private fun JSONObject.stringList(key: String): List<String> {
        val arr = optJSONArray(key) ?: return emptyList()
        return List(arr.length()) { i -> cleanString(arr.optString(i)) }
            .filter { it.isNotBlank() }
    }

    private fun JSONObject.optIntOrNull(key: String): Int? {
        if (!has(key) || isNull(key)) return null
        val v = opt(key) ?: return null
        return when (v) {
            is Number -> v.toInt()
            is String -> cleanString(v).toIntOrNull()
            else -> null
        }
    }

    private fun JSONObject.optDoubleOrNull(key: String): Double? {
        if (!has(key) || isNull(key)) return null
        val v = opt(key) ?: return null
        return when (v) {
            is Number -> v.toDouble()
            is String -> cleanString(v).toDoubleOrNull()
            else -> null
        }
    }
}
