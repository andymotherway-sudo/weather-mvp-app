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
    // AppWidgetProvider.onUpdate is also used by launcher add and resize
    // events. Never suppress it while OMNIwx is visible or the launcher can
    // be left without a RemoteViews tree. Individual providers may still use
    // cache-first rendering before their background refresh completes.
    return false
  }

  override fun onReceive(context: Context, intent: Intent) {
    // A launcher must always receive a concrete RemoteViews tree while a
    // widget is being added or resized. Deferring these lifecycle broadcasts
    // is safe for periodic refreshes, but makes some launchers report that the
    // widget could not be added.
    val mustPublishLayout =
      intent.action == AppWidgetManager.ACTION_APPWIDGET_UPDATE ||
        intent.action == AppWidgetManager.ACTION_APPWIDGET_OPTIONS_CHANGED
    if (mustPublishLayout) {
      // Launchers bind a new widget while this broadcast is active.  Deferring
      // the framework callback makes Samsung's host reject the provider before
      // its first RemoteViews tree arrives, resulting in "Couldn't add widget".
      // Providers still schedule their network hydration separately.
      super.onReceive(context, intent)
      return
    }
    if (!mustPublishLayout && OmniwxWidgetRuntime.isAppVisible(context)) {
      OmniwxWidgetExecutor.cancelPendingWork()
      OmniwxWidgetScheduler.schedule(context)
      return
    }
    val pendingResult = goAsync()
    OmniwxWidgetExecutor.execute(
      task = { super.onReceive(context, intent) },
      done = { pendingResult.finish() },
    )
  }
}
