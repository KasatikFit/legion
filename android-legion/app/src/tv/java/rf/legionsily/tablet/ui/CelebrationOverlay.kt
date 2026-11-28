package rf.legionsily.tablet.ui

import android.media.AudioAttributes
import android.media.MediaPlayer
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import rf.legionsily.tablet.R
import rf.legionsily.tablet.board.Celebration
import rf.legionsily.tablet.board.athletePhotoRequest

private data class RankTheme(
    val accent: Color,
    val accentSoft: Color,
    val cardTop: Color,
    val cardBottom: Color,
    val barOn: Color,
)

private fun rankTheme(league: Int): RankTheme = when (league) {
    1 -> RankTheme(
        accent = Color(0xFFE8C478),
        accentSoft = Color(0xFFF0D56A),
        cardTop = Color(0xFF2A2418),
        cardBottom = Color(0xFF161310),
        barOn = Color(0xFFE8C478),
    )
    2 -> RankTheme(
        accent = Color(0xFFC8D0DC),
        accentSoft = Color(0xFFE8EEF6),
        cardTop = Color(0xFF242830),
        cardBottom = Color(0xFF14161A),
        barOn = Color(0xFFB8C4D4),
    )
    else -> RankTheme(
        accent = TvColors.Amber,
        accentSoft = Color(0xFFF0D56A),
        cardTop = Color(0xFF2A241C),
        cardBottom = Color(0xFF161310),
        barOn = TvColors.Amber,
    )
}

@Composable
fun CelebrationOverlay(
    celebration: Celebration?,
    muted: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    DisposableEffect(celebration?.kind, celebration?.name, celebration?.league, muted) {
        var player: MediaPlayer? = null
        if (celebration != null && celebration.isRankUp && !muted) {
            try {
                // Звук в APK (res/raw) — без стрима с сервера на медленном Wi‑Fi.
                val afd = context.resources.openRawResourceFd(R.raw.rank_bronze)
                player = MediaPlayer().apply {
                    setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build()
                    )
                    setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                    afd.close()
                    setOnPreparedListener { it.start() }
                    setOnErrorListener { _, _, _ -> true }
                    prepareAsync()
                }
            } catch (_: Exception) {
                player?.release()
                player = null
            }
        }
        onDispose {
            try {
                player?.stop()
            } catch (_: Exception) {
            }
            player?.release()
        }
    }

    AnimatedVisibility(
        visible = celebration != null,
        enter = fadeIn() + scaleIn(initialScale = 0.92f),
        exit = fadeOut(),
        modifier = modifier.fillMaxSize(),
    ) {
        val c = celebration ?: return@AnimatedVisibility
        val theme = rankTheme(if (c.isRankUp) c.league else 3)
        Box(
            Modifier
                .fillMaxSize()
                .background(TvColors.Overlay),
            contentAlignment = Alignment.Center,
        ) {
            val shape = RoundedCornerShape(24.dp)
            Column(
                modifier = Modifier
                    .fillMaxWidth(0.55f)
                    .clip(shape)
                    .background(
                        Brush.verticalGradient(
                            listOf(theme.cardTop, theme.cardBottom)
                        )
                    )
                    .border(2.dp, theme.accent.copy(alpha = 0.55f), shape)
                    .padding(horizontal = 36.dp, vertical = 28.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                AsyncImage(
                    model = athletePhotoRequest(context, c.photo),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(if (c.isRankUp) 160.dp else 120.dp)
                        .clip(CircleShape)
                        .border(3.dp, theme.accent, CircleShape),
                )
                Spacer(Modifier.height(18.dp))
                Text(
                    text = listOf(c.name, c.rest).filter { it.isNotBlank() }.joinToString(" "),
                    color = TvColors.Text,
                    fontSize = 36.sp,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                )
                if (c.isRankUp) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = c.leagueTitle,
                        color = theme.accentSoft.copy(alpha = 0.85f),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 1.4.sp,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = c.rankName.ifBlank { "Новый ранг" },
                        color = theme.accent,
                        fontSize = 28.sp,
                        fontWeight = FontWeight.SemiBold,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(Modifier.height(14.dp))
                    RankSegBar(
                        filled = c.progressFilled,
                        total = c.progressTotal,
                        onColor = theme.barOn,
                    )
                } else {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = c.line,
                        color = TvColors.Muted,
                        fontSize = 22.sp,
                        textAlign = TextAlign.Center,
                    )
                }
                // При повышении ранга блок места не показываем — только ранг и прогресс.
                if (!c.isRankUp && c.place != null) {
                    Spacer(Modifier.height(16.dp))
                    PlaceClimbBadge(
                        place = c.place,
                        prevPlace = c.prevPlace,
                    )
                }
            }
        }
    }
}

/**
 * Блок места: всегда зелёная рамка.
 * Большая цифра текущего места + внизу «было → стало» жирной зелёной стрелкой.
 */
@Composable
private fun PlaceClimbBadge(
    place: Int,
    prevPlace: Int?,
) {
    var popped by remember(place, prevPlace) { mutableStateOf(false) }
    LaunchedEffect(place, prevPlace) {
        popped = false
        delay(80)
        popped = true
    }
    val scale by animateFloatAsState(
        targetValue = if (popped) 1f else 0.82f,
        animationSpec = tween(420),
        label = "placePop",
    )
    val badgeShape = RoundedCornerShape(18.dp)
    val climbGreen = Color(0xFF3DDC84)
    // Даже без улучшения показываем «до → после» (если prev неизвестен — то же место).
    val fromPlace = prevPlace ?: place

    Column(
        modifier = Modifier
            .scale(scale)
            .widthIn(min = 220.dp)
            .clip(badgeShape)
            .background(Color(0xFF1A1714))
            .border(width = 3.dp, color = climbGreen, shape = badgeShape)
            .padding(horizontal = 28.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "МЕСТО В РЕЙТИНГЕ",
            color = TvColors.Muted,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 1.2.sp,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = "$place",
            color = TvColors.Amber,
            fontSize = 72.sp,
            fontWeight = FontWeight.Black,
            textAlign = TextAlign.Center,
            lineHeight = 76.sp,
        )
        Spacer(Modifier.height(10.dp))
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "$fromPlace",
                color = TvColors.Muted,
                fontSize = 30.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "→",
                color = climbGreen,
                fontSize = 42.sp,
                fontWeight = FontWeight.Black,
            )
            Text(
                text = "$place",
                color = TvColors.Amber,
                fontSize = 30.sp,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

@Composable
private fun RankSegBar(filled: Int, total: Int, onColor: Color = TvColors.Amber) {
    val n = total.coerceAtLeast(1)
    val on = filled.coerceIn(0, n)
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        repeat(n) { i ->
            Box(
                Modifier
                    .weight(1f)
                    .height(10.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(
                        if (i < on) onColor else Color.White.copy(alpha = 0.12f)
                    )
            )
        }
    }
}
