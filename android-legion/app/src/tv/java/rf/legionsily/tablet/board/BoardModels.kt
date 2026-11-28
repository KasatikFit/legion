package rf.legionsily.tablet.board

data class BoardState(
    val date: String = "",
    val planText: String = "",
    val presentCount: Int = 0,
    val present: List<AthleteRow> = emptyList(),
    /** URL фото всего зала (rosterAll) — для prefetch в Coil disk-cache. */
    val photoUrls: List<String> = emptyList(),
    val session: SessionInfo = SessionInfo(),
    val events: List<BoardEvent> = emptyList(),
    val serverTime: Long = 0L,
    val coachName: String = "",
    val slotEndMinute: Int = 55,
    val rankLeagues: RankLeagues = RankLeagues(),
)

data class SessionInfo(
    val label: String = "Перерыв",
    val endsLabel: String = "",
    val displaySlot: Int? = null,
    val clockSlot: Int? = null,
    val activeSlot: Int? = null,
    val slotEndMinute: Int = 55,
)

data class AthleteRow(
    val key: String,
    val name: String,
    val photo: String,
    val place: Int?,
    val rankName: String,
    val league: Int,
    val leagueLabel: String,
    val progressCompleted: Int,
    val progressTotal: Int,
    val rankMarks: List<Boolean> = emptyList(),
    val focus: AthleteFocus? = null,
) {
    val displayRank: String
        get() = rankName.ifBlank { leagueLabel }.ifBlank { "—" }
}

data class AthleteFocus(
    val firstName: String = "",
    val weakLabel: String = "",
    val weakPlace: Int? = null,
    val weakAction: String = "",
    val strongLabel: String = "",
    val strongPlace: Int? = null,
) {
    val hasContent: Boolean
        get() = weakLabel.isNotBlank() || strongLabel.isNotBlank()
}

data class RankLeagues(
    val league3Names: List<String> = emptyList(),
    val league3Exercises: List<String> = emptyList(),
    val league2Exercises: List<String> = emptyList(),
    val league1Exercises: List<String> = emptyList(),
    val league3Desc: List<String> = emptyList(),
    val league2Desc: List<String> = emptyList(),
    val league1Desc: List<String> = emptyList(),
) {
    /** Есть ли полезные данные с сервера/диска (не пустой каркас). */
    val isPopulated: Boolean
        get() = league3Desc.isNotEmpty() ||
            league2Desc.isNotEmpty() ||
            league1Desc.isNotEmpty() ||
            league3Exercises.isNotEmpty()

    fun exercisesFor(league: Int): List<String> {
        val fromApi = when (league) {
            2 -> league2Exercises
            1 -> league1Exercises
            else -> league3Exercises
        }
        return fromApi.ifEmpty {
            when (league) {
                2 -> DEFAULT_L2
                1 -> DEFAULT_L1
                else -> DEFAULT_L3
            }
        }
    }

    /** Полные формулировки норм — для подсказок тренера в анализе. */
    fun descriptionsFor(league: Int): List<String> {
        val fromApi = when (league) {
            2 -> league2Desc
            1 -> league1Desc
            else -> league3Desc
        }
        return fromApi.ifEmpty {
            when (league) {
                2 -> DEFAULT_L2_DESC
                1 -> DEFAULT_L1_DESC
                else -> DEFAULT_L3_DESC
            }
        }
    }

    companion object {
        val DEFAULT_L3 = listOf(
            "Отжим. 20", "Подтяг. 3", "Выпады 30", "Прыжок 130см", "Присед 50",
            "Ситапы 50", "Стойка на руках 40с", "Вис нижний 1мин", "Челнок 3х10 9.2с", "Планка 3мин",
            "Бёрпи 30", "Выпрыг. 40", "Стульчик 3мин", "Канат 1 раз", "Трастеры 30",
            "Зашагивания 40", "НКП 5", "Жим лёжа 1/2 веса", "Вис согнутые 20с", "Скакалка 100",
        )
        val DEFAULT_L2 = listOf(
            "Отжим. 50", "Подтяг. 10", "Выпады 100", "Жим лёжа =вес", "Минотавр 1 гиря 15мин",
            "Брусья 20", "Присед 300", "Уголок 20с", "Стойка на руках 1мин", "Вис 2мин",
            "Челнок 10х10 27с", "Отжим. кольца 5", "Отжим. стойка 5", "Махи гирей 125", "Бёрпи 50",
            "Выпрыг. 100", "НКП 10", "Турецкие 100", "Канат уголок 3", "Стойка кулаки 5мин",
        )
        val DEFAULT_L1 = listOf(
            "Подтяг. уголок 10", "Отжим. кольца 10", "Уголок 30с", "Минотавр 2 гири 15мин", "Отжим. 100",
            "Бёрпи 100", "Подтяг. строгие 15", "Брусья 30", "Жим лёжа 5раз", "Турецкий 50%",
            "Канаты без ног 5", "НКП 15", "Тест Купера 3мин", "Выходы 3", "Выпады 200",
            "Тяги подбородок 100", "Рывки гири 100", "Трастеры 2 гири 50", "Отжим. 1 рука 5+5", "Стойка кулаки 10мин",
        )
        val DEFAULT_L3_DESC = listOf(
            "20 отжиманий от пола", "3 подтягивания", "30 выпадов", "прыжок в длину с места на 130 см",
            "50 приседаний", "50 подъёмов корпуса", "стойку на руках 40 секунд",
            "вис на перекладине нижним хватом 1 минуту", "челночный бег 3×10 м за 9,2 сек или быстрее",
            "планку 3 минуты", "30 бёрпи", "40 выпрыгиваний", "стульчик у стены 3 минуты",
            "1 подъём по канату", "30 трастеров", "40 зашагиваний на тумбу",
            "5 подтягиваний «ноги к перекладине»", "жим лёжа на половину своего веса",
            "вис согнутыми ногами 20 секунд", "100 прыжков на скакалке",
        )
        val DEFAULT_L2_DESC = listOf(
            "50 отжиманий от пола", "10 подтягиваний", "100 выпадов", "жим лёжа на свой вес",
            "«Минотавр» с одной гирей 15 минут", "20 отжиманий на брусьях", "300 приседаний",
            "уголок 20 секунд", "стойку на руках 1 минуту", "вис на перекладине 2 минуты",
            "челночный бег 10×10 м за 27 сек или быстрее", "5 отжиманий на кольцах",
            "5 отжиманий в стойке на руках", "125 махов гирей", "50 бёрпи", "100 выпрыгиваний",
            "10 подтягиваний «ноги к перекладине»", "100 турецких подъёмов",
            "3 повтора канат + уголок", "стойку на кулаках 5 минут",
        )
        val DEFAULT_L1_DESC = listOf(
            "10 подтягиваний с уголком", "10 отжиманий на кольцах", "уголок 30 секунд",
            "«Минотавр» с двумя гирями 15 минут", "100 отжиманий", "100 бёрпи",
            "15 строгих подтягиваний", "30 отжиманий на брусьях", "5 повторений жима лёжа",
            "турецкий подъём на 50% веса", "5 подъёмов по канату без ног",
            "15 подтягиваний «ноги к перекладине»", "тест Купера 3 минуты",
            "3 выхода силой на перекладине", "200 выпадов", "100 тяг к подбородку",
            "100 рывков гири", "50 трастеров с двумя гирями", "отжимания на одной руке 5+5",
            "стойку на кулаках 10 минут",
        )
    }
}

