package expo.modules.tvboot

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import java.io.File

// Installs a newer version of this same app over itself, for a menu screen that keeps itself up to date from the ERP
// (mobile/src/lib/tv-update.ts). Android only accepts a file that is signed with the same key as the installed app.
// Android 12 and later let an app do this for itself without a question; an older Android asks the person at the TV.
// It works only in the install file for TVs: the build for Google Play does not hold the permission (plugins/with-tv.js).
object AppUpdate {
  private const val STORE = "tv_update"
  private const val CODE = "code"
  private const val HOW = "how"
  const val BY_HAND = "by_hand"

  fun store(context: Context): SharedPreferences = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)

  @Suppress("DEPRECATION")
  fun codeOf(info: PackageInfo): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode.toInt() else info.versionCode

  fun code(context: Context): Int = codeOf(context.packageManager.getPackageInfo(context.packageName, 0))

  fun info(context: Context): Map<String, Any> {
    val own = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
    val kept = store(context)
    return mapOf(
      "code" to codeOf(own),
      "can" to (own.requestedPermissions?.contains("android.permission.REQUEST_INSTALL_PACKAGES") == true),
      "silent" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S),
      "lastCode" to kept.getInt(CODE, 0),
      "lastHow" to (kept.getString(HOW, "") ?: "")
    )
  }

  fun remember(context: Context, how: String) {
    store(context).edit().putString(HOW, how).commit()
  }

  // true: Android has the file. When it works the app is closed; otherwise InstallReceiver hears how it ended.
  fun install(context: Context, uri: String, byHand: Boolean): Boolean {
    val file = File(Uri.parse(uri).path ?: return false)
    val packages = context.packageManager
    val next = packages.getPackageArchiveInfo(file.path, 0)
    val code = next?.let { codeOf(it) } ?: 0
    store(context).edit().putInt(CODE, code).putString(HOW, "").commit()
    if (next == null || next.packageName != context.packageName || code <= code(context)) {
      remember(context, "FAILED")
      return false
    }
    val installer = packages.packageInstaller
    // what an earlier try left behind
    for (old in installer.mySessions) {
      try { installer.abandonSession(old.sessionId) } catch (e: Exception) { continue }
    }
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(context.packageName)
    params.setSize(file.length())
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    }
    val id = installer.createSession(params)
    try {
      installer.openSession(id).use { session ->
        session.openWrite("app.apk", 0, file.length()).use { out ->
          file.inputStream().use { it.copyTo(out, 1 shl 16) }
          session.fsync(out)
        }
        val answer = Intent(context, InstallReceiver::class.java).putExtra(BY_HAND, byHand)
        // Android adds the result to this intent, so it has to be one that may be changed; only this app receives it
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
        session.commit(PendingIntent.getBroadcast(context, id, answer, flags).intentSender)
      }
    } catch (e: Exception) {
      try { installer.abandonSession(id) } catch (gone: Exception) { /* already gone */ }
      remember(context, "FAILED")
      throw e
    }
    return true
  }
}

// How an installation ended. When Android wants a person's OK it is only asked for while somebody is at the TV
// (byHand); at night the question is not shown over the menu, and the ERP says that this TV needs an OK.
class InstallReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    intent ?: return
    when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_SUCCESS -> AppUpdate.remember(context, "")
      PackageInstaller.STATUS_FAILURE_ABORTED -> Unit // the person said no, or the question was put away: ASK stays
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        AppUpdate.remember(context, "ASK")
        try {
          @Suppress("DEPRECATION")
          val question = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
          if (intent.getBooleanExtra(AppUpdate.BY_HAND, false) && question != null) {
            context.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          } else {
            context.packageManager.packageInstaller.abandonSession(intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, 0))
          }
        } catch (e: Exception) {
          // no such page on this TV, or the session is gone: ASK stays
        }
      }
      else -> AppUpdate.remember(context, "FAILED")
    }
  }
}
