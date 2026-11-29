package com.anonymous.weatherapp.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import com.anonymous.weatherapp.R

// Legacy/general aviation widget. Newer pilot widgets split airport boards and
// route briefings, but this remains as a compact nearest-field awareness card.
class OmniwxAviationWidgetProvider : OmniwxAsyncWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    if (deferWhileAppVisible(context)) return
    OmniwxWidgetScheduler.schedule(context)

    OmniwxWidgetExecutor.execute {
      val briefing = runCatching { OmniwxWidgetData.fetchAviationBriefing(context) }.getOrNull()
      if (OmniwxWidgetExecutor.isCancellationRequested()) return@execute
      appWidgetIds.forEach { id ->
        if (OmniwxWidgetExecutor.isCancellationRequested()) return@execute
        appWidgetManager.updateAppWidget(id, buildViews(context, briefing, appWidgetManager.omniwxWidgetSizeClass(id)))
      }
    }
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: android.os.Bundle,
  ) {
    onUpdate(context, appWidgetManager, intArrayOf(appWidgetId))
  }

  private fun buildViews(
    context: Context,
    briefing: WidgetAviationBriefing?,
    sizeClass: OmniwxWidgetSizeClass,
  ): RemoteViews {
    val layout = if (sizeClass == OmniwxWidgetSizeClass.STANDARD) {
      R.layout.omniwx_widget_aviation_wide
    } else {
      R.layout.omniwx_widget_aviation
    }
    return RemoteViews(context.packageName, layout).apply {
      setOnClickPendingIntent(R.id.widget_root, OmniwxWidgetData.openIntent(context, "/aviation"))
      val compact = sizeClass == OmniwxWidgetSizeClass.COMPACT
      setViewVisibility(R.id.widget_metrics, if (compact) View.GONE else View.VISIBLE)
      setViewVisibility(R.id.widget_divider, if (compact) View.GONE else View.VISIBLE)
      setViewVisibility(R.id.widget_footer, if (compact) View.GONE else View.VISIBLE)
      if (briefing == null) {
        // Do not make empty metric cards look like a live airport report.
        setTextViewText(R.id.widget_title, "No airport observation")
        setTextViewText(R.id.widget_primary, "N/A")
        setTextViewText(R.id.widget_secondary, "No METAR cached")
        setTextViewText(R.id.widget_tertiary, "Choose an airport in OMNIwx")
        setTextViewText(R.id.widget_footer, "Supplemental information only.")
      } else {
        setTextViewText(R.id.widget_title, briefing.title)
        setTextViewText(R.id.widget_primary, briefing.category)
        setTextViewText(R.id.widget_secondary, briefing.secondary)
        setTextViewText(R.id.widget_tertiary, briefing.tertiary)
        setTextViewText(R.id.widget_footer, briefing.footer)
      }
    }
  }
}
