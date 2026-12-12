package com.anonymous.weatherapp.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import com.anonymous.weatherapp.R

// Current + radar widget. The radar panel is a native bitmap generated from
// live map/radar tiles when available, with a styled fallback board when the
// network or widget cache is not ready.
class OmniwxCurrentRadarWidgetProvider : OmniwxAsyncWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ACTION_HYDRATE_RADAR_WIDGET) {
      val ids = intent.getIntArrayExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS) ?: return
      // The first radar update is deliberately delayed until the launcher has
      // accepted its text-only layout. Keep this broadcast alive while the
      // bitmap refresh runs; otherwise Android can reclaim the widget process
      // before the follow-up RemoteViews update is delivered.
      val pendingResult = goAsync()
      OmniwxWidgetExecutor.execute(
        task = {
          refreshWidgets(context.applicationContext, AppWidgetManager.getInstance(context), ids)
        },
        done = { pendingResult.finish() },
      )
      return
    }
    super.onReceive(context, intent)
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    OmniwxWidgetScheduler.schedule(context)
    // Publish a complete, cache-backed layout before any network activity.
    // This is required for reliable add/resize behavior on Samsung launchers.
    val place = runCatching { OmniwxWidgetData.readPlace(context) }.getOrNull()
    appWidgetIds.forEach { id ->
      appWidgetManager.updateAppWidget(
        id,
        buildViews(
          context,
          place,
          weather = null,
          loading = true,
          includeVisualBitmaps = false,
          sizeClass = appWidgetManager.omniwxWidgetSizeClass(id),
        ),
      )
    }
    hydrateAfterHostAccepts(context, appWidgetManager, appWidgetIds)
  }

  private fun refreshWidgets(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray,
  ) {
    OmniwxWidgetExecutor.execute {
      val place = OmniwxWidgetData.readPlace(context)
      val weatherResult = place?.let { runCatching { OmniwxWidgetData.fetchWeather(context, it) } }
      val weather = weatherResult?.getOrNull()
      val weatherError = weatherResult?.exceptionOrNull()?.shortWidgetMessage()
        ?: OmniwxWidgetData.lastWeatherError(context)
      if (OmniwxWidgetExecutor.isCancellationRequested()) return@execute
      appWidgetIds.forEach { id ->
        if (OmniwxWidgetExecutor.isCancellationRequested()) return@execute
        appWidgetManager.updateAppWidget(
          id,
          buildViews(context, place, weather, loading = false, weatherError = weatherError, sizeClass = appWidgetManager.omniwxWidgetSizeClass(id)),
        )
      }
    }
  }

  private fun hydrateAfterHostAccepts(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray,
  ) {
    // The provider runs in a short-lived widget process. A Handler callback can
    // disappear with that process, so let Android redeliver an explicit alarm
    // after the launcher has accepted the initial RemoteViews transaction.
    val intent = Intent(context, OmniwxCurrentRadarWidgetProvider::class.java).apply {
      action = ACTION_HYDRATE_RADAR_WIDGET
      putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, appWidgetIds)
    }
    val pendingIntent = PendingIntent.getBroadcast(
      context,
      appWidgetIds.contentHashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    context.getSystemService(AlarmManager::class.java).set(
      AlarmManager.ELAPSED_REALTIME,
      SystemClock.elapsedRealtime() + 750L,
      pendingIntent,
    )
  }

  private fun buildViews(
    context: Context,
    place: WidgetPlace?,
    weather: WidgetWeather?,
    loading: Boolean,
    weatherError: String? = null,
    includeVisualBitmaps: Boolean = true,
    sizeClass: OmniwxWidgetSizeClass = OmniwxWidgetSizeClass.STANDARD,
  ): RemoteViews {
    // A 4x2 launcher slot needs a horizontal dashboard, while the tall layout
    // preserves radar as the hero when a user expands to 4x4.
    val layout = when (sizeClass) {
      OmniwxWidgetSizeClass.COMPACT -> R.layout.omniwx_widget_current_radar_compact
      OmniwxWidgetSizeClass.STANDARD -> R.layout.omniwx_widget_current_radar_wide
      OmniwxWidgetSizeClass.EXPANDED -> R.layout.omniwx_widget_current_radar
    }
    return RemoteViews(context.packageName, layout).apply {
      setOnClickPendingIntent(R.id.widget_root, OmniwxWidgetData.openIntent(context, "/maps"))
      setOnClickPendingIntent(R.id.widget_refresh, OmniwxWidgetData.refreshIntent(context))
      val compact = sizeClass == OmniwxWidgetSizeClass.COMPACT
      setViewVisibility(R.id.widget_detail, if (compact) View.GONE else View.VISIBLE)
      setViewVisibility(R.id.widget_range_line, if (compact) View.GONE else View.VISIBLE)
      setViewVisibility(R.id.widget_footer, if (compact) View.GONE else View.VISIBLE)
      if (loading) {
        setTextViewText(R.id.widget_title, "OMNIwx")
        setTextViewText(R.id.widget_temp, "--")
        setTextViewText(R.id.widget_condition, "Updating current conditions")
        setTextViewText(R.id.widget_phrase, "Building radar snapshot")
        setTextViewText(R.id.widget_low, "Low --")
        setTextViewText(R.id.widget_range, "Now --")
        setTextViewText(R.id.widget_high, "High --")
        setTextViewText(R.id.widget_wind, "Wind --  Dew --")
        setTextViewText(R.id.widget_footer, "Radar snapshot pending")
        // Keep the initial add/resize transaction text-only. Visual bitmaps are
        // delivered after the host accepts this RemoteViews tree, avoiding
        // launcher-specific binder failures during widget placement.
        if (includeVisualBitmaps) {
          setImageViewBitmap(R.id.widget_icon, OmniwxWidgetData.weatherIconBitmap(-1))
          setImageViewBitmap(R.id.widget_radar, OmniwxWidgetData.radarSnapshotBitmap(context, place, null, allowNetwork = false))
        }
        return@apply
      }
      if (weather == null) {
        val conciseError = weatherError?.takeIf { it.isNotBlank() }?.take(44)
        setTextViewText(R.id.widget_title, place?.name ?: "OMNIwx")
        setTextViewText(R.id.widget_temp, "--")
        setTextViewText(R.id.widget_condition, if (place == null) "Open OMNIwx to refresh" else "Weather refresh failed")
        setTextViewText(
          R.id.widget_phrase,
          if (place == null) "Set a default city or allow location" else conciseError ?: "Tap refresh or open OMNIwx"
        )
        setTextViewText(R.id.widget_low, "Low --")
        setTextViewText(R.id.widget_range, "Now --")
        setTextViewText(R.id.widget_high, "High --")
        setTextViewText(R.id.widget_wind, "Wind --  Dew --")
        setTextViewText(R.id.widget_footer, if (place == null) "Tap refresh after opening OMNIwx once" else "Using saved location")
        setImageViewBitmap(R.id.widget_icon, OmniwxWidgetData.weatherIconBitmap(-1))
        setImageViewBitmap(R.id.widget_radar, OmniwxWidgetData.radarSnapshotBitmap(context, place, null))
        return@apply
      }
      setTextViewText(R.id.widget_title, weather.place.name)
      setTextViewText(R.id.widget_temp, "${weather.temperatureF.roundLabel()}°")
      setTextViewText(R.id.widget_condition, weatherCodeLabel(weather.weatherCode))
      setTextViewText(R.id.widget_phrase, compactWeatherPhrase(weather))
      setTextViewText(R.id.widget_low, "Low ${weather.lowF.roundLabel()}°")
      setTextViewText(R.id.widget_range, "Now ${weather.temperatureF.roundLabel()}°")
      setTextViewText(R.id.widget_high, "High ${weather.highF.roundLabel()}°")
      setTextViewText(
        R.id.widget_wind,
        "H${weather.highF.roundLabel()}°  L${weather.lowF.roundLabel()}°  ${windDirectionLabel(weather.windDirectionDeg)}${weather.windMph.roundLabel()}"
      )
      setTextViewText(R.id.widget_footer, "Updated ${weather.updatedLabel}")
      setImageViewBitmap(R.id.widget_icon, OmniwxWidgetData.weatherIconBitmap(weather.weatherCode, weather.isDay, weather.place))
      setImageViewBitmap(R.id.widget_radar, OmniwxWidgetData.radarSnapshotBitmap(context, weather.place, weather))
    }
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: android.os.Bundle,
  ) {
    // Samsung and other launchers expect a complete RemoteViews tree as soon as
    // a resize completes. Publish the new size synchronously, then hydrate it
    // with weather and radar without leaving the host to show "Widget unavailable".
    val place = runCatching { OmniwxWidgetData.readPlace(context) }.getOrNull()
    val sizeClass = appWidgetManager.omniwxWidgetSizeClass(appWidgetId)
    appWidgetManager.updateAppWidget(
      appWidgetId,
      buildViews(context, place, weather = null, loading = true, includeVisualBitmaps = false, sizeClass = sizeClass),
    )
    OmniwxWidgetScheduler.schedule(context)
    hydrateAfterHostAccepts(context, appWidgetManager, intArrayOf(appWidgetId))
  }

  private fun smartWeatherPhrase(weather: WidgetWeather): String {
    val temp = weather.temperatureF
    val humidity = weather.humidityPct
    val wind = weather.windMph
    val condition = weatherCodeLabel(weather.weatherCode)
    val heat = when {
      temp.isFinite() && temp >= 100 -> "very hot"
      temp.isFinite() && temp >= 90 -> "hot"
      temp.isFinite() && temp >= 80 -> "warm"
      temp.isFinite() && temp <= 32 -> "freezing"
      temp.isFinite() && temp <= 45 -> "chilly"
      else -> "mild"
    }
    val moisture = when {
      humidity.isFinite() && humidity >= 75 -> "humid"
      humidity.isFinite() && humidity <= 25 -> "dry air"
      else -> "comfortable"
    }
    val breeze = when {
      wind.isFinite() && wind >= 22 -> "windy"
      wind.isFinite() && wind >= 12 -> "breezy"
      else -> "light wind"
    }
    return "$condition • $heat • $moisture • $breeze"
  }

  private fun compactWeatherPhrase(weather: WidgetWeather): String {
    val temp = weather.temperatureF
    val humidity = weather.humidityPct
    val heat = when {
      temp.isFinite() && temp >= 90 -> "Hot"
      temp.isFinite() && temp <= 45 -> "Chilly"
      else -> "Mild"
    }
    val moisture = when {
      humidity.isFinite() && humidity >= 75 -> "humid"
      humidity.isFinite() && humidity <= 25 -> "dry"
      else -> "comfortable"
    }
    return "$heat • $moisture"
  }

  private companion object {
    const val ACTION_HYDRATE_RADAR_WIDGET = "com.anonymous.weatherapp.widget.HYDRATE_CURRENT_RADAR"
  }
}
