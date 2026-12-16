package com.prts.audioterminal

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

class AppInstallerModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "AppInstaller"

  @ReactMethod
  fun canRequestPackageInstalls(promise: Promise) {
    try {
      val allowed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        reactContext.packageManager.canRequestPackageInstalls()
      } else {
        true
      }
      promise.resolve(allowed)
    } catch (e: Exception) {
      promise.reject("INSTALL_CHECK_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun openUnknownSourcesSettings(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val intent = Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:${reactContext.packageName}")
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactContext.startActivity(intent)
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SETTINGS_OPEN_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun isIgnoringBatteryOptimizations(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
        promise.resolve(pm?.isIgnoringBatteryOptimizations(reactContext.packageName) ?: false)
      } else {
        promise.resolve(true)
      }
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun requestIgnoreBatteryOptimizations(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
        if (pm != null && pm.isIgnoringBatteryOptimizations(reactContext.packageName)) {
          promise.resolve("ALREADY_IGNORED")
          return
        }
        val intent = Intent(
          Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
          Uri.parse("package:${reactContext.packageName}")
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactContext.startActivity(intent)
        promise.resolve("REQUESTED")
      } else {
        promise.resolve("ALREADY_IGNORED")
      }
    } catch (e: Exception) {
      try {
        val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactContext.startActivity(fallback)
        promise.resolve("OPENED_SETTINGS")
      } catch (e2: Exception) {
        promise.reject("BATTERY_OPT_ERROR", e2.message ?: "无法打开电池优化设置", e2)
      }
    }
  }

  @ReactMethod
  fun installApk(rawPath: String, promise: Promise) {
    try {
      val cleanPath = rawPath.removePrefix("file://")
      val apkFile = File(cleanPath)
      if (!apkFile.exists() || apkFile.length() <= 0L) {
        promise.reject("APK_NOT_FOUND", "安装包文件不存在或已损坏")
        return
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
        !reactContext.packageManager.canRequestPackageInstalls()
      ) {
        val permIntent = Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:${reactContext.packageName}")
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactContext.startActivity(permIntent)
        promise.resolve("NEED_PERMISSION")
        return
      }

      val authority = "${reactContext.packageName}.fileprovider"
      val contentUri: Uri = FileProvider.getUriForFile(reactContext, authority, apkFile)

      val installIntent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(contentUri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      reactContext.startActivity(installIntent)
      promise.resolve("LAUNCHED")
    } catch (e: Exception) {
      promise.reject("APK_INSTALL_ERROR", e.message ?: "无法拉起系统安装器", e)
    }
  }
}
