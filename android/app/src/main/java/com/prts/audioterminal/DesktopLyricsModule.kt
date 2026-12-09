package com.prts.audioterminal

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlin.math.abs

class DesktopLyricsModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val mainHandler = Handler(Looper.getMainLooper())
  private var windowManager: WindowManager? = null
  private var rootView: LinearLayout? = null
  private var layoutParams: WindowManager.LayoutParams? = null
  private var topBarView: LinearLayout? = null
  private var titleTextView: TextView? = null
  private var currentLyricView: TextView? = null
  private var nextLyricView: TextView? = null
  private var isLocked: Boolean = false
  private var lastTitle: String = "桌面歌词已开启"
  private var lastCurrent: String = "等待播放歌曲..."
  private var lastNext: String = ""

  override fun getName(): String = "DesktopLyrics"

  private fun dp(value: Int): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      reactContext.resources.displayMetrics
    ).toInt()
  }

  private fun canDrawOverlays(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      Settings.canDrawOverlays(reactContext)
    } else {
      true
    }
  }

  private fun emitEvent(name: String) {
    try {
      if (reactContext.hasActiveReactInstance()) {
        reactContext
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit(name, null)
      }
    } catch (_: Exception) {
    }
  }

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for NativeEventEmitter
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for NativeEventEmitter
  }

  @ReactMethod
  fun hasPermission(promise: Promise) {
    promise.resolve(canDrawOverlays())
  }

  @ReactMethod
  fun requestPermission(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val intent = Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:${reactContext.packageName}")
        )
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        reactContext.startActivity(intent)
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("OVERLAY_PERMISSION_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun show(promise: Promise) {
    if (!canDrawOverlays()) {
      promise.resolve(false)
      return
    }
    mainHandler.post {
      try {
        if (rootView != null) {
          applyTexts()
          promise.resolve(true)
          return@post
        }

        val wm = reactContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        windowManager = wm

        val metrics = reactContext.resources.displayMetrics
        val overlayWidth = (metrics.widthPixels * 0.92f).toInt()

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
          @Suppress("DEPRECATION")
          WindowManager.LayoutParams.TYPE_PHONE
        }

        val flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
          WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
          if (isLocked) WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE else 0

        val params = WindowManager.LayoutParams(
          overlayWidth,
          WindowManager.LayoutParams.WRAP_CONTENT,
          overlayType,
          flags,
          PixelFormat.TRANSLUCENT
        ).apply {
          gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
          x = 0
          y = dp(110)
        }
        layoutParams = params

        val container = LinearLayout(reactContext).apply {
          orientation = LinearLayout.VERTICAL
          setPadding(dp(14), dp(8), dp(14), dp(10))
          background = GradientDrawable().apply {
            setColor(Color.parseColor("#D60D0F12"))
            setStroke(dp(1), Color.parseColor("#6622D3EE"))
            cornerRadius = dp(6).toFloat()
          }
        }

        // Top micro bar (track title + lock + close)
        val topBar = LinearLayout(reactContext).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          visibility = if (isLocked) View.GONE else View.VISIBLE
        }
        topBarView = topBar

        val titleTv = TextView(reactContext).apply {
          text = lastTitle
          setTextColor(Color.parseColor("#94A3B8"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        titleTextView = titleTv
        topBar.addView(titleTv)

        val lockBtn = TextView(reactContext).apply {
          text = "锁定"
          setTextColor(Color.parseColor("#22D3EE"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
          setPadding(dp(8), dp(2), dp(8), dp(2))
          setOnClickListener {
            applyLockState(true)
            emitEvent("DesktopLyricsLocked")
          }
        }
        topBar.addView(lockBtn)

        val closeBtn = TextView(reactContext).apply {
          text = "关闭"
          setTextColor(Color.parseColor("#F87171"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
          setPadding(dp(8), dp(2), dp(2), dp(2))
          setOnClickListener {
            removeOverlayInternal()
            emitEvent("DesktopLyricsClosed")
          }
        }
        topBar.addView(closeBtn)

        container.addView(topBar)

        val currentTv = TextView(reactContext).apply {
          text = lastCurrent
          setTextColor(Color.parseColor("#FACC15"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
          typeface = Typeface.DEFAULT_BOLD
          gravity = Gravity.CENTER_HORIZONTAL
          maxLines = 2
          ellipsize = TextUtils.TruncateAt.END
          setShadowLayer(4f, 0f, 1.5f, Color.parseColor("#CC000000"))
          setPadding(0, dp(3), 0, dp(2))
        }
        currentLyricView = currentTv
        container.addView(currentTv)

        val nextTv = TextView(reactContext).apply {
          text = lastNext
          setTextColor(Color.parseColor("#CBD5E1"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
          gravity = Gravity.CENTER_HORIZONTAL
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
          setShadowLayer(3f, 0f, 1f, Color.parseColor("#AA000000"))
          visibility = if (lastNext.isBlank()) View.GONE else View.VISIBLE
        }
        nextLyricView = nextTv
        container.addView(nextTv)

        // Smooth drag-to-reposition listener
        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        container.setOnTouchListener { _, event ->
          if (isLocked) return@setOnTouchListener false
          val lp = layoutParams ?: return@setOnTouchListener false
          when (event.action) {
            MotionEvent.ACTION_DOWN -> {
              initialX = lp.x
              initialY = lp.y
              initialTouchX = event.rawX
              initialTouchY = event.rawY
              true
            }
            MotionEvent.ACTION_MOVE -> {
              val dx = (event.rawX - initialTouchX).toInt()
              val dy = (event.rawY - initialTouchY).toInt()
              if (abs(dx) > 2 || abs(dy) > 2) {
                lp.x = initialX + dx
                lp.y = (initialY + dy).coerceAtLeast(dp(24))
                try {
                  wm.updateViewLayout(container, lp)
                } catch (_: Exception) {
                }
              }
              true
            }
            else -> false
          }
        }

        wm.addView(container, params)
        rootView = container
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("OVERLAY_SHOW_ERROR", e.message, e)
      }
    }
  }

  private fun applyLockState(locked: Boolean) {
    isLocked = locked
    val view = rootView ?: return
    val lp = layoutParams ?: return
    val wm = windowManager ?: return
    topBarView?.visibility = if (locked) View.GONE else View.VISIBLE
    lp.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
      if (locked) WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE else 0
    try {
      wm.updateViewLayout(view, lp)
    } catch (_: Exception) {
    }
  }

  private fun removeOverlayInternal() {
    val view = rootView
    if (view != null) {
      try {
        windowManager?.removeView(view)
      } catch (_: Exception) {
      }
    }
    rootView = null
    topBarView = null
    titleTextView = null
    currentLyricView = null
    nextLyricView = null
    layoutParams = null
  }

  private fun applyTexts() {
    titleTextView?.text = lastTitle
    currentLyricView?.text = lastCurrent
    nextLyricView?.let {
      it.text = lastNext
      it.visibility = if (lastNext.isBlank()) View.GONE else View.VISIBLE
    }
  }

  @ReactMethod
  fun hide(promise: Promise) {
    mainHandler.post {
      removeOverlayInternal()
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun setLocked(locked: Boolean, promise: Promise) {
    mainHandler.post {
      applyLockState(locked)
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun updateLyric(currentLine: String, nextLine: String, title: String) {
    lastCurrent = currentLine
    lastNext = nextLine
    lastTitle = title
    mainHandler.post {
      applyTexts()
    }
  }

  override fun invalidate() {
    super.invalidate()
    mainHandler.post {
      removeOverlayInternal()
    }
  }
}
