package rf.legionsily.tablet.board

/**
 * Живые подсказки тренера по несданным нормам ранга.
 * Берутся полные формулировки (desc), а не короткие ярлыки «Бёрпи 30».
 * Набор из 3 норм стабилен в рамках одной тренировки (дата + слот),
 * но меняется от занятия к занятию.
 */
object RankTips {

    fun pickCoachTips(
        athlete: AthleteRow,
        leagues: RankLeagues,
        date: String,
        slot: Int?,
        count: Int = 3,
    ): List<String> {
        val league = resolveLeague(athlete)
        val offset = when (league) {
            3 -> 0
            2 -> 20
            else -> 40
        }
        val descs = leagues.descriptionsFor(league)
        if (descs.isEmpty()) return emptyList()

        val marks = athlete.rankMarks
        val completedFallback = athlete.progressCompleted.coerceIn(0, 20)
        val pending = ArrayList<Pair<Int, String>>()
        for (i in 0 until 20) {
            val markIdx = offset + i
            val done = when {
                marks.size > markIdx -> marks[markIdx]
                marks.isNotEmpty() -> false
                else -> i < completedFallback
            }
            if (done) continue
            val desc = descs.getOrNull(i)?.trim().orEmpty()
            if (desc.isNotEmpty()) pending.add(i to desc)
        }
        if (pending.isEmpty()) return emptyList()

        // Слот 17/18/19 — другая «тренировка» в тот же день → другой набор
        val seed = hashSeed("$date|${slot ?: 0}|${athlete.key}|rank-coach-tips-v2")
        return seededPick(pending, count, seed).map { coachPhrase(it.second) }
    }

    fun formatRankLine(tips: List<String>): String {
        if (tips.isEmpty()) return "все нормы лиги закрыты"
        val intros = listOf(
            "сегодня закрой",
            "на тренировке возьми",
            "попробуй сдать",
            "выполни",
        )
        val intro = intros[hashSeed(tips.joinToString("|")).and(0x7fff) % intros.size]
        return "$intro ${tips.joinToString(", ")}"
    }

    /**
     * Подготовка фразы под «выполни / закрой …»:
     * «30 бёрпи», «20 отжиманий на брусьях», «прыжок в длину — 130 см».
     */
    private fun coachPhrase(raw: String): String {
        var s = raw.trim()
        if (s.isEmpty()) return s
        // Убираем лишние кавычки-ёлочки вокруг названия комплекса
        if (s.startsWith("«") && s.contains("»")) {
            s = s.replace('«', '"').replace('»', '"')
        }
        // С заглавной — в поток после глагола
        s = s.replaceFirstChar { ch ->
            if (ch.isUpperCase()) ch.lowercaseChar() else ch
        }
        // Чуть живее отдельные шаблоны
        s = s
            .replace(Regex("^удержание «стульчика» у стены"), "стульчик у стены")
            .replace(Regex("^удержание \"стульчика\" у стены"), "стульчик у стены")
            .replace(Regex("^подъём по канату — 1 раз"), "1 подъём по канату")
            .replace(Regex("^подъём по канату без ног — (\\d+) раз"), "$1 подъёмов по канату без ног")
            .replace(Regex("^челночный бег (.+) — не медленнее (.+)"), "челночный бег $1 за $2 или быстрее")
        return s
    }

    private fun resolveLeague(athlete: AthleteRow): Int = when {
        athlete.league in 1..3 -> athlete.league
        athlete.leagueLabel.contains("золот", ignoreCase = true) -> 1
        athlete.leagueLabel.contains("сереб", ignoreCase = true) -> 2
        else -> 3
    }

    private fun hashSeed(str: String): Int {
        var h = 2166136261u
        for (ch in str) {
            h = h xor ch.code.toUInt()
            h *= 16777619u
        }
        return h.toInt()
    }

    private fun <T> seededPick(items: List<T>, count: Int, seed: Int): List<T> {
        val pool = items.toMutableList()
        var s = seed.toUInt()
        for (i in pool.lastIndex downTo 1) {
            s = s * 1103515245u + 12345u
            val j = (s % (i + 1).toUInt()).toInt()
            val tmp = pool[i]
            pool[i] = pool[j]
            pool[j] = tmp
        }
        return pool.take(count.coerceAtLeast(0))
    }
}
