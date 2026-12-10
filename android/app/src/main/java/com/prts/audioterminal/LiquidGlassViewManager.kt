package com.prts.audioterminal

import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.annotations.ReactProp

class LiquidGlassViewManager : ViewGroupManager<LiquidGlassView>() {
  override fun getName(): String = "PRTSLiquidGlassView"

  override fun createViewInstance(reactContext: ThemedReactContext): LiquidGlassView {
    return LiquidGlassView(reactContext)
  }

  @ReactProp(name = "cornerRadius", defaultFloat = 24f)
  fun setCornerRadius(view: LiquidGlassView, value: Float) {
    view.setCornerRadiusDp(value)
  }

  @ReactProp(name = "refractionHeight", defaultFloat = 12f)
  fun setRefractionHeight(view: LiquidGlassView, value: Float) {
    view.setRefractionHeightDp(value)
  }

  @ReactProp(name = "refractionAmount", defaultFloat = 20f)
  fun setRefractionAmount(view: LiquidGlassView, value: Float) {
    view.setRefractionAmountDp(value)
  }

  @ReactProp(name = "chromaticAberration", defaultFloat = 0.65f)
  fun setChromaticAberration(view: LiquidGlassView, value: Float) {
    view.setChromaticAberration(value)
  }

  @ReactProp(name = "highlightAlpha", defaultFloat = 0.85f)
  fun setHighlightAlpha(view: LiquidGlassView, value: Float) {
    view.setHighlightAlpha(value)
  }

  @ReactProp(name = "pressProgress", defaultFloat = 0f)
  fun setPressProgress(view: LiquidGlassView, value: Float) {
    view.setPressProgress(value)
  }

  @ReactProp(name = "isDark", defaultBoolean = false)
  fun setIsDark(view: LiquidGlassView, dark: Boolean) {
    view.setIsDark(dark)
  }

  @ReactProp(name = "tintColorHex")
  fun setTintColorHex(view: LiquidGlassView, colorStr: String?) {
    view.setTintColorHex(colorStr)
  }

  @ReactProp(name = "interactiveHighlight", defaultBoolean = true)
  fun setInteractiveHighlight(view: LiquidGlassView, enabled: Boolean) {
    view.setInteractiveHighlightEnabled(enabled)
  }

  @ReactProp(name = "refractContent", defaultBoolean = false)
  fun setRefractContent(view: LiquidGlassView, enabled: Boolean) {
    view.setRefractContentEnabled(enabled)
  }
}
