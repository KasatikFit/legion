package rf.legionsily.tablet.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import rf.legionsily.tablet.board.AthleteRow
import rf.legionsily.tablet.board.BoardClock
import rf.legionsily.tablet.board.BoardState
import rf.legionsily.tablet.board.BoardUiStatus
import rf.legionsily.tablet.board.BoardViewModel
import rf.legionsily.tablet.board.TvBoardUi
import kotlin.math.ceil

@Composable
fun TvBoardScreen(viewModel: BoardViewModel) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    if (ui.coachSlug == null) {
        CoachPickerScreen(onPick = viewModel::selectCoach)
        return
    }
    Box(
        Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF141210), TvColors.Bg, Color(0xFF0C0B0A))
                )
            )
    ) {
        when (val status = ui.status) {
            is BoardUiStatus.Loading -> LoadingPane()
            is BoardUiStatus.Error -> {
                val board = status.board
                if (board != null) {
                    BoardContent(board, ui, onChangeCoach = viewModel::clearCoach)
                    ErrorBanner(status.message)
                } else {
                    ErrorPane(status.message, onChangeCoach = viewModel::clearCoach)
                }
            }
            is BoardUiStatus.Ready -> BoardContent(
                status.board,
                ui,
                onChangeCoach = viewModel::clearCoach,
            )
        }
        CelebrationOverlay(
            celebration = ui.celebration,
            muted = false,
        )
    }
}

