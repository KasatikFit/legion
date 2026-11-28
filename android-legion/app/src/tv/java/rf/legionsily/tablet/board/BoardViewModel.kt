package rf.legionsily.tablet.board

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class TvBoardUi(
    /** null = экран выбора тренера */
    val coachSlug: String? = null,
    val coachName: String = "",
    val status: BoardUiStatus = BoardUiStatus.Loading,
    val rosterPage: Int = 0,
    val focusSlide: Int = 0,
    val celebration: Celebration? = null,
    val clockLabel: String = BoardClock.formatClock(),
    val countdown: BoardClock.Countdown = BoardClock.countdown(System.currentTimeMillis()),
    val muted: Boolean = false,
)

class BoardViewModel(app: Application) : AndroidViewModel(app) {
    companion object {
        const val ROSTER_PAGE_SIZE = 8
        const val ROSTER_PAGE_MS = 10_000L
        const val FOCUS_SLIDE_MS = 8_000L
        const val POLL_MS = 2_500L
        const val CELEB_BASIC_MS = 4_500L
        const val CELEB_RANK_MS = 12_000L
        /** Пауза между окошками, чтобы шли друг за другом, а не встык. */
        const val CELEB_GAP_MS = 1_200L
    }

    private val _ui = MutableStateFlow(TvBoardUi())
    val ui: StateFlow<TvBoardUi> = _ui.asStateFlow()

    private val seenEventIds = LinkedHashSet<String>()
    private var seededEvents = false
    private val celebQueue = ArrayDeque<Celebration>()
    private var celebJob: Job? = null
    private var clockOffsetMs = 0L
    private var cachedLeagues: RankLeagues = LeagueCatalog.load(app)
    private var pollJob: Job? = null

    init {
        viewModelScope.launch { pageLoop() }
        viewModelScope.launch { focusLoop() }
        viewModelScope.launch { tickLoop() }
    }

    fun toggleMute() {
        _ui.update { it.copy(muted = !it.muted) }
    }

    /** Выбор тренера с экрана старта — затем табло. */
    fun selectCoach(coach: BoardCoach) {
        CoachCatalog.saveSlug(getApplication(), coach.slug)
        seenEventIds.clear()
        seededEvents = false
        celebQueue.clear()
        celebJob?.cancel()
        celebJob = null
        _ui.update {
            it.copy(
                coachSlug = coach.slug,
                coachName = coach.name,
                status = BoardUiStatus.Loading,
                celebration = null,
                rosterPage = 0,
                focusSlide = 0,
            )
        }
        startPolling()
    }

    /** Вернуться к выбору тренера (долгое удержание / меню). */
    fun clearCoach() {
        pollJob?.cancel()
        pollJob = null
        celebJob?.cancel()
        celebJob = null
        celebQueue.clear()
        seenEventIds.clear()
        seededEvents = false
        _ui.update {
            TvBoardUi(
                muted = it.muted,
                clockLabel = it.clockLabel,
                countdown = it.countdown,
            )
        }
    }

    private fun startPolling() {
        pollJob?.cancel()
        pollJob = viewModelScope.launch { pollLoop() }
    }

    private suspend fun pollLoop() {
        while (viewModelScope.isActive) {
            val slug = _ui.value.coachSlug ?: return
            try {
                val raw = withContext(Dispatchers.IO) {
                    BoardApi.fetchState(slug)
                }
                val board = applyLocalCaches(raw)
                val localNow = System.currentTimeMillis()
                if (board.serverTime > 0L) {
                    clockOffsetMs = board.serverTime * 1000L - localNow
                }
                ingestEvents(board.events)
                PhotoPrefetcher.prefetch(getApplication(), board.photoUrls)
                _ui.update { prev ->
                    val pages = pageCount(board.present.size)
                    val page = prev.rosterPage.coerceIn(0, (pages - 1).coerceAtLeast(0))
                    prev.copy(
                        status = BoardUiStatus.Ready(board),
                        rosterPage = page,
                    )
                }
            } catch (e: Exception) {
                _ui.update { prev ->
                    val keep = (prev.status as? BoardUiStatus.Ready)?.board
                        ?: (prev.status as? BoardUiStatus.Error)?.board
                    prev.copy(
                        status = BoardUiStatus.Error(
                            e.message ?: "Ошибка загрузки",
                            keep,
                        )
                    )
                }
            }
            delay(POLL_MS)
        }
    }

