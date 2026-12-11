package com.anonymous.weatherapp.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import com.anonymous.weatherapp.R
import java.text.SimpleDateFormat
import java.util.Locale

// Tide predictions are tied to the station selected in Nautical, never guessed
// from the land-weather location. NOAA prediction times remain station-local.
class OmniwxTidesWidgetProvider : OmniwxAsyncWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    OmniwxWidgetScheduler.schedule(context)
    OmniwxWidgetExecutor.execute {
      val tides = runCatching { OmniwxWidgetData.fetchTides(context) }.getOrNull()
      if (OmniwxWidgetExecutor.isCancellationRequested()) return@execute
      appWidgetIds.forEach { id ->
        if (OmniwxWidgetExecutor.isCancellationRequested()) return@execute
        appWidgetManager.updateAppWidget(id, buildViews(context, tides))
      }
    }
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: android.os.Bundle,
  ) = onUpdate(context, appWidgetManager, intArrayOf(appWidgetId))

  private fun buildViews(context: Context, tides: WidgetTides?): RemoteViews {
    return RemoteViews(context.packageName, R.layout.omniwx_widget_tides).apply {
      setOnClickPendingIntent(R.id.widget_root, OmniwxWidgetData.openIntent(context, "/nautical"))
      setOnClickPendingIntent(R.id.widget_refresh, OmniwxWidgetData.refreshIntent(context))
      if (tides == null) {
        setTextViewText(R.id.widget_title, "Select a tide station")
        setTextViewText(R.id.widget_subtitle, "Open Nautical to choose a coastal station")
        setViewVisibility(R.id.widget_tide_curve, View.GONE)
        setViewVisibility(R.id.widget_tide_summary, View.GONE)
        setViewVisibility(R.id.widget_tide_event_grid, View.VISIBLE)
        listOf(R.id.widget_tide_one, R.id.widget_tide_two, R.id.widget_tide_three, R.id.widget_tide_four)
          .forEach { setTextViewText(it, "--\nNo prediction") }
        setTextViewText(R.id.widget_footer, "Predictions are station-based, not live water levels")
      } else {
        setTextViewText(R.id.widget_title, tides.station.name)
        val hasCurve = tides.intervalPoints.size >= 2
        setTextViewText(
          R.id.widget_subtitle,
          if (hasCurve) "NOAA six-minute prediction curve · ${tides.station.id}" else "NOAA high / low predictions · ${tides.station.id}",
        )
        setViewVisibility(R.id.widget_tide_curve, if (hasCurve) View.VISIBLE else View.GONE)
        setViewVisibility(R.id.widget_tide_summary, if (hasCurve) View.VISIBLE else View.GONE)
        setViewVisibility(R.id.widget_tide_event_grid, if (hasCurve) View.GONE else View.VISIBLE)
        if (hasCurve) {
          setImageViewBitmap(R.id.widget_tide_curve, OmniwxWidgetData.tideCurveBitmap(tides))
          setTextViewText(
            R.id.widget_tide_summary,
            tides.events.take(2).joinToString("   ") { eventSummary(it) }.ifBlank { "Next high / low events unavailable" },
          )
        }
        val cells = listOf(R.id.widget_tide_one, R.id.widget_tide_two, R.id.widget_tide_three, R.id.widget_tide_four)
        cells.forEachIndexed { index, viewId ->
          setTextViewText(viewId, tides.events.getOrNull(index)?.let(::eventLabel) ?: "--\nNo prediction")
        }
        setTextViewText(
          R.id.widget_footer,
          if (hasCurve) "Curve uses NOAA predictions. Prediction times are local to ${tides.station.name}" else "Interval predictions unavailable; showing high / low events",
        )
      }
    }
  }

  private fun eventLabel(event: WidgetTideEvent): String {
    val label = if (event.type == "H") "HIGH" else "LOW"
    val time = runCatching {
      val date = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).parse(event.time)
      if (date == null) event.time else SimpleDateFormat("EEE h:mm a", Locale.US).format(date)
    }.getOrDefault(event.time)
    return "$label ${String.format(Locale.US, "%.1f ft", event.heightFt)}\n$time"
  }

  private fun eventSummary(event: WidgetTideEvent): String {
    val label = if (event.type == "H") "HIGH" else "LOW"
    val time = runCatching {
      val date = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).parse(event.time)
      if (date == null) event.time else SimpleDateFormat("h:mm a", Locale.US).format(date)
    }.getOrDefault(event.time)
    return "$label ${String.format(Locale.US, "%.1f ft", event.heightFt)} $time"
  }
}
