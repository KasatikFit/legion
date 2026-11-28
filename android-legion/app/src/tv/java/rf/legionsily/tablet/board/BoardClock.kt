package rf.legionsily.tablet.board

import java.util.Calendar
import java.util.TimeZone

object BoardClock {
    private val tz: TimeZone = TimeZone.getTimeZone("Europe/Samara")
    private val slots = intArrayOf(17, 18, 19)

    data class Parts(val hour: Int, val minute: Int, val second: Int)

    data class Countdown(
        val active: Boolean,
        val warn: Boolean,
        val remainingSec: Int,
        val progress: Float,
        val label: String,
        val nextSlot: Int?,
        val tomorrow: Boolean,
    )

    fun parts(epochMs: Long = System.currentTimeMillis()): Parts {
        val cal = Calendar.getInstance(tz).apply { timeInMillis = epochMs }
        return Parts(
            hour = cal.get(Calendar.HOUR_OF_DAY),
            minute = cal.get(Calendar.MINUTE),
            second = cal.get(Calendar.SECOND),
        )
    }

    fun clockSlot(epochMs: Long, endMinute: Int = 55): Int? {
        val p = parts(epochMs)
        if (p.hour !in slots) return null
        if (p.minute > endMinute) return null
        return p.hour
    }

    fun nextSlot(epochMs: Long): Triple<Int, Int, Boolean> {
        val p = parts(epochMs)
        val nowSec = p.hour * 3600 + p.minute * 60 + p.second
        for (slot in slots) {
            val startSec = slot * 3600
            if (startSec > nowSec) {
                return Triple(slot, startSec - nowSec, false)
            }
        }
        val first = slots.first()
        val remaining = (24 * 3600 - nowSec) + first * 3600
        return Triple(first, remaining, true)
    }

    fun countdown(epochMs: Long, endMinute: Int = 55): Countdown {
        val totalSec = endMinute * 60
        val slot = clockSlot(epochMs, endMinute)
        if (slot == null) {
            val (next, rem, tomorrow) = nextSlot(epochMs)
            return Countdown(
                active = false,
                warn = false,
                remainingSec = rem,
                progress = 0f,
                label = formatCountdown(rem),
                nextSlot = next,
                tomorrow = tomorrow,
            )
        }
        val p = parts(epochMs)
        val elapsed = p.minute * 60 + p.second
        val remaining = (totalSec - elapsed).coerceAtLeast(0)
        val progress = if (totalSec > 0) remaining.toFloat() / totalSec else 0f
        return Countdown(
            active = true,
            warn = remaining in 1..(5 * 60),
            remainingSec = remaining,
            progress = progress,
            label = formatCountdown(remaining),
            nextSlot = null,
            tomorrow = false,
        )
    }

    fun formatCountdown(sec: Int): String {
        val s = sec.coerceAtLeast(0)
        val h = s / 3600
        val m = (s % 3600) / 60
        val r = s % 60
        return if (h > 0) {
            "$h:${m.toString().padStart(2, '0')}"
        } else {
            "$m:${r.toString().padStart(2, '0')}"
        }
    }

    fun formatClock(epochMs: Long = System.currentTimeMillis()): String {
        val p = parts(epochMs)
        return "${p.hour.toString().padStart(2, '0')}:${p.minute.toString().padStart(2, '0')}"
    }

    fun slotLabel(slot: Int?): String {
        if (slot == null) return "—"
        return "%02d:00".format(slot)
    }

    fun splitName(full: String): Pair<String, String> {
        val parts = full.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (parts.isEmpty()) return "" to ""
        if (parts.size == 1) return parts[0] to ""
        return parts[0] to parts.drop(1).joinToString(" ")
    }
}
