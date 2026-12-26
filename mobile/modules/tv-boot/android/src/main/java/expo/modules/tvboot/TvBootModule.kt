package expo.modules.tvboot

import android.content.ComponentName
import android.content.pm.PackageManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Switches "open the app when the device starts" on or off (BootReceiver). The app turns it on when a device is linked
// as a menu screen and off when it is unlinked, so a phone that only signs in never has it.
class TvBootModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TvBoot")

    AsyncFunction("setStart") { on: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      val state = if (on) {
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED
      } else {
        PackageManager.COMPONENT_ENABLED_STATE_DISABLED
      }
      context.packageManager.setComponentEnabledSetting(
        ComponentName(context, BootReceiver::class.java),
        state,
        PackageManager.DONT_KILL_APP
      )
      return@AsyncFunction true
    }
  }
}
