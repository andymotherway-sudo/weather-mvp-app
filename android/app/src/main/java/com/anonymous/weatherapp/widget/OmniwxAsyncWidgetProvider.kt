package com.anonymous.weatherapp.widget

import android.appwidget.AppWidgetProvider
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent

/**
 * Keeps the process alive until an asynchronous widget refresh has completed.
 * AppWidgetProvider otherwise returns from its broadcast before its worker can
 * read the shared cache or publish the RemoteViews update.
 */
abstract class OmniwxAsyncWidgetProvider : AppWidgetProvider() {
  protected fun deferWhileAppVisible(context: Context): Boolean {
    if (!OmniwxWidgetRuntime.isAppVisible(context)) return false
    OmniwxWidgetExecutor.cancelPendingWork()
    OmniwxWidgetScheduler.schedule(context)
    return true
  }

  override fun onReceive(context: Context, intent: Intent) {
    // A launcher must always receive a concrete RemoteViews tree while a
    // widget is being added or resized. Deferring these lifecycle broadcasts
    // is safe for periodic refreshes, but makes some launchers report that the
    // widget could not be added.
    val mustPublishLayout =
      intent.action == AppWidgetManager.ACTION_APPWIDGET_UPDATE ||
        intent.action == AppWidgetManager.ACTION_APPWIDGET_OPTIONS_CHANGED
    if (!mustPublishLayout && deferWhileAppVisible(context)) return
    val pendingResult = goAsync()
    OmniwxWidgetExecutor.execute(
      task = { super.onReceive(context, intent) },
      done = { pendingResult.finish() },
    )
  }
}
