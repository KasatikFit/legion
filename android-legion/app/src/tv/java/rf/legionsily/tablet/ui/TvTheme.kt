package rf.legionsily.tablet.ui

import androidx.compose.ui.graphics.Color

object TvColors {
    val Bg = Color(0xFF101010)
    val Panel = Color(0xFF1A1816)
    val Line = Color(0x38C48A4A)
    val Amber = Color(0xFFE8C478)
    val Amber2 = Color(0xFFC48A4A)
    val Text = Color(0xFFF3EBE0)
    val Muted = Color(0xFFA89984)
    val Top1 = Color(0x38F0D56A)
    val Top2 = Color(0x33C0C8D8)
    val Top3 = Color(0x33C48A4A)
    val Top10 = Color(0x22E8C478)
    val Danger = Color(0xFFD96A5B)
    val Bronze = Color(0xFFC48A4A)
    val Silver = Color(0xFFB8C0CC)
    val Gold = Color(0xFFE8C478)
    val Card = Color(0xFF221F1C)
    val Overlay = Color(0xCC0A0806)
}

fun placeTint(place: Int?): Color = when (place) {
    1 -> TvColors.Top1
    2 -> TvColors.Top2
    3 -> TvColors.Top3
    in 4..10 -> TvColors.Top10
    else -> Color.Transparent
}

fun leagueColor(label: String): Color = when {
    label.contains("золот", ignoreCase = true) || label.equals("Золото", ignoreCase = true) ->
        TvColors.Gold
    label.contains("сереб", ignoreCase = true) -> TvColors.Silver
    else -> TvColors.Bronze
}
