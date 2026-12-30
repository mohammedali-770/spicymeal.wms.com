package expo.modules.tvboot

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

// Opens the app when the device has finished starting, so a menu screen plays again after a power cut without a visit,
// and after the app was replaced by a newer version (Android closes it for that).
// It only exists on a device that was linked as a menu screen: the receiver is off in the manifest and
// TvBootModule.setStart switches it on. Android 10 and later let an app open itself from the background only when it
// may "display over other apps", which someone allows once on the TV (TvBootModule.askToOpen); until then the call is
// ignored and nothing happens.
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != QUICK_BOOT && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    try {
      val packages = context.packageManager
      val launch = packages.getLeanbackLaunchIntentForPackage(context.packageName)
        ?: packages.getLaunchIntentForPackage(context.packageName)
        ?: return
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(launch)
    } catch (e: Exception) {
      // Refused by this version of Android. The screen plays again when somebody opens the app.
    }
  }

  companion object {
    private const val QUICK_BOOT = "android.intent.action.QUICKBOOT_POWERON"
  }
}
