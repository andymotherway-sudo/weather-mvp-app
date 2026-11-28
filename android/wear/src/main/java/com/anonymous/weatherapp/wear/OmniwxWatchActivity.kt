package com.anonymous.weatherapp.wear

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView

// Initial watch surface. Data Layer sync is intentionally required before real
// values are shown; the watch must not make independent forecast API requests.
class OmniwxWatchActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(18, 20, 18, 20)
      setBackgroundColor(Color.rgb(2, 12, 27))
      gravity = Gravity.CENTER_VERTICAL
    }
    listOf("OMNIwx", "Weather", "Sky Score", "Best Time").forEachIndexed { index, value ->
      root.addView(TextView(this).apply {
        text = if (index == 0) value else "$value\nSyncing from your phone"
        setTextColor(if (index == 0) Color.rgb(103, 232, 249) else Color.WHITE)
        textSize = if (index == 0) 16f else 20f
        setPadding(0, if (index == 0) 0 else 14, 0, 0)
      })
    }
    setContentView(root)
  }
}
