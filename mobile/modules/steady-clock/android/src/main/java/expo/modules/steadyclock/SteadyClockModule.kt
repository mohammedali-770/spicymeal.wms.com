package expo.modules.steadyclock

import android.os.SystemClock
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Milliseconds since the phone started, counting while it sleeps. Changing the date or time in Settings does not
// move it. "boot" is different after every restart, because the count starts again from zero.
class SteadyClockModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SteadyClock")

    Function("read") {
      return@Function mapOf(
        "ms" to SystemClock.elapsedRealtime().toDouble(),
        "boot" to bootCount()
      )
    }
  }

  private fun bootCount(): String {
    val resolver = appContext.reactContext?.contentResolver ?: return ""
    val count = Settings.Global.getInt(resolver, Settings.Global.BOOT_COUNT, -1)
    return if (count < 0) "" else count.toString()
  }
}
