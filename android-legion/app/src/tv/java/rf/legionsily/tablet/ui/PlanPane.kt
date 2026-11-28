package rf.legionsily.tablet.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.ceil

/**
 * План: крупный шрифт.
 * До 9 пунктов — 1 колонка (заполняет высоту).
 * С 10 пунктов — 2 колонки.
 */
@Composable
fun PlanPane(planText: String) {
    val lines = planText.trim().lines().map { it.trim() }.filter { it.isNotEmpty() }
    if (lines.isEmpty()) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("План пока пуст", color = TvColors.Muted, fontSize = 20.sp)
        }
        return
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val density = LocalDensity.current
        val n = lines.size
        val availH = with(density) { maxHeight.toPx() }
        val cols = if (n >= 10) 2 else 1
        val rowsPerCol = ceil(n / cols.toDouble()).toInt().coerceAtLeast(1)
        val gapDp = 3.dp
        val gapPx = with(density) { gapDp.toPx() }
        val rowBudget = (availH - gapPx * (rowsPerCol - 1).coerceAtLeast(0)) / rowsPerCol
        // Крупнее: 20–30sp, почти весь бюджет строки
        val fontPx = (rowBudget * 0.88f).coerceIn(20f, 30f)
        val linePx = (fontPx * 1.12f).coerceAtMost(rowBudget)
        val fontSp = with(density) { fontPx.toSp() }
        val lineSp = with(density) { linePx.toSp() }

        if (cols == 1) {
            Column(
                Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(gapDp, Alignment.Top),
            ) {
                lines.forEach { line ->
                    PlanLine(
                        line = line,
                        fontSp = fontSp,
                        lineSp = lineSp,
                        modifier = Modifier.weight(1f, fill = true),
                    )
                }
            }
        } else {
            val left = lines.take(rowsPerCol)
            val right = lines.drop(rowsPerCol)
            Row(
                Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                PlanColumn(
                    lines = left,
                    fontSp = fontSp,
                    lineSp = lineSp,
                    gap = gapDp,
                    fillRows = true,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
                PlanColumn(
                    lines = right,
                    fontSp = fontSp,
                    lineSp = lineSp,
                    gap = gapDp,
                    fillRows = true,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
            }
        }
    }
}

@Composable
private fun PlanColumn(
    lines: List<String>,
    fontSp: androidx.compose.ui.unit.TextUnit,
    lineSp: androidx.compose.ui.unit.TextUnit,
    gap: androidx.compose.ui.unit.Dp,
    fillRows: Boolean,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier,
        verticalArrangement = Arrangement.spacedBy(gap, Alignment.Top),
    ) {
        lines.forEach { line ->
            PlanLine(
                line = line,
                fontSp = fontSp,
                lineSp = lineSp,
                modifier = if (fillRows) Modifier.weight(1f, fill = true) else Modifier,
            )
        }
    }
}

@Composable
private fun PlanLine(
    line: String,
    fontSp: androidx.compose.ui.unit.TextUnit,
    lineSp: androidx.compose.ui.unit.TextUnit,
    modifier: Modifier = Modifier,
) {
    Text(
        text = line,
        color = TvColors.Text,
        fontSize = fontSp,
        lineHeight = lineSp,
        fontWeight = FontWeight.SemiBold,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier.fillMaxWidth(),
    )
}
