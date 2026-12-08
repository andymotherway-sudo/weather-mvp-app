package com.anonymous.weatherapp.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews
import com.anonymous.weatherapp.R

/** Supplemental NOAA SWPC summary; values are never synthesized when the feed is unavailable. */
class OmniwxSpaceWeatherWidgetProvider : OmniwxAsyncWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    // Publish a valid tree before scheduling work. Launchers can otherwise
    // reject a newly added or resized widget while the app is foregrounded.
    ids.forEach { id -> manager.updateAppWidget(id, views(context, null)) }
    OmniwxWidgetScheduler.schedule(context)
    if (deferWhileAppVisible(context)) return
    OmniwxWidgetExecutor.execute {
      val summary = OmniwxWidgetData.fetchSpaceWeather()
      if (OmniwxWidgetExecutor.isCancellationRequested()) return@execute
      ids.forEach { id ->
        if (OmniwxWidgetExecutor.isCancellationRequested()) return@execute
        manager.updateAppWidget(id, views(context, summary))
      }
    }
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    manager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: android.os.Bundle,
  ) {
    onUpdate(context, manager, intArrayOf(appWidgetId))
  }

  private fun views(context: Context, summary: WidgetSpaceWeather?): RemoteViews =
    RemoteViews(context.packageName, R.layout.omniwx_widget_space_weather).apply {
      // The visible tab is named Space, but Expo Router's concrete route is
      // /solar. Keeping the widget on that route prevents an unmatched link.
      setOnClickPendingIntent(R.id.widget_root, OmniwxWidgetData.openIntent(context, "/solar"))
      setOnClickPendingIntent(R.id.widget_refresh, OmniwxWidgetData.refreshIntent(context))
      if (summary == null) {
        setTextViewText(R.id.widget_kp, "--")
        setTextViewText(R.id.widget_status, "Space weather unavailable")
        setTextViewText(R.id.widget_solar_wind, "WIND\n--")
        setTextViewText(R.id.widget_bz, "Bz\n--")
        setTextViewText(R.id.widget_xray, "X-RAY\n--")
        setTextViewText(R.id.widget_updated, "No current observation")
      } else {
        val kp = summary.kp?.let { "Kp ${"%.1f".format(java.util.Locale.US, it)}" } ?: "Kp --"
        val status = when {
          (summary.kp ?: 0.0) >= 5.0 -> "Geomagnetic storm conditions"
          (summary.kp ?: 0.0) >= 4.0 -> "Active geomagnetic conditions"
          else -> "Quiet to unsettled conditions"
        }
        setTextViewText(R.id.widget_kp, kp)
        setTextViewText(R.id.widget_status, status)
        setTextViewText(
          R.id.widget_solar_wind,
          "WIND\n${summary.solarWindSpeed?.let { "${it.toInt()} km/s" } ?: "--"}",
        )
        setTextViewText(
          R.id.widget_bz,
          "Bz\n${summary.bzNt?.let { "${"%.1f".format(java.util.Locale.US, it)} nT" } ?: "--"}",
        )
        setTextViewText(R.id.widget_xray, "X-RAY\n${summary.xrayClass ?: "--"}")
        setTextViewText(R.id.widget_updated, "Observed ${summary.updatedLabel}")
      }
    }
}
