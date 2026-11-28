package rf.legionsily.tablet.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import coil.compose.AsyncImage
import rf.legionsily.tablet.board.BoardCoach
import rf.legionsily.tablet.board.CoachCatalog
import rf.legionsily.tablet.board.athletePhotoRequest
import androidx.compose.ui.platform.LocalContext

@Composable
fun CoachPickerScreen(
    onPick: (BoardCoach) -> Unit,
    modifier: Modifier = Modifier,
) {
    val coaches = CoachCatalog.ALL
    Box(
        modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF141210), TvColors.Bg, Color(0xFF0C0B0A))
                )
            ),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 48.dp, vertical = 36.dp),
        ) {
            Text(
                text = "Легион силы",
                color = TvColors.Amber,
                fontSize = 42.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 2.sp,
            )
            Spacer(Modifier.height(10.dp))
            Text(
                text = "Выберите тренера",
                color = TvColors.Text,
                fontSize = 28.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = "После выбора откроется табло группы",
                color = TvColors.Muted,
                fontSize = 18.sp,
            )
            Spacer(Modifier.height(36.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(28.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                coaches.forEach { coach ->
                    CoachPickCard(
                        coach = coach,
                        onClick = { onPick(coach) },
                    )
                }
            }
        }
    }
}

@Composable
private fun CoachPickCard(
    coach: BoardCoach,
    onClick: () -> Unit,
) {
    val context = LocalContext.current
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(18.dp)
    val borderColor = if (focused) TvColors.Amber else TvColors.Line
    val bg = if (focused) Color(0xFF2A241C) else TvColors.Panel

    Column(
        modifier = Modifier
            .width(280.dp)
            .clip(shape)
            .background(bg)
            .border(2.dp, borderColor, shape)
            .onFocusChanged { focused = it.isFocused }
            .focusable()
            .clickable(onClick = onClick)
            .padding(18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        AsyncImage(
            model = athletePhotoRequest(context, coach.photoUrl),
            contentDescription = coach.name,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .fillMaxWidth()
                .height(200.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(Color(0xFF12100E)),
        )
        Spacer(Modifier.height(16.dp))
        Text(
            text = coach.name,
            color = TvColors.Text,
            fontSize = 22.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center,
            lineHeight = 28.sp,
        )
    }
}
