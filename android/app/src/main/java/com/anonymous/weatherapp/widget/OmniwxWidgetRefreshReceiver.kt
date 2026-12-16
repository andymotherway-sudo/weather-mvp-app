package com.anonymous.weatherapp.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import java.util.concurrent.atomic.AtomicBoolean

private const val WIDGET_REFRESH_PREFS = "omniwx_widget_refresh"
private const val LAST_BACKGROUND_REFRESH_MS = "lastBackgroundRefreshMs"
private const val BACKGROUND_REFRESH_COOLDOWN_MS = 12L * 60L * 1000L

// Central refresh fan-out for all home-screen widgets. Individual refresh
// buttons and the scheduler both land here, then each installed provider
// receives a normal ACTION_APPWIDGET_UPDATE broadcast.
class OmniwxWidgetRefreshReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action
    if (action == OmniwxWidgetData.ACTION_CANCEL_WIDGET_WORK) {
      OmniwxWidgetExecutor.cancelPendingWork()
      return
    }
    if (action != OmniwxWidgetData.ACTION_REFRESH_WIDGETS) return
    val manual = intent.getStringExtra(OmniwxWidgetData.EXTRA_REFRESH_REASON) == OmniwxWidgetData.REFRESH_REASON_MANUAL
    val pendingResult = goAsync()
    OmniwxWidgetExecutor.execute(
      task = { refreshAll(context.applicationContext, force = manual) },
      done = { pendingResult.finish() },
    )
  }

  companion object {
    private val refreshInFlight = AtomicBoolean(false)

    private val providers = listOf(
      OmniwxCurrentWidgetProvider::class.java,
      OmniwxCurrentRadarWidgetProvider::class.java,
      OmniwxSkyScoreWidgetProvider::class.java,
      OmniwxTidesWidgetProvider::class.java,
      OmniwxAirportBoardWidgetProvider::class.java,
      OmniwxRouteBriefingWidgetProvider::class.java,
      OmniwxClimatologyWidgetProvider::class.java,
      OmniwxClimateArchWidgetProvider::class.java,
      OmniwxSpaceWeatherWidgetProvider::class.java,
    )

    fun refreshAll(context: Context, force: Boolean = false): Boolean {
      val manager = AppWidgetManager.getInstance(context)
      val hasInstalled = hasInstalledWidgets(context, manager)
      if (!hasInstalled) {
        OmniwxWidgetScheduler.cancel(context)
        return false
      }

      if (force) OmniwxWidgetData.beginManualRefresh(context)

      // A user tapped a widget refresh control. That explicit request must
      // never be discarded merely because the app is still visible or winding
      // down in the foreground process.
      if (!force && OmniwxWidgetRuntime.isAppVisible(context)) {
        OmniwxWidgetExecutor.cancelPendingWork()
        OmniwxWidgetScheduler.schedule(context)
        return true
      }

      if (!force && !shouldRunBackgroundRefresh(context)) {
        OmniwxWidgetScheduler.schedule(context)
        return true
      }

      if (!refreshInFlight.compareAndSet(false, true)) {
        OmniwxWidgetScheduler.schedule(context)
        return true
      }

      var hasWidgets = false
      try {
        if (!force) markBackgroundRefresh(context)
        for (providerClass in providers) {
          if (!force && OmniwxWidgetRuntime.isAppVisible(context)) {
            OmniwxWidgetExecutor.cancelPendingWork()
            break
          }
          hasWidgets = refreshProvider(context, manager, providerClass) || hasWidgets
        }
      } finally {
        refreshInFlight.set(false)
      }

      if (hasWidgets) {
        OmniwxWidgetScheduler.schedule(context)
      } else {
        OmniwxWidgetScheduler.cancel(context)
      }
      return hasWidgets
    }

    fun hasInstalledWidgets(context: Context): Boolean {
      val manager = AppWidgetManager.getInstance(context)
      return hasInstalledWidgets(context, manager)
    }

    // Native state updates happen while the app is visible, when the normal
    // background fan-out intentionally defers work. Refresh aviation widgets
    // directly so a user-confirmed airport or route pin is visible at once.
    fun refreshAviationWidgets(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      listOf(
        OmniwxAirportBoardWidgetProvider::class.java,
        OmniwxRouteBriefingWidgetProvider::class.java,
      ).forEach { providerClass ->
        val ids = manager.getAppWidgetIds(ComponentName(context, providerClass))
        if (ids.isNotEmpty()) providerClass.getDeclaredConstructor().newInstance().onUpdate(context, manager, ids)
      }
    }

    fun refreshTidesWidget(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, OmniwxTidesWidgetProvider::class.java))
      if (ids.isNotEmpty()) OmniwxTidesWidgetProvider().onUpdate(context, manager, ids)
    }

    private fun hasInstalledWidgets(context: Context, manager: AppWidgetManager): Boolean {
      return providers.any { providerClass ->
        manager.getAppWidgetIds(ComponentName(context, providerClass)).isNotEmpty()
      }
    }

    private fun shouldRunBackgroundRefresh(context: Context): Boolean {
      val prefs = context.getSharedPreferences(WIDGET_REFRESH_PREFS, Context.MODE_PRIVATE)
      val last = prefs.getLong(LAST_BACKGROUND_REFRESH_MS, 0L)
      return last <= 0L || System.currentTimeMillis() - last >= BACKGROUND_REFRESH_COOLDOWN_MS
    }

    private fun markBackgroundRefresh(context: Context) {
      context.getSharedPreferences(WIDGET_REFRESH_PREFS, Context.MODE_PRIVATE)
        .edit()
        .putLong(LAST_BACKGROUND_REFRESH_MS, System.currentTimeMillis())
        .apply()
    }

    private fun refreshProvider(context: Context, manager: AppWidgetManager, providerClass: Class<out AppWidgetProvider>): Boolean {
      val ids = manager.getAppWidgetIds(ComponentName(context, providerClass))
      if (ids.isEmpty()) return false

      // Route refreshes through the provider broadcast lifecycle instead of
      // invoking onUpdate directly. Radar uses that lifecycle to first publish
      // a safe text-only RemoteViews tree, then hydrate its bitmap while the
      // broadcast is retained.
      providerClass.getDeclaredConstructor().newInstance().onReceive(
        context,
        Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).apply {
          component = ComponentName(context, providerClass)
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        },
      )
      return true
    }
  }
}

class OmniwxWidgetBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action
    if (
      action != Intent.ACTION_MY_PACKAGE_REPLACED &&
      action != Intent.ACTION_BOOT_COMPLETED &&
      action != Intent.ACTION_LOCKED_BOOT_COMPLETED
    ) return
    val pendingResult = goAsync()
    OmniwxWidgetExecutor.execute(
      task = { OmniwxWidgetRefreshReceiver.refreshAll(context.applicationContext, force = true) },
      done = { pendingResult.finish() },
    )
  }
}