data class BoardEvent(
    val id: String,
    val type: String,
    val athleteKey: String,
    val name: String,
    val photo: String,
    val ts: Long,
    val payload: EventPayload,
)

data class EventPayload(
    val exercise: String = "",
    val exerciseLabel: String = "",
    val value: Double? = null,
    val previousValue: Double? = null,
    val valueDelta: Double? = null,
    /** Готовая живая фраза с сервера: «Выполнил 40 отжиманий (+3)» */
    val resultLine: String = "",
    val place: Int? = null,
    val prevPlace: Int? = null,
    val placeDelta: Int? = null,
    val rankName: String = "",
    val league: Int = 0,
    val leagueLabel: String = "",
    val markIndex: Int? = null,
    val progressCompleted: Int? = null,
    val progressTotal: Int? = null,
)

data class Celebration(
    val kind: Kind,
    val name: String,
    val rest: String,
    val photo: String,
    val line: String,
    val rankName: String = "",
    val rankIndex: Int = -1,
    /** 3 бронза · 2 серебро · 1 золото — для эпичного ранга */
    val league: Int = 3,
    val leagueLabel: String = "",
    val progressFilled: Int = 0,
    val progressTotal: Int = 20,
    val place: Int? = null,
    val prevPlace: Int? = null,
    val placeDelta: Int? = null,
) {
    enum class Kind { BASIC, RANK }

    /** Эпичное повышение ранга (любая лига). */
    val isRankUp: Boolean
        get() = kind == Kind.RANK

    val leagueTitle: String
        get() = when (league) {
            1 -> "I лига · Золото"
            2 -> "II лига · Серебро"
            else -> "III лига · Бронза"
        }

    /** Поднялся в рейтинге (есть дельта или хотя бы текущее место). */
    val climbed: Boolean
        get() = (placeDelta != null && placeDelta > 0) || place != null
}

sealed class BoardUiStatus {
    data object Loading : BoardUiStatus()
    data class Ready(val board: BoardState) : BoardUiStatus()
    data class Error(val message: String, val board: BoardState? = null) : BoardUiStatus()
}