@Composable
private fun BoardContent(
    board: BoardState,
    ui: TvBoardUi,
    onChangeCoach: () -> Unit = {},
) {
    val slot = board.session.displaySlot ?: board.session.clockSlot
    val present = board.present
    val pages = maxOf(1, ceil(present.size / BoardViewModel.ROSTER_PAGE_SIZE.toDouble()).toInt())
    val page = ui.rosterPage.coerceIn(0, pages - 1)
    val slice = if (slot == null) {
        emptyList()
    } else {
        val start = page * BoardViewModel.ROSTER_PAGE_SIZE
        present.drop(start).take(BoardViewModel.ROSTER_PAGE_SIZE)
    }
    val coachLabel = board.coachName.ifBlank { ui.coachName }.ifBlank { "Легион Силы" }

    Column(
        Modifier
            .fillMaxSize()
            .padding(horizontal = 22.dp, vertical = 12.dp)
    ) {
        Header(
            clock = ui.clockLabel,
            countdown = ui.countdown,
            coachName = coachLabel,
            onChangeCoach = onChangeCoach,
        )
        Spacer(Modifier.height(10.dp))
        Row(
            Modifier
                .weight(1f)
                .fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Column(
                Modifier
                    .weight(0.62f)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(18.dp))
                    .background(TvColors.Panel.copy(alpha = 0.92f))
                    .border(1.dp, TvColors.Line, RoundedCornerShape(18.dp))
                    .padding(12.dp)
            ) {
                if (slot == null) {
                    BreakPanel(ui.countdown)
                } else {
                    RosterGrid(slice)
                }
            }
            Column(
                Modifier
                    .weight(0.38f)
                    .fillMaxHeight(),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Column(
                    Modifier
                        .weight(0.55f)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(TvColors.Panel.copy(alpha = 0.92f))
                        .border(1.dp, TvColors.Line, RoundedCornerShape(18.dp))
                        .padding(14.dp)
                ) {
                    Text(
                        text = "План тренировки",
                        color = TvColors.Amber,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(8.dp))
                    PlanPane(board.planText)
                }
                Column(
                    Modifier
                        .weight(0.45f)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(TvColors.Panel.copy(alpha = 0.92f))
                        .border(1.dp, TvColors.Line, RoundedCornerShape(18.dp))
                        .padding(12.dp)
                ) {
                    AnalysisPanel(
                        athletes = present,
                        leagues = board.rankLeagues,
                        date = board.date,
                        slot = slot ?: ui.countdown.nextSlot,
                        focusSlide = ui.focusSlide,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }
}

@Composable
private fun Header(
    clock: String,
    countdown: BoardClock.Countdown,
    coachName: String = "Легион Силы",
    onChangeCoach: () -> Unit = {},
) {
    Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(56.dp)
                .clip(CircleShape)
                .background(TvColors.Amber.copy(alpha = 0.15f))
                .border(2.dp, TvColors.Amber2, CircleShape)
                .clickable(onClick = onChangeCoach),
            contentAlignment = Alignment.Center,
        ) {
            Text("LS", color = TvColors.Amber, fontWeight = FontWeight.Bold, fontSize = 18.sp)
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(
                text = "Легион Силы",
                color = TvColors.Text,
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = coachName,
                color = TvColors.Muted,
                fontSize = 16.sp,
                modifier = Modifier.clickable(onClick = onChangeCoach),
            )
        }
        CountdownRing(countdown)
        Spacer(Modifier.width(16.dp))
        Text(clock, color = TvColors.Text, fontSize = 28.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun CountdownRing(c: BoardClock.Countdown) {
    val warn = c.warn
    val color = when {
        !c.active -> TvColors.Muted
        warn -> TvColors.Danger
        else -> TvColors.Amber
    }
    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(72.dp)) {
        Canvas(Modifier.fillMaxSize()) {
            val stroke = Stroke(width = 5.dp.toPx(), cap = StrokeCap.Round)
            drawCircle(color = color.copy(alpha = 0.2f), style = stroke)
            if (c.active && c.progress > 0f) {
                drawArc(
                    color = color,
                    startAngle = -90f,
                    sweepAngle = -360f * c.progress,
                    useCenter = false,
                    style = stroke,
                )
            }
        }
        Text(c.label, color = color, fontSize = 16.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun RosterGrid(rows: List<AthleteRow>) {
    if (rows.isEmpty()) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(
                "Пока никто не отметился",
                color = TvColors.Muted,
                fontSize = 22.sp,
            )
        }
        return
    }
    val n = rows.size
    val density = densityForCount(n)
    // ≤4 — один столбец (полная ширина карточки); 5+ — два столбца
    val (cols, gridRows) = when {
        n <= 4 -> 1 to n
        n <= 6 -> 2 to ceil(n / 2.0).toInt()
        else -> 2 to 4
    }
    // 4–6: ФИО в одну строку — больше места под длинное звание
    val nameOnOneLine = n in 4..6
    val fullHeightPhoto = n == 4
    Column(
        Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        var index = 0
        repeat(gridRows) {
            Row(
                Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                repeat(cols) {
                    if (index < rows.size) {
                        AthleteCard(
                            row = rows[index],
                            density = density,
                            nameOnOneLine = nameOnOneLine,
                            fullHeightPhoto = fullHeightPhoto,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight(),
                        )
                        index += 1
                    } else {
                        Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun BreakPanel(countdown: BoardClock.Countdown) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("Перерыв", color = TvColors.Text, fontSize = 36.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text(
                text = "До ${BoardClock.slotLabel(countdown.nextSlot)} · ${countdown.label}",
                color = TvColors.Muted,
                fontSize = 22.sp,
            )
        }
    }
}

@Composable
private fun LoadingPane() {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            CircularProgressIndicator(color = TvColors.Amber)
            Spacer(Modifier.height(16.dp))
            Text("Загрузка табло…", color = TvColors.Muted, fontSize = 18.sp)
        }
    }
}

@Composable
private fun ErrorPane(message: String, onChangeCoach: () -> Unit = {}) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(message, color = TvColors.Danger, fontSize = 20.sp)
            Spacer(Modifier.height(16.dp))
            Text(
                text = "Сменить тренера",
                color = TvColors.Amber,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable(onClick = onChangeCoach),
            )
        }
    }
}

@Composable
private fun ErrorBanner(message: String) {
    Box(
        Modifier
            .fillMaxSize()
            .padding(24.dp),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Text(
            text = message,
            color = TvColors.Danger,
            fontSize = 14.sp,
            modifier = Modifier
                .clip(RoundedCornerShape(8.dp))
                .background(Color.Black.copy(alpha = 0.7f))
                .padding(horizontal = 14.dp, vertical = 8.dp),
        )
    }
}