    private fun applyLocalCaches(board: BoardState): BoardState {
        if (board.rankLeagues.isPopulated) {
            LeagueCatalog.save(getApplication(), board.rankLeagues)
            cachedLeagues = board.rankLeagues
        }
        val leagues = LeagueCatalog.resolve(board.rankLeagues, cachedLeagues)
        return if (leagues === board.rankLeagues) board else board.copy(rankLeagues = leagues)
    }

    private suspend fun pageLoop() {
        while (viewModelScope.isActive) {
            delay(ROSTER_PAGE_MS)
            _ui.update { prev ->
                val board = currentBoard(prev) ?: return@update prev
                val pages = pageCount(board.present.size)
                if (pages <= 1) return@update prev.copy(rosterPage = 0)
                prev.copy(rosterPage = (prev.rosterPage + 1) % pages)
            }
        }
    }

    private suspend fun focusLoop() {
        while (viewModelScope.isActive) {
            delay(FOCUS_SLIDE_MS)
            _ui.update { prev ->
                val board = currentBoard(prev) ?: return@update prev
                val n = board.present.count { it.focus?.hasContent == true }
                if (n <= 1) return@update prev.copy(focusSlide = 0)
                prev.copy(focusSlide = (prev.focusSlide + 1) % n)
            }
        }
    }

    private fun currentBoard(ui: TvBoardUi): BoardState? = when (val s = ui.status) {
        is BoardUiStatus.Ready -> s.board
        is BoardUiStatus.Error -> s.board
        else -> null
    }

    private suspend fun tickLoop() {
        while (viewModelScope.isActive) {
            val now = System.currentTimeMillis() + clockOffsetMs
            val endMinute = when (val s = _ui.value.status) {
                is BoardUiStatus.Ready -> s.board.slotEndMinute
                is BoardUiStatus.Error -> s.board?.slotEndMinute ?: 55
                else -> 55
            }
            _ui.update {
                it.copy(
                    clockLabel = BoardClock.formatClock(now),
                    countdown = BoardClock.countdown(now, endMinute),
                )
            }
            delay(1000L)
        }
    }

    private fun pageCount(n: Int): Int =
        maxOf(1, (n + ROSTER_PAGE_SIZE - 1) / ROSTER_PAGE_SIZE)

    private fun ingestEvents(events: List<BoardEvent>) {
        if (!seededEvents) {
            events.forEach { seenEventIds.add(it.id) }
            seededEvents = true
            return
        }
        for (evt in events) {
            if (evt.id.isBlank() || !seenEventIds.add(evt.id)) continue
            trimSeen()
            val celeb = celebrationFromEvent(evt) ?: continue
            enqueueCelebration(celeb)
        }
    }

    private fun trimSeen() {
        while (seenEventIds.size > 80) {
            val first = seenEventIds.firstOrNull() ?: break
            seenEventIds.remove(first)
        }
    }

    private fun enqueueCelebration(celeb: Celebration) {
        if (_ui.value.celebration != null || celebJob?.isActive == true) {
            celebQueue.addLast(celeb)
            return
        }
        showCelebration(celeb)
    }

    private fun showCelebration(celeb: Celebration) {
        _ui.update { it.copy(celebration = celeb) }
        celebJob?.cancel()
        celebJob = viewModelScope.launch {
            val hold = if (celeb.isRankUp) CELEB_RANK_MS else CELEB_BASIC_MS
            delay(hold)
            _ui.update { it.copy(celebration = null) }
            val next = celebQueue.removeFirstOrNull() ?: return@launch
            delay(CELEB_GAP_MS)
            showCelebration(next)
        }
    }

