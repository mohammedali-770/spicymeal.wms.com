package expo.modules.tvboot

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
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

    // May the app open itself after a restart? Always on Android 9 and older; later only when it was allowed.
    AsyncFunction("canOpen") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      return@AsyncFunction Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || Settings.canDrawOverlays(context)
    }

    // Opens the page of the device's settings where that is allowed; false when the device has no such page.
    AsyncFunction("askToOpen") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val page = Settings.ACTION_MANAGE_OVERLAY_PERMISSION
      // this app's own switch first, then the list of apps: not every TV has both
      for (intent in listOf(Intent(page, Uri.parse("package:${context.packageName}")), Intent(page))) {
        try {
          context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          return@AsyncFunction true
        } catch (e: ActivityNotFoundException) {
          continue
        } catch (e: SecurityException) {
          continue
        }
      }
      return@AsyncFunction false
    }

    // The app's own updates (AppUpdate.kt): its build number, what this build may do, and installing a newer version.
    Function("code") {
      val context = appContext.reactContext ?: return@Function 0
      return@Function AppUpdate.code(context)
    }
    AsyncFunction("updateInfo") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      return@AsyncFunction AppUpdate.info(context)
    }
    AsyncFunction("install") { uri: String, byHand: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      return@AsyncFunction AppUpdate.install(context, uri, byHand)
    }
  }
}
