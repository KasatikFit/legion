package rf.legionsily.tablet.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import rf.legionsily.tablet.board.AthleteRow
import rf.legionsily.tablet.board.BoardClock
import rf.legionsily.tablet.board.RankLeagues
import rf.legionsily.tablet.board.RankTips

@Composable
fun AnalysisPanel(
    athletes: List<AthleteRow>,
    leagues: RankLeagues,
    date: String,
    slot: Int?,
    focusSlide: Int,
    modifier: Modifier = Modifier,
) {
    val candidates = athletes.filter { it.focus?.hasContent == true }
    Column(modifier.fillMaxSize()) {
        if (candidates.isEmpty()) {
            Text(
                text = "Нужны результаты диагностики — тогда покажем зоны роста и нормы ранга",
                color = TvColors.Muted,
                fontSize = 14.sp,
                lineHeight = 18.sp,
            )
            return
        }
        val idx = ((focusSlide % candidates.size) + candidates.size) % candidates.size
        val athlete = candidates[idx]
        FocusCard(
            athlete = athlete,
            leagues = leagues,
            date = date,
            slot = slot,
            modifier = Modifier.fillMaxSize(),
        )
    }
}

@Composable
private fun FocusCard(
    athlete: AthleteRow,
    leagues: RankLeagues,
    date: String,
    slot: Int?,
    modifier: Modifier = Modifier,
) {
    val focus = athlete.focus
    val (surname, rest) = BoardClock.splitName(athlete.name)
    val fullName = listOf(surname, rest).filter { it.isNotBlank() }.joinToString(" ")
    val placeMeta = athlete.place?.let { "$it место в группе" } ?: "в группе"
    val whoMeta = if (athlete.displayRank != "—") {
        "$placeMeta — ${athlete.displayRank}"
    } else {
        placeMeta
    }
    val tips = RankTips.pickCoachTips(athlete, leagues, date, slot, 3)
    val shape = RoundedCornerShape(14.dp)

    val growthBody = when {
        focus?.weakAction?.isNotBlank() == true -> focus.weakAction.trim()
        focus?.weakLabel?.isNotBlank() == true -> focus.weakLabel
        else -> "сдай остальные тесты диагностики"
    }

    val rankBody = RankTips.formatRankLine(tips)

    Column(
        modifier
            .clip(shape)
            .background(Color(0xFF221F1C))
            .border(1.dp, TvColors.Line, shape)
            .padding(horizontal = 12.dp, vertical = 10.dp)
            .fillMaxWidth(),
    ) {
        Text(
            text = fullName,
            color = TvColors.Text,
            fontSize = 16.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(2.dp))
        Text(
            text = whoMeta,
            color = TvColors.Muted,
            fontSize = 13.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(8.dp))
        InlineLabeledLine(
            label = "Зона роста",
            body = growthBody,
            accent = TvColors.Danger,
            modifier = Modifier.fillMaxWidth(),
            maxLines = 3,
        )
        Spacer(Modifier.height(6.dp))
        InlineLabeledLine(
            label = "Ранг",
            body = rankBody,
            accent = TvColors.Amber,
            modifier = Modifier
                .weight(1f, fill = true)
                .fillMaxWidth(),
            maxLines = 5,
        )
    }
}

@Composable
private fun InlineLabeledLine(
    label: String,
    body: String,
    accent: Color,
    modifier: Modifier = Modifier,
    maxLines: Int = 3,
) {
    Text(
        text = buildAnnotatedString {
            withStyle(SpanStyle(color = accent, fontWeight = FontWeight.SemiBold)) {
                append("$label: ")
            }
            withStyle(SpanStyle(color = TvColors.Text.copy(alpha = 0.92f))) {
                append(body)
            }
        },
        fontSize = 14.sp,
        lineHeight = 18.sp,
        maxLines = maxLines,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier,
    )
}