    private fun celebrationFromEvent(evt: BoardEvent): Celebration? {
        if (evt.type != "rank" && evt.type != "result") return null
        val (surname, rest) = BoardClock.splitName(evt.name)
        val rankLeague = resolveRankUpLeague(evt)
        val line = when (evt.type) {
            "result" -> formatResultLine(evt.payload)
            "rank" -> if (evt.payload.rankName.isNotBlank()) {
                "Ранг: ${evt.payload.rankName}"
            } else {
                "Новая норма"
            }
            else -> return null
        }
        val mark = evt.payload.markIndex
        val filled = when {
            rankLeague != null && mark != null -> {
                val expectedLeague = rankLeague
                val markLeague = when {
                    mark in 0..19 -> 3
                    mark in 20..39 -> 2
                    mark in 40..59 -> 1
                    else -> expectedLeague
                }
                // Закрыли последнюю норму лиги — сервер уже мог переключить league
                if (markLeague != evt.payload.league && mark % 20 == 19) 20
                else evt.payload.progressCompleted
                    ?: ((mark % 20) + 1)
            }
            evt.payload.progressCompleted != null -> evt.payload.progressCompleted
            mark != null && mark in 0..59 -> (mark % 20) + 1
            else -> 0
        }
        val localIndex = when {
            mark == null -> -1
            mark in 0..59 -> mark % 20
            else -> -1
        }
        return Celebration(
            kind = if (rankLeague != null) Celebration.Kind.RANK else Celebration.Kind.BASIC,
            name = surname.ifBlank { evt.name },
            rest = rest,
            photo = evt.photo,
            line = line,
            rankName = if (rankLeague != null) {
                evt.payload.rankName.ifBlank { "Ранг" }
            } else evt.payload.rankName,
            rankIndex = if (rankLeague != null) localIndex.coerceIn(0, 19) else -1,
            league = rankLeague ?: 3,
            leagueLabel = evt.payload.leagueLabel,
            progressFilled = filled,
            progressTotal = evt.payload.progressTotal ?: 20,
            // При повышении ранга блок места не показываем
            place = if (rankLeague != null) null else evt.payload.place,
            prevPlace = if (rankLeague != null) null else evt.payload.prevPlace,
            placeDelta = if (rankLeague != null) null else evt.payload.placeDelta,
        )
    }

    /**
     * Эпичное поздравление: любая лига (бронза 0..19, серебро 20..39, золото 40..59).
     * @return 3|2|1 или null если не rank-up
     */
    private fun resolveRankUpLeague(evt: BoardEvent): Int? {
        if (evt.type != "rank") return null
        val mark = evt.payload.markIndex
        if (mark != null) {
            when (mark) {
                in 0..19 -> return 3
                in 20..39 -> return 2
                in 40..59 -> return 1
            }
        }
        when (evt.payload.league) {
            1, 2, 3 -> return evt.payload.league
        }
        val label = evt.payload.leagueLabel.lowercase()
        return when {
            label.contains("золот") -> 1
            label.contains("сереб") -> 2
            label.contains("бронз") -> 3
            else -> null
        }
    }

    /** Живая фраза с сервера или локальный fallback. */
    private fun formatResultLine(p: EventPayload): String {
        if (p.resultLine.isNotBlank()) return p.resultLine
        val value = p.value ?: return p.exerciseLabel.ifBlank { "Новый результат" }
        val vStr = if (value == value.toLong().toDouble()) value.toLong().toString() else value.toString()
        val delta = p.valueDelta ?: p.previousValue?.let { value - it }?.takeIf { it > 0 }
        val plus = delta?.let {
            val d = if (it == it.toLong().toDouble()) it.toLong().toString() else it.toString()
            " (+$d)"
        }.orEmpty()
        return when (p.exercise) {
            "push" -> "Выполнил $vStr ${ruPlural(value, "отжимание", "отжимания", "отжиманий")}$plus"
            "pull" -> "Выполнил $vStr ${ruPlural(value, "подтягивание", "подтягивания", "подтягиваний")}$plus"
            "hang" -> "Провисел $vStr ${ruPlural(value, "секунду", "секунды", "секунд")}$plus"
            "burpee" -> "Сделал $vStr бёрпи$plus"
            "crunch" -> "Сделал $vStr ${ruPlural(value, "скручивание", "скручивания", "скручиваний")}$plus"
            "jump" -> "Прыгнул на $vStr ${ruPlural(value, "сантиметр", "сантиметра", "сантиметров")}$plus"
            else -> {
                val label = p.exerciseLabel.ifBlank { p.exercise }.ifBlank { "Результат" }
                "$label: $vStr$plus"
            }
        }
    }

    private fun ruPlural(n: Double, one: String, few: String, many: String): String {
        val v = kotlin.math.abs(n.toInt())
        val mod100 = v % 100
        val mod10 = v % 10
        return when {
            mod100 in 11..14 -> many
            mod10 == 1 -> one
            mod10 in 2..4 -> few
            else -> many
        }
    }
}
