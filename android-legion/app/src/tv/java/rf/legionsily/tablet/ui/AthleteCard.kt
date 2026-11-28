package rf.legionsily.tablet.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import rf.legionsily.tablet.board.AthleteRow
import rf.legionsily.tablet.board.BoardClock
import rf.legionsily.tablet.board.athletePhotoRequest

data class CardDensity(
    val avatar: Dp,
    val surname: TextUnit,
    val firstname: TextUnit,
    val rank: TextUnit,
    val place: TextUnit,
    val placeBox: Dp,
    val pad: Dp,
    val progressH: Dp,
    val showProgress: Boolean,
)

private fun fullNameLen(surname: String, rest: String): Int =
    listOf(surname, rest).filter { it.isNotBlank() }.joinToString(" ").length

fun densityForCount(n: Int): CardDensity = when {
    // 1: чуть меньше шрифт имени — длинные ФИО не уходят в «…»
    n <= 1 -> CardDensity(120.dp, 34.sp, 26.sp, 22.sp, 36.sp, 58.dp, 16.dp, 22.dp, true)
    n <= 2 -> CardDensity(100.dp, 32.sp, 22.sp, 20.sp, 32.sp, 52.dp, 14.dp, 20.dp, true)
    n <= 3 -> CardDensity(86.dp, 28.sp, 20.sp, 18.sp, 28.sp, 48.dp, 12.dp, 18.dp, true)
    n == 4 -> CardDensity(0.dp, 26.sp, 18.sp, 15.sp, 24.sp, 44.dp, 10.dp, 16.dp, true)
    // 5–6: крупнее фото, звание с переносом
    n <= 6 -> CardDensity(62.dp, 18.sp, 15.sp, 14.sp, 17.sp, 32.dp, 10.dp, 14.dp, true)
    else -> CardDensity(50.dp, 16.sp, 13.sp, 13.sp, 15.sp, 28.dp, 8.dp, 13.dp, true)
}

@Composable
fun AthleteCard(
    row: AthleteRow,
    density: CardDensity,
    nameOnOneLine: Boolean = false,
    /** При 4 атлетах: фото на всю высоту, прогресс только справа от фото */
    fullHeightPhoto: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val (surname, rest) = BoardClock.splitName(row.name)
    val tint = placeTint(row.place)
    val shape = RoundedCornerShape(14.dp)
    val longSurname = surname.length >= 10
    val surnameSize = when {
        nameOnOneLine && fullNameLen(surname, rest) >= 18 ->
            (density.surname.value * 0.82f).sp
        longSurname && !nameOnOneLine ->
            (density.surname.value * 0.86f).sp
        else -> density.surname
    }
    val rankTitle = row.rankName.trim().takeIf { it.isNotBlank() }
    val fullName = listOf(surname, rest).filter { it.isNotBlank() }.joinToString(" ")

    Box(
        modifier = modifier
            .clip(shape)
            .background(TvColors.Card)
            .background(
                Brush.horizontalGradient(
                    listOf(tint, Color.Transparent)
                )
            )
            .border(1.dp, TvColors.Line, shape)
    ) {
        if (fullHeightPhoto) {
            FourAthleteCardBody(
                row = row,
                density = density,
                fullName = fullName,
                rankTitle = rankTitle,
                surnameSize = surnameSize,
                pad = density.pad,
            )
        } else {
            StandardCardBody(
                row = row,
                density = density,
                nameOnOneLine = nameOnOneLine,
                surname = surname,
                rest = rest,
                fullName = fullName,
                rankTitle = rankTitle,
                surnameSize = surnameSize,
            )
        }
    }
}

@Composable
private fun FourAthleteCardBody(
    row: AthleteRow,
    density: CardDensity,
    fullName: String,
    rankTitle: String?,
    surnameSize: TextUnit,
    pad: Dp,
) {
    val photoShape = RoundedCornerShape(12.dp)
    val context = LocalContext.current
    Row(
        Modifier
            .fillMaxSize()
            .padding(pad),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AsyncImage(
            model = athletePhotoRequest(context, row.photo),
            contentDescription = row.name,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .fillMaxHeight()
                .aspectRatio(1f)
                .clip(photoShape)
                .background(Color(0xFF2A2622))
                .border(1.5.dp, TvColors.Amber2.copy(alpha = 0.4f), photoShape),
        )
        Spacer(Modifier.width(pad))
        // Текст + прогресс — только справа от фото, бар не заходит под аватар
        Column(
            Modifier
                .weight(1f)
                .fillMaxHeight()
                .widthIn(min = 0.dp)
        ) {
            Row(
                Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    Modifier
                        .weight(1f)
                        .widthIn(min = 0.dp)
                        .padding(end = 8.dp)
                ) {
                    Text(
                        text = fullName,
                        color = TvColors.Text,
                        fontSize = surnameSize,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                        lineHeight = (surnameSize.value * 1.2f).sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (rankTitle != null) {
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = rankTitle,
                            color = leagueColor(row.leagueLabel),
                            fontSize = density.rank,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                            lineHeight = (density.rank.value * 1.35f).sp,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 2.dp),
                        )
                    }
                }
                PlaceBadge(
                    place = row.place,
                    fontSize = density.place,
                    box = density.placeBox,
                )
            }
            Spacer(Modifier.height(6.dp))
            RankProgressBar(
                completed = row.progressCompleted,
                total = row.progressTotal.coerceAtLeast(1),
                leagueLabel = row.leagueLabel,
                height = density.progressH,
            )
        }
    }
}

@Composable
private fun StandardCardBody(
    row: AthleteRow,
    density: CardDensity,
    nameOnOneLine: Boolean,
    surname: String,
    rest: String,
    fullName: String,
    rankTitle: String?,
    surnameSize: TextUnit,
) {
    Column(
        Modifier
            .fillMaxSize()
            .padding(density.pad)
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .weight(1f),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AsyncImage(
                model = athletePhotoRequest(LocalContext.current, row.photo),
                contentDescription = row.name,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(density.avatar)
                    .clip(CircleShape)
                    .background(Color(0xFF2A2622))
                    .border(2.dp, TvColors.Amber2.copy(alpha = 0.45f), CircleShape),
            )
            Spacer(Modifier.width(density.pad))
            Column(
                Modifier
                    .weight(1f)
                    .widthIn(min = 0.dp)
                    .padding(end = 8.dp)
            ) {
                if (nameOnOneLine) {
                    // Длинные ФИО — перенос на 2 строки, не сразу «…»
                    Text(
                        text = fullName,
                        color = TvColors.Text,
                        fontSize = surnameSize,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                        softWrap = true,
                        overflow = TextOverflow.Ellipsis,
                        lineHeight = (surnameSize.value * 1.15f).sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    Text(
                        text = surname,
                        color = TvColors.Text,
                        fontSize = surnameSize,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                        softWrap = true,
                        overflow = TextOverflow.Ellipsis,
                        lineHeight = (surnameSize.value * 1.15f).sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (rest.isNotBlank()) {
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = rest,
                            color = TvColors.Text,
                            fontSize = density.firstname,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            softWrap = true,
                            overflow = TextOverflow.Ellipsis,
                            lineHeight = (density.firstname.value * 1.2f).sp,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                if (rankTitle != null) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = rankTitle,
                        color = leagueColor(row.leagueLabel),
                        fontSize = density.rank,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 2,
                        softWrap = true,
                        overflow = TextOverflow.Ellipsis,
                        lineHeight = (density.rank.value * 1.2f).sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
            PlaceBadge(
                place = row.place,
                fontSize = density.place,
                box = density.placeBox,
            )
        }
        if (density.showProgress) {
            Spacer(Modifier.height(5.dp))
            RankProgressBar(
                completed = row.progressCompleted,
                total = row.progressTotal.coerceAtLeast(1),
                leagueLabel = row.leagueLabel,
                height = density.progressH,
            )
        }
    }
}

@Composable
private fun PlaceBadge(place: Int?, fontSize: TextUnit, box: Dp) {
    val p = place ?: return
    val color = when (p) {
        1 -> Color(0xFFF0D56A)
        2 -> Color(0xFFC0C8D8)
        3 -> Color(0xFFC48A4A)
        in 4..10 -> TvColors.Amber
        else -> TvColors.Muted
    }
    Box(
        modifier = Modifier
            .size(box)
            .clip(CircleShape)
            .background(color.copy(alpha = 0.18f))
            .border(1.5.dp, color.copy(alpha = 0.7f), CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = "$p",
            color = color,
            fontSize = fontSize,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
        )
    }
}

@Composable
private fun RankProgressBar(
    completed: Int,
    total: Int,
    leagueLabel: String,
    height: Dp,
) {
    val pct = (completed.toFloat() / total).coerceIn(0f, 1f)
    val color = leagueColor(leagueLabel)
    val shape = RoundedCornerShape(height / 2)
    Box(
        Modifier
            .fillMaxWidth()
            .height(height)
            .clip(shape)
            .background(Color.White.copy(alpha = 0.10f))
    ) {
        Box(
            Modifier
                .fillMaxHeight()
                .fillMaxWidth(pct.coerceAtLeast(0.04f))
                .background(color.copy(alpha = 0.88f))
        )
        Text(
            text = "$completed/$total",
            color = TvColors.Text,
            fontSize = (height.value * 0.62f).coerceIn(11f, 14f).sp,
            fontWeight = FontWeight.Bold,
            lineHeight = height.value.sp,
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(end = 10.dp),
        )
    }
}
