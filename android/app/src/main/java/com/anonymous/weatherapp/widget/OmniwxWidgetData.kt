package com.anonymous.weatherapp.widget

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import com.anonymous.weatherapp.BuildConfig
import com.anonymous.weatherapp.MainActivity
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.UnknownHostException
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.atan2
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import org.json.JSONArray
import org.json.JSONObject

private const val PLACE_STORAGE_KEY = "omniwx.place.v2"
private const val LAST_COORDS_STORAGE_KEY = "omniwx:lastCoords:v1"
private const val DEFAULT_CITY_STORAGE_KEY = "omniwx:profile:defaultCity"
private const val AVIATION_WIDGET_SELECTION_KEY = "omniwx:widget:aviation:selected:v1"
private const val CLIMO_CACHE_PREFIX = "omniwx:climo:v8"
private const val RECORDS_CACHE_PREFIX = "omniwx:records:v10"
private const val SKY_SCORE_CACHE_PREFIX = "omniwx:skyScore:v2"
private val OMNIWX_API_BASE = if (BuildConfig.DEBUG) {
  "https://omniwx-api.omniwx.workers.dev"
} else {
  "https://omniwx-api-production.omniwx.workers.dev"
}
private const val WIDGET_WEATHER_CACHE_TTL_MS = 10L * 60L * 1000L
private const val WIDGET_DATA_PREFS = "omniwx_widget_data"
private const val LAST_WEATHER_JSON = "lastWeatherJson"
private const val LAST_WEATHER_ERROR = "lastWeatherError"
private const val MANUAL_REFRESH_REQUESTED_AT_MS = "manualRefreshRequestedAtMs"
private const val ACTIVE_PLACE_JSON = "activePlaceJson"
private const val ACTIVE_TIDE_STATION_JSON = "activeTideStationJson"
private const val ACTIVE_AVIATION_AIRPORT_JSON = "activeAviationAirportJson"
private const val ACTIVE_AVIATION_ROUTE_JSON = "activeAviationRouteJson"
private const val WIDGET_RADAR_CACHE_TTL_MS = 10L * 60L * 1000L
private const val WIDGET_RADAR_DISK_CACHE_TTL_MS = 2L * 60L * 60L * 1000L
private const val WIDGET_RADAR_BASEMAP_CACHE_TTL_MS = 30L * 60L * 1000L
// RemoteViews are delivered through Binder. Keep this well below its 1 MB
// transaction limit so adding or resizing a widget never makes the launcher
// reject it because of an oversized bitmap payload.
// Keep enough native pixels for 4x2 launchers. A lower-resolution RGB bitmap
// softened place labels and made the optional basemap unreadable on Samsung.
private const val WIDGET_RADAR_BITMAP_WIDTH = 720
private const val WIDGET_RADAR_BITMAP_HEIGHT = 360
private const val MAPTILER_DARK_RASTER_TEMPLATE = "https://api.maptiler.com/maps/dataviz-v4-dark"

@Suppress("DEPRECATION")
private fun widgetPrefs(context: Context) =
  context.getSharedPreferences(WIDGET_DATA_PREFS, Context.MODE_PRIVATE or Context.MODE_MULTI_PROCESS)

/*
 * Shared data/rendering helper for all Android home-screen widgets.
 *
 * Important: widgets cannot render React Native components. Android launchers
 * only accept RemoteViews, which are built from native XML layouts plus simple
 * text/bitmap updates. This object is the bridge between OMNIwx app state and
 * those native widget layouts.
 *
 * What this file does:
 *   - Reads app state from React Native AsyncStorage's SQLite database.
 *   - Fetches small weather/aviation/climatology payloads when needed.
 *   - Converts cached app data into native widget models.
 *   - Draws custom bitmaps, such as weather icons, sky rings, radar snapshots,
 *     and climate arches, because RemoteViews cannot run our React components.
 */
data class WidgetPlace(
  val name: String,
  val lat: Double,
  val lon: Double,
)

data class WidgetWeather(
  val place: WidgetPlace,
  val temperatureF: Double,
  val feelsLikeF: Double,
  val highF: Double,
  val lowF: Double,
  val windMph: Double,
  val gustMph: Double,
  val windDirectionDeg: Double,
  val dewPointF: Double,
  val visibilityMiles: Double,
  val humidityPct: Double,
  val cloudPct: Double,
  val weatherCode: Int,
  val isDay: Boolean? = null,
  val updatedLabel: String,
  val hourlyTemperaturesF: List<Double> = emptyList(),
  val hourlyTimes: List<String> = emptyList(),
)

data class WidgetSpaceWeather(
  val kp: Double?,
  val solarWindSpeed: Double?,
  val bzNt: Double?,
  val xrayClass: String?,
  val updatedLabel: String,
)

private data class CachedWidgetWeather(
  val key: String,
  val savedAtMs: Long,
  val weather: WidgetWeather,
)

data class WidgetSkyScore(
  val score: Int?,
  val label: String,
  val bestWindow: String,
  val bortle: String,
  val cloudLow: String,
  val cloudMid: String,
  val cloudHigh: String,
  val clouds: String,
  val aurora: String,
)

private data class TilePoint(
  val x: Double,
  val y: Double,
)

data class WidgetTideStation(
  val id: String,
  val name: String,
  val enabled: Boolean,
)

data class WidgetTideEvent(
  val time: String,
  val type: String,
  val heightFt: Double,
)

data class WidgetTidePoint(
  val time: String,
  val heightFt: Double,
)

data class WidgetTides(
  val station: WidgetTideStation,
  val events: List<WidgetTideEvent>,
  // Six-minute NOAA prediction points. These are the only values used to
  // draw the curve; high/low events remain the readable fallback.
  val intervalPoints: List<WidgetTidePoint> = emptyList(),
)

private data class WidgetRadarFrame(
  val timestamp: Long,
  val path: String?,
)

private data class CachedRadarSnapshot(
  val key: String,
  val savedAtMs: Long,
  val bitmap: Bitmap,
)

private data class CachedRadarBasemapTile(
  val savedAtMs: Long,
  val bitmap: Bitmap,
)

data class WidgetMetar(
  val station: String,
  val stationName: String,
  val category: String,
  val wind: String,
  val visibility: String,
  val ceiling: String,
  val altimeter: String,
  val hazards: String,
  val updatedLabel: String,
)

private data class AirportCandidate(
  val id: String,
  val lat: Double,
  val lon: Double,
)

data class WidgetAirportBoard(
  val station: String,
  val stationName: String,
  val category: String,
  val statusTitle: String,
  val statusSummary: String,
  val wind: String,
  val visibility: String,
  val ceiling: String,
  val altimeter: String,
  val tafTrend: String,
  val footer: String,
)

data class WidgetRouteBriefing(
  val title: String,
  val category: String,
  val detail: String,
  val concern: String,
  val turbulence: String,
  val icing: String,
  val flightCategory: String,
  val sigmet: String,
  val cwa: String,
  val pirep: String,
  val footer: String,
)

data class WidgetClimatology(
  val place: WidgetPlace,
  val stationName: String,
  val normalHighF: Double?,
  val normalLowF: Double?,
  val normalPrecipIn: Double?,
  val annualPrecipIn: Double?,
  val monthlyHighsF: List<Double?> = emptyList(),
  val monthlyLowsF: List<Double?> = emptyList(),
  val lastYearHighsF: List<Double?> = emptyList(),
  val lastYearLowsF: List<Double?> = emptyList(),
  val recordHighF: Double?,
  val recordHighYear: Int?,
  val recordLowF: Double?,
  val recordLowYear: Int?,
  val recordPrecipIn: Double?,
  val recordPrecipYear: Int?,
  val updatedLabel: String,
)

private data class WidgetDailyRecords(
  val recordHighF: Double?,
  val recordHighYear: Int?,
  val recordLowF: Double?,
  val recordLowYear: Int?,
  val recordPrecipIn: Double?,
  val recordPrecipYear: Int?,
)

object OmniwxWidgetData {
  const val ACTION_REFRESH_WIDGETS = "com.anonymous.weatherapp.widget.REFRESH_WIDGETS"
  const val ACTION_CANCEL_WIDGET_WORK = "com.anonymous.weatherapp.widget.CANCEL_WIDGET_WORK"
  const val EXTRA_REFRESH_REASON = "com.anonymous.weatherapp.widget.REFRESH_REASON"
  const val REFRESH_REASON_MANUAL = "manual"

  private var weatherCache: CachedWidgetWeather? = null
  private var tideCache: Pair<Long, WidgetTides>? = null
  private var radarSnapshotCache: CachedRadarSnapshot? = null
  private val radarBasemapTileCache = mutableMapOf<String, CachedRadarBasemapTile>()

  fun openIntent(context: Context, route: String): PendingIntent {
    // Widgets open the real Expo Router screen through the app's weatherapp://
    // deep-link scheme. Keep route names aligned with actual routes or Android
    // will launch the app into Expo Router's "Unmatched Route" screen.
    val cleanRoute = if (route.startsWith("/")) route else "/$route"
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("weatherapp://$cleanRoute"), context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      setPackage(context.packageName)
    }
    return PendingIntent.getActivity(
      context,
      route.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  fun refreshIntent(context: Context): PendingIntent {
    // All refresh buttons fan into one BroadcastReceiver, which then asks every
    // installed OMNIwx widget provider to update itself.
    val intent = Intent(context, OmniwxWidgetRefreshReceiver::class.java).apply {
      action = ACTION_REFRESH_WIDGETS
      putExtra(EXTRA_REFRESH_REASON, REFRESH_REASON_MANUAL)
      setPackage(context.packageName)
    }
    return PendingIntent.getBroadcast(
      context,
      ACTION_REFRESH_WIDGETS.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  /**
   * Makes the next widget hydration prefer a live response while retaining the
   * last successful snapshot as a failure fallback.
   */
  @Synchronized
  fun beginManualRefresh(context: Context) {
    weatherCache = null
    radarSnapshotCache = null
    widgetPrefs(context)
      .edit()
      .putLong(MANUAL_REFRESH_REQUESTED_AT_MS, System.currentTimeMillis())
      .apply()
  }

  fun readPlace(context: Context): WidgetPlace? {
    readMirroredWidgetPlace(context)?.let { return it }
    readCachedWeatherPlace(context)?.let { return it }

    // Prefer the active place written by PlaceContext. If the active place is
    // "Current Location", refresh it from the newest cheap background source
    // available, then fall back to the app's default city.
    readAsyncStorageValue(context, PLACE_STORAGE_KEY)?.let { raw ->
      runCatching {
        val root = JSONObject(raw)
        val active = root.optJSONObject("active")
        if (active != null) {
          if (active.optString("source", "") == "gps") {
            return currentPlace(context, placeFromJson(active)) ?: placeFromJson(active)
          }
          return placeFromJson(active)
        }
        val favorites = root.optJSONArray("favorites")
        if (favorites != null) {
          for (i in 0 until favorites.length()) {
            favorites.optJSONObject(i)?.let { favorite ->
              placeFromJson(favorite)?.let { return it }
            }
          }
        }
      }
    }

    currentPlace(context, null)?.let { return it }

    readAsyncStorageValue(context, DEFAULT_CITY_STORAGE_KEY)?.let { raw ->
      runCatching {
        return placeFromJson(JSONObject(raw))
      }
    }

    return null
  }

  private fun readMirroredWidgetPlace(context: Context): WidgetPlace? {
    val raw = OmniwxWidgetStateStore.readString(context, ACTIVE_PLACE_JSON)
      ?: widgetPrefs(context).getString(ACTIVE_PLACE_JSON, null)
      ?: return null
    return runCatching {
      val root = JSONObject(raw)
      val savedAtMs = root.optLong("savedAtMs", 0L)
      if (savedAtMs > 0L && System.currentTimeMillis() - savedAtMs > 30L * 24L * 60L * 60L * 1000L) {
        return@runCatching null
      }
      placeFromJson(root)
    }.getOrNull()
  }

  @Synchronized
  fun fetchWeather(context: Context, place: WidgetPlace): WidgetWeather {
    val cacheKey = weatherCacheKey(place)
    val now = System.currentTimeMillis()
    val manualRefreshAt = widgetPrefs(context).getLong(MANUAL_REFRESH_REQUESTED_AT_MS, 0L)
    weatherCache
      // A foreground app snapshot can have current conditions before its
      // hourly forecast arrives. Do not let that partial snapshot suppress a
      // worker refresh for the graph-capable Current widget.
      ?.takeIf {
        it.key == cacheKey &&
          it.savedAtMs >= manualRefreshAt &&
          now - it.savedAtMs in 0..WIDGET_WEATHER_CACHE_TTL_MS &&
          hasHourlyTrend(it.weather)
      }
      ?.let { return it.weather }

    // Launcher callbacks can outlive the app process. Reuse a fresh persisted
    // snapshot as well, so adding/resizing several widgets after a process
    // restart does not create a second upstream weather request.
    readCachedWidgetWeather(context, place, WIDGET_WEATHER_CACHE_TTL_MS, manualRefreshAt)
      ?.takeIf(::hasHourlyTrend)
      ?.let { cached ->
      weatherCache = CachedWidgetWeather(cacheKey, now, cached)
      return cached
    }

    val weather = try {
      fetchWeatherFresh(place).also {
        saveCachedWidgetWeather(context, it)
        saveLastWeatherError(context, null)
      }
    } catch (e: Exception) {
      readCachedWidgetWeather(context, place)?.also {
        weatherCache = CachedWidgetWeather(cacheKey, now, it)
        saveLastWeatherError(context, "Using cached weather after ${e.shortWidgetMessage()}")
      } ?: run {
        saveLastWeatherError(context, e.shortWidgetMessage())
        throw e
      }
    }
    weatherCache = CachedWidgetWeather(cacheKey, now, weather)
    return weather
  }

  fun hasHourlyTrend(weather: WidgetWeather?): Boolean =
    weather?.hourlyTemperaturesF?.count(Double::isFinite)?.let { it >= 2 } == true

  fun lastWeatherError(context: Context): String? {
    return (OmniwxWidgetStateStore.readString(context, LAST_WEATHER_ERROR)
      ?: widgetPrefs(context).getString(LAST_WEATHER_ERROR, null))
      ?.takeIf { it.isNotBlank() }
  }

  private fun fetchWeatherFresh(place: WidgetPlace): WidgetWeather {
    // Widgets use the Worker as their only weather boundary. Its shared cache
    // coalesces nearby locations and can return stale data during an upstream
    // failure; the persisted device snapshot remains the last resort.
    return fetchWeatherFromOmniwxWorker(place)
  }

  private fun fetchWeatherFromOmniwxWorker(place: WidgetPlace): WidgetWeather {
    val url =
      "$OMNIWX_API_BASE/api/current" +
        "?lat=${place.lat}" +
        "&lon=${place.lon}" +
        "&units=imperial"

    val root = fetchJsonObject(url, "OMNIwx Android Widget")
    if (!root.optBoolean("ok", false)) {
      throw IllegalStateException(root.optString("error", "worker current failed"))
    }

    return WidgetWeather(
      place = place,
      temperatureF = root.optDouble("temp", Double.NaN),
      feelsLikeF = root.optDouble("feels", Double.NaN),
      highF = root.optDouble("dailyHigh", Double.NaN),
      lowF = root.optDouble("dailyLow", Double.NaN),
      windMph = root.optDouble("wind", Double.NaN),
      gustMph = root.optDouble("windGust", Double.NaN),
      windDirectionDeg = root.optDouble("windDir", Double.NaN),
      dewPointF = root.optDouble("dewPoint", Double.NaN),
      visibilityMiles = metersToMiles(root.optDouble("visibilityMeters", Double.NaN)),
      humidityPct = root.optDouble("humidityPct", Double.NaN),
      cloudPct = root.optDouble("cloudCoverPct", Double.NaN),
      weatherCode = root.optInt("weatherCode", -1),
      isDay = root.optNullableBoolean("isDay"),
      updatedLabel = root.optString("time", "").takeIf { it.isNotBlank() } ?: nowLabel(),
      hourlyTemperaturesF = root.optJSONArray("hourlyTemperatures").widgetDoubles(limit = 6),
      hourlyTimes = root.optJSONArray("hourlyTimes").widgetStrings(limit = 6),
    )
  }

  private fun saveCachedWidgetWeather(context: Context, weather: WidgetWeather) {
    val payload = JSONObject()
      .put("key", weatherCacheKey(weather.place))
      .put("savedAtMs", System.currentTimeMillis())
      .put("place", JSONObject().put("name", weather.place.name).put("lat", weather.place.lat).put("lon", weather.place.lon))
      .put("temperatureF", weather.temperatureF)
      .put("feelsLikeF", weather.feelsLikeF)
      .put("highF", weather.highF)
      .put("lowF", weather.lowF)
      .put("windMph", weather.windMph)
      .put("gustMph", weather.gustMph)
      .put("windDirectionDeg", weather.windDirectionDeg)
      .put("dewPointF", weather.dewPointF)
      .put("visibilityMiles", weather.visibilityMiles)
      .put("humidityPct", weather.humidityPct)
      .put("cloudPct", weather.cloudPct)
      .put("weatherCode", weather.weatherCode)
      .put("isDay", weather.isDay)
      .put("updatedLabel", weather.updatedLabel)
      .put("hourlyTemperaturesF", JSONArray(weather.hourlyTemperaturesF))
      .put("hourlyTimes", JSONArray(weather.hourlyTimes))

    widgetPrefs(context)
      .edit()
      .putString(LAST_WEATHER_JSON, payload.toString())
      .apply()
    OmniwxWidgetStateStore.writeString(context, LAST_WEATHER_JSON, payload.toString())
  }

  @Synchronized
  fun saveWeatherSnapshot(context: Context, weather: WidgetWeather) {
    val cacheKey = weatherCacheKey(weather.place)
    val now = System.currentTimeMillis()
    saveCachedWidgetWeather(context, weather)
    weatherCache = CachedWidgetWeather(cacheKey, now, weather)
    saveLastWeatherError(context, null)
  }

  private fun saveLastWeatherError(context: Context, message: String?) {
    val editor = widgetPrefs(context).edit()
    if (message.isNullOrBlank()) {
      editor.remove(LAST_WEATHER_ERROR)
    } else {
      editor.putString(LAST_WEATHER_ERROR, message.take(96))
    }
    editor.apply()
    OmniwxWidgetStateStore.writeString(context, LAST_WEATHER_ERROR, message?.take(96))
  }

  private fun readCachedWidgetWeather(
    context: Context,
    place: WidgetPlace,
    maxAgeMs: Long = 6L * 60L * 60L * 1000L,
    minSavedAtMs: Long = 0L,
  ): WidgetWeather? {
    val raw = OmniwxWidgetStateStore.readString(context, LAST_WEATHER_JSON)
      ?: widgetPrefs(context).getString(LAST_WEATHER_JSON, null)
      ?: return null
    return runCatching {
      val root = JSONObject(raw)
      if (root.optString("key") != weatherCacheKey(place)) return@runCatching null
      val savedAtMs = root.optLong("savedAtMs", 0L)
      if (savedAtMs <= 0L || savedAtMs < minSavedAtMs || System.currentTimeMillis() - savedAtMs > maxAgeMs) return@runCatching null
      val cachedPlace = root.optJSONObject("place")?.let { placeFromJson(it) } ?: place
      WidgetWeather(
        place = cachedPlace,
        temperatureF = root.optDouble("temperatureF", Double.NaN),
        feelsLikeF = root.optDouble("feelsLikeF", Double.NaN),
        highF = root.optDouble("highF", Double.NaN),
        lowF = root.optDouble("lowF", Double.NaN),
        windMph = root.optDouble("windMph", Double.NaN),
        gustMph = root.optDouble("gustMph", Double.NaN),
        windDirectionDeg = root.optDouble("windDirectionDeg", Double.NaN),
        dewPointF = root.optDouble("dewPointF", Double.NaN),
        visibilityMiles = root.optDouble("visibilityMiles", Double.NaN),
        humidityPct = root.optDouble("humidityPct", Double.NaN),
        cloudPct = root.optDouble("cloudPct", Double.NaN),
        weatherCode = root.optInt("weatherCode", -1),
        isDay = root.optNullableBoolean("isDay"),
        updatedLabel = root.optString("updatedLabel", "recent cache"),
        hourlyTemperaturesF = root.optJSONArray("hourlyTemperaturesF").widgetDoubles(limit = 6),
        hourlyTimes = root.optJSONArray("hourlyTimes").widgetStrings(limit = 6),
      )
    }.getOrNull()
  }

  fun fetchSkyScore(context: Context): WidgetSkyScore? {
    // Best path: read the Sky Score cache produced by the React Native Space
    // screen. Fallback path: call the worker's astro inspect endpoint so a new
    // widget can still populate before the user opens Space.
    val place = readPlace(context) ?: return null
    readSkyScoreCache(context, place)?.let { return it }
    val url = "$OMNIWX_API_BASE/api/astro/inspect?lat=${place.lat}&lon=${place.lon}&hour=0"
    val root = fetchJsonObject(url, "OMNIwx Android Widget")
    return skyScoreFromInspectJson(root)?.copy(aurora = "Updated ${nowLabel()}")
  }

  fun fetchNearestMetar(place: WidgetPlace): WidgetMetar? {
    // AviationWeather's bbox search can miss sparse areas, so expand outward in
    // steps and stop as soon as we get a usable nearest METAR.
    val deltas = listOf(1.0, 2.5, 5.0, 9.0, 14.0)
    for (delta in deltas) {
      val south = (place.lat - delta).coerceAtLeast(-90.0)
      val west = (place.lon - delta).coerceAtLeast(-180.0)
      val north = (place.lat + delta).coerceAtMost(90.0)
      val east = (place.lon + delta).coerceAtMost(180.0)
      val bbox = "$south,$west,$north,$east"
      val url = "https://aviationweather.gov/api/data/metar?format=json&hours=2&bbox=$bbox"
      val array = runCatching { fetchJsonArray(url, "OMNIwx Android Widget") }.getOrNull() ?: continue
      val nearest = nearestMetarJson(place, array) ?: continue
      return metarFromJson(nearest)
    }
    return null
  }

  fun fetchAirportBoard(context: Context): WidgetAirportBoard? {
    // A pinned airport is an explicit user choice. Never replace it with a
    // nearby field just because a launcher refresh or METAR request fails.
    val selected = readAviationAirportTarget(context)
    val selectedStation = selected?.optString("station", "")
      ?.trim()
      ?.uppercase(Locale.US)
      ?.takeIf { it.isNotBlank() }
    val selectedName = selected?.optString("name", "")?.ifBlank { null }

    val metar = if (selectedStation != null) {
      runCatching { fetchMetarForStation(selectedStation) }.getOrNull()
    } else {
      readPlace(context)?.let { runCatching { fetchNearestMetar(it) }.getOrNull() }
        ?: readPlace(context)?.let { runCatching { fetchNearestCandidateMetar(it) }.getOrNull() }
    }
    if (metar == null && selectedStation != null) {
      return WidgetAirportBoard(
        station = selectedStation,
        stationName = selectedName ?: selectedStation,
        category = "--",
        statusTitle = "METAR unavailable",
        statusSummary = "Keeping your saved field. Open Aviation or refresh to try again.",
        wind = "--",
        visibility = "--",
        ceiling = "--",
        altimeter = "--",
        tafTrend = "No current TAF",
        footer = "Saved field. Situational awareness only.",
      )
    }
    if (metar == null) return null

    val taf = runCatching { fetchTafText(metar.station) }.getOrNull()
    val statusTitle = airportStatusTitle(metar.category, metar.hazards)
    return WidgetAirportBoard(
      station = metar.station,
      stationName = selectedName ?: metar.stationName.ifBlank { "Selected airport" },
      category = metar.category.ifBlank { "--" },
      statusTitle = statusTitle,
      statusSummary = airportStatusSummary(metar),
      wind = metar.wind,
      visibility = metar.visibility,
      ceiling = metar.ceiling.removePrefix("Ceiling "),
      altimeter = metar.altimeter,
      tafTrend = tafTrendLabel(taf),
      footer = "METAR ${metar.updatedLabel}. Situational awareness only.",
    )
  }

  fun fetchRouteBriefing(context: Context): WidgetRouteBriefing? {
    // Full route analysis is a phone workflow, but the saved route itself is a
    // durable user preference. Keep the route visible after its analysis ages
    // out; only the time-sensitive hazard counts are withheld when stale.
    val selection = readAviationRouteTarget(context) ?: return null
    val ageMs = System.currentTimeMillis() - selection.optLong("savedAt", 0L)
    val isFresh = ageMs in 0..(6L * 60L * 60L * 1000L)
    val counts = selection.optJSONObject("counts")
    val hazardText = selection.optString("hazards", "").ifBlank { "No matched route advisories" }
    val altitude = selection.optNullableDouble("altitudeFt")?.let { formatAltitudeFt(it) }
    val depart = selection.optString("departureIso", "").ifBlank { null }?.let { utcShortLabel(it) }
    val detail = listOfNotNull(altitude, depart?.let { "depart $it" }).joinToString(" / ").ifBlank { "Saved route" }
    if (!isFresh) {
      return WidgetRouteBriefing(
        title = selection.optString("title", "Route Briefing").ifBlank { "Route Briefing" },
        category = "Refresh",
        detail = detail,
        concern = "Saved route retained. Open Aviation and analyze it again for current corridor weather.",
        turbulence = "--",
        icing = "--",
        flightCategory = "--",
        sigmet = "--",
        cwa = "--",
        pirep = "--",
        footer = "Route pin saved ${savedAtLabel(selection.optLong("savedAt", 0L))}. Situational awareness only.",
      )
    }
    return WidgetRouteBriefing(
      title = selection.optString("title", "Route Briefing").ifBlank { "Route Briefing" },
      category = selection.optString("category", "--").ifBlank { "--" },
      detail = detail,
      concern = selection.optString("summary", "").ifBlank { hazardText },
      turbulence = countLabel(counts, "turbulence", hazardText, "turbulence"),
      icing = countLabel(counts, "icing", hazardText, "icing"),
      flightCategory = selection.optString("flightCategory", "").ifBlank { "--" },
      sigmet = countLabel(counts, "sigmet", hazardText, "SIGMET"),
      cwa = countLabel(counts, "cwa", hazardText, "CWA"),
      pirep = countLabel(counts, "pirep", hazardText, "PIREP"),
      footer = "Analyzed ${savedAtLabel(selection.optLong("savedAt", 0L))}. Situational awareness only.",
    )
  }

  fun fetchMetarForStation(station: String): WidgetMetar? {
    val normalized = station.trim().uppercase(Locale.US)
    if (normalized.isBlank()) return null
    val url = "https://aviationweather.gov/api/data/metar?format=json&hours=2&ids=$normalized"
    val array = fetchJsonArray(url, "OMNIwx Android Widget")
    if (array.length() == 0) return null
    return metarFromJson(array.optJSONObject(0) ?: return null)
  }

  fun fetchTafText(station: String): String? {
    val normalized = station.trim().uppercase(Locale.US)
    if (normalized.isBlank()) return null
    val url = "https://aviationweather.gov/api/data/taf?format=json&hours=8&ids=$normalized"
    val array = fetchJsonArray(url, "OMNIwx Android Widget")
    val item = array.optJSONObject(0) ?: return null
    return item.optString("rawTAF", "").ifBlank { item.optString("raw_text", "").ifBlank { item.optString("raw", "") } }.ifBlank { null }
  }

  fun fetchNearestCandidateMetar(place: WidgetPlace): WidgetMetar? {
    // Last-resort airport lookup for sparse bbox responses across North
    // America, Mexico, the Caribbean, and nearby Central America.
    val candidates = listOf(
      AirportCandidate("KATL", 33.6367, -84.4281),
      AirportCandidate("KBOS", 42.3656, -71.0096),
      AirportCandidate("KDEN", 39.8617, -104.6731),
      AirportCandidate("KDFW", 32.8998, -97.0403),
      AirportCandidate("KFFZ", 33.4659, -111.7212),
      AirportCandidate("KIAH", 29.9844, -95.3414),
      AirportCandidate("KIWA", 33.3008, -111.6437),
      AirportCandidate("KJFK", 40.6413, -73.7781),
      AirportCandidate("KPHX", 33.4278, -112.0037),
      AirportCandidate("KLAS", 36.0801, -115.1522),
      AirportCandidate("KLAX", 33.9425, -118.4081),
      AirportCandidate("KMIA", 25.7959, -80.2870),
      AirportCandidate("KMSP", 44.8848, -93.2223),
      AirportCandidate("KORD", 41.9742, -87.9073),
      AirportCandidate("KSAN", 32.7338, -117.1933),
      AirportCandidate("KSEA", 47.4502, -122.3088),
      AirportCandidate("KSFO", 37.6190, -122.3750),
      AirportCandidate("KSLC", 40.7884, -111.9778),
      AirportCandidate("CYEG", 53.3097, -113.5797),
      AirportCandidate("CYHZ", 44.8808, -63.5086),
      AirportCandidate("CYOW", 45.3225, -75.6692),
      AirportCandidate("CYQB", 46.7911, -71.3933),
      AirportCandidate("CYQT", 48.3719, -89.3239),
      AirportCandidate("CYUL", 45.4706, -73.7408),
      AirportCandidate("CYVR", 49.1939, -123.1844),
      AirportCandidate("CYWG", 49.9100, -97.2399),
      AirportCandidate("CYYC", 51.1139, -114.0203),
      AirportCandidate("CYYT", 47.6186, -52.7519),
      AirportCandidate("CYYZ", 43.6777, -79.6248),
      AirportCandidate("MMGL", 20.5218, -103.3112),
      AirportCandidate("MMMX", 19.4363, -99.0721),
      AirportCandidate("MMMY", 25.7785, -100.1070),
      AirportCandidate("MMSD", 23.1518, -109.7210),
      AirportCandidate("MMTJ", 32.5411, -116.9700),
      AirportCandidate("MMUN", 21.0365, -86.8771),
      AirportCandidate("MMVR", 19.1459, -96.1873),
      AirportCandidate("MBPV", 21.7736, -72.2659),
      AirportCandidate("MDPC", 18.5674, -68.3634),
      AirportCandidate("MDSD", 18.4297, -69.6689),
      AirportCandidate("MKJP", 17.9357, -76.7875),
      AirportCandidate("MKJS", 18.5037, -77.9134),
      AirportCandidate("MUHA", 22.9892, -82.4091),
      AirportCandidate("MWCR", 19.2928, -81.3577),
      AirportCandidate("MYNN", 25.0390, -77.4662),
      AirportCandidate("TBPB", 13.0746, -59.4925),
      AirportCandidate("TFFF", 14.5910, -61.0032),
      AirportCandidate("TFFR", 16.2653, -61.5318),
      AirportCandidate("TIST", 18.3373, -64.9734),
      AirportCandidate("TISX", 17.7019, -64.7986),
      AirportCandidate("TJSJ", 18.4394, -66.0018),
      AirportCandidate("TNCA", 12.5014, -70.0152),
      AirportCandidate("TNCC", 12.1889, -68.9598),
      AirportCandidate("TNCM", 18.0409, -63.1089),
      AirportCandidate("TTPP", 10.5954, -61.3372),
      AirportCandidate("MGGT", 14.5833, -90.5275),
      AirportCandidate("MPTO", 9.0714, -79.3835),
      AirportCandidate("MROC", 9.9939, -84.2088)
    ).sortedBy { haversineMiles(place.lat, place.lon, it.lat, it.lon) }

    val ids = candidates.take(6).joinToString(",") { it.id }
    val url = "https://aviationweather.gov/api/data/metar?format=json&hours=2&ids=$ids"
    val array = fetchJsonArray(url, "OMNIwx Android Widget")
    if (array.length() == 0) return null
    val nearest = nearestMetarJson(place, array) ?: array.optJSONObject(0) ?: return null
    return metarFromJson(nearest)
  }

  fun fetchClimatology(context: Context): WidgetClimatology? {
    // Climatology widgets should mostly use app-generated caches so they do not
    // hammer NOAA/worker endpoints from the launcher. If no cache exists, fetch
    // a compact fallback from the worker.
    val place = readPlace(context) ?: return null
    val records = readTodayRecordsCache(context)
    val cached = readClimoCache(context, place)
    if (cached != null) return cached.withRecords(records)

    val url = "$OMNIWX_API_BASE/api/almanac/climo?lat=${place.lat}&lon=${place.lon}"
    val root = fetchJsonObject(url, "OMNIwx Android Widget")
    return climoFromJson(place, root)?.withRecords(records)
  }

  fun weatherIconBitmap(
    code: Int,
    isDay: Boolean? = null,
    place: WidgetPlace? = null,
  ): Bitmap {
    // RemoteViews cannot use React Native/SVG weather icons, so we draw simple
    // native bitmap equivalents that match the dark-glass widget style.
    val bitmap = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val cloudPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(241, 245, 249)
      style = Paint.Style.FILL
    }
    val accentPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = weatherIconColor(code)
      style = Paint.Style.FILL
    }
    val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = weatherIconColor(code)
      style = Paint.Style.STROKE
      strokeWidth = 7f
      strokeCap = Paint.Cap.ROUND
    }

    // The current-weather endpoint can omit isDay. More importantly, a stale
    // day flag must never leave a sun in the widget after local sunset. Use
    // the on-device solar position whenever a location is available.
    val locallyDaylight = place?.let(::isLocalDaylight)
    val night = when {
      locallyDaylight != null -> !locallyDaylight
      else -> isDay == false
    }
    when (code) {
      0 -> if (night) drawMoon(canvas, 64f, 64f, 24f, accentPaint) else drawSun(canvas, 64f, 64f, 22f, accentPaint, linePaint)
      1, 2 -> {
        if (night) drawMoon(canvas, 49f, 47f, 19f, accentPaint) else drawSun(canvas, 49f, 47f, 18f, accentPaint, linePaint)
        drawCloud(canvas, cloudPaint, 0f)
      }
      3 -> drawCloud(canvas, cloudPaint, 0f)
      45, 48 -> {
        drawCloud(canvas, cloudPaint, -7f)
        listOf(78f, 92f, 106f).forEach { y -> canvas.drawLine(25f, y, 103f, y, linePaint) }
      }
      51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82 -> {
        drawCloud(canvas, cloudPaint, -8f)
        listOf(43f, 64f, 85f).forEach { x -> canvas.drawLine(x, 79f, x - 9f, 106f, linePaint) }
      }
      71, 73, 75, 77, 85, 86 -> {
        drawCloud(canvas, cloudPaint, -8f)
        listOf(43f, 64f, 85f).forEach { x -> canvas.drawCircle(x, 98f, 5f, accentPaint) }
      }
      95, 96, 99 -> {
        drawCloud(canvas, cloudPaint, -10f)
        val bolt = android.graphics.Path().apply {
          moveTo(68f, 72f)
          lineTo(51f, 103f)
          lineTo(67f, 98f)
          lineTo(57f, 121f)
          lineTo(82f, 88f)
          lineTo(66f, 93f)
          close()
        }
        canvas.drawPath(bolt, accentPaint)
      }
      else -> {
        val halo = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.rgb(34, 211, 238)
          alpha = 70
          style = Paint.Style.FILL
        }
        canvas.drawCircle(64f, 64f, 34f, halo)
        canvas.drawCircle(64f, 64f, 21f, accentPaint)
      }
    }
    return bitmap
  }

  fun skyScoreRingBitmap(score: Int?): Bitmap {
    // Draw a reusable circular progress ring for Sky Score widgets. RemoteViews
    // can display the resulting Bitmap but cannot animate/draw this itself.
    val bitmap = Bitmap.createBitmap(184, 184, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val base = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(15, 23, 42)
      style = Paint.Style.STROKE
      strokeWidth = 15f
      strokeCap = Paint.Cap.ROUND
    }
    val glow = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(34, 211, 238)
      alpha = 62
      style = Paint.Style.STROKE
      strokeWidth = 23f
      strokeCap = Paint.Cap.ROUND
    }
    val arc = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = skyScoreColor(score ?: 0)
      style = Paint.Style.STROKE
      strokeWidth = 16f
      strokeCap = Paint.Cap.ROUND
    }
    val rect = RectF(22f, 22f, 162f, 162f)
    canvas.drawArc(rect, -90f, 360f, false, base)
    if (score != null) {
      val sweep = (score.coerceIn(0, 100) / 100f) * 360f
      canvas.drawArc(rect, -90f, sweep, false, glow)
      canvas.drawArc(rect, -90f, sweep, false, arc)
    }
    return bitmap
  }

  /**
   * Compact, factual cloud-layer instrument for the expanded Sky Score widget.
   * It draws only the low/mid/high values supplied by the canonical Space cache;
   * unknown inputs stay visibly unknown rather than being interpolated.
   */
  fun skyCloudProfileBitmap(low: String, mid: String, high: String): Bitmap {
    val bitmap = Bitmap.createBitmap(640, 72, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val labels = listOf("LOW" to low, "MID" to mid, "HIGH" to high)
    val colors = listOf(Color.rgb(56, 189, 248), Color.rgb(129, 140, 248), Color.rgb(192, 132, 252))
    val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(186, 230, 253)
      textSize = 20f
      isFakeBoldText = true
    }
    val valuePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      textSize = 21f
      textAlign = Paint.Align.RIGHT
      isFakeBoldText = true
    }
    labels.forEachIndexed { index, (label, raw) ->
      val top = 4f + index * 23f
      val value = raw.filter { it.isDigit() }.toIntOrNull()?.coerceIn(0, 100)
      canvas.drawText(label, 0f, top + 16f, labelPaint)
      val track = RectF(74f, top + 2f, 560f, top + 16f)
      canvas.drawRoundRect(track, 8f, 8f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(58, 148, 163, 184) })
      if (value != null) {
        canvas.drawRoundRect(
          RectF(track.left, track.top, track.left + track.width() * value / 100f, track.bottom),
          8f,
          8f,
          Paint(Paint.ANTI_ALIAS_FLAG).apply { color = colors[index] },
        )
        canvas.drawText("$value%", 632f, top + 17f, valuePaint)
      } else {
        canvas.drawText("--", 632f, top + 17f, valuePaint)
      }
    }
    return bitmap
  }

  fun hasSkyCloudProfile(low: String, mid: String, high: String): Boolean {
    return listOf(low, mid, high).any { it.any(Char::isDigit) }
  }

  fun fetchSpaceWeather(): WidgetSpaceWeather? = runCatching {
    val root = fetchJsonObject("$OMNIWX_API_BASE/v1/space-weather/summary", "OMNIwx Android Widget")
    if (!root.optBoolean("ok", false)) return@runCatching null
    val imf = root.optJSONObject("imf")
    val xray = root.optJSONObject("goesXray")
    WidgetSpaceWeather(
      kp = root.optDouble("kp", Double.NaN).takeIf(Double::isFinite),
      solarWindSpeed = root.optDouble("solarWindSpeed", Double.NaN).takeIf(Double::isFinite),
      bzNt = imf?.optDouble("bzGsmNt", Double.NaN)?.takeIf(Double::isFinite),
      xrayClass = xray?.optString("classLabel")?.takeIf { it.isNotBlank() },
      updatedLabel = root.optString("updatedAt").takeIf { it.isNotBlank() } ?: nowLabel(),
    )
  }.getOrNull()

  /** Draws the next few verified hourly temperatures for standard and expanded widgets. */
  fun hourlyTrendBitmap(weather: WidgetWeather?): Bitmap {
    val bitmap = Bitmap.createBitmap(640, 144, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val temperatures = weather?.hourlyTemperaturesF?.filter(Double::isFinite).orEmpty()
    val grid = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(56, 189, 248)
      alpha = 48
      strokeWidth = 1.5f
    }
    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(250, 204, 21)
      style = Paint.Style.STROKE
      strokeWidth = 5f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }
    val point = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(254, 240, 138) }
    val temperatureText = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(248, 250, 252)
      textAlign = Paint.Align.CENTER
      textSize = 20f
      isFakeBoldText = true
    }
    val hourText = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(186, 230, 253)
      textAlign = Paint.Align.CENTER
      textSize = 17f
    }
    listOf(30f, 64f, 98f).forEach { y -> canvas.drawLine(10f, y, 630f, y, grid) }
    if (temperatures.size < 2) return bitmap

    val minTemp = temperatures.minOrNull() ?: return bitmap
    val maxTemp = temperatures.maxOrNull() ?: return bitmap
    val span = (maxTemp - minTemp).takeIf { it >= 2.0 } ?: 2.0
    val path = android.graphics.Path()
    temperatures.forEachIndexed { index, value ->
      val x = 18f + (index.toFloat() / (temperatures.size - 1).toFloat()) * 604f
      val y = 100f - (((value - minTemp) / span) * 62.0).toFloat()
      if (index == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    canvas.drawPath(path, line)
    temperatures.forEachIndexed { index, value ->
      val x = 18f + (index.toFloat() / (temperatures.size - 1).toFloat()) * 604f
      val y = 100f - (((value - minTemp) / span) * 62.0).toFloat()
      canvas.drawCircle(x, y, 5.5f, point)
      canvas.drawText("${value.roundToInt()}°", x, (y - 10f).coerceAtLeast(19f), temperatureText)
    }
    temperatures.indices.forEach { index ->
      val x = 18f + (index.toFloat() / (temperatures.size - 1).toFloat()) * 604f
      canvas.drawText(hourlyLabel(weather?.hourlyTimes?.getOrNull(index), index), x, 132f, hourText)
    }
    return bitmap
  }

  private fun isLocalDaylight(place: WidgetPlace, timeMs: Long = System.currentTimeMillis()): Boolean {
    if (!place.lat.isFinite() || !place.lon.isFinite()) return true
    val julianDay = timeMs / 86_400_000.0 + 2_440_587.5
    val centuries = (julianDay - 2_451_545.0) / 36_525.0
    val meanLongitude = (280.46646 + centuries * (36_000.76983 + centuries * 0.0003032)).mod(360.0)
    val meanAnomaly = 357.52911 + centuries * (35_999.05029 - 0.0001537 * centuries)
    val equationOfCenter =
      sin(Math.toRadians(meanAnomaly)) * (1.914602 - centuries * (0.004817 + 0.000014 * centuries)) +
        sin(Math.toRadians(2 * meanAnomaly)) * (0.019993 - 0.000101 * centuries) +
        sin(Math.toRadians(3 * meanAnomaly)) * 0.000289
    val trueLongitude = meanLongitude + equationOfCenter
    val apparentLongitude = trueLongitude - 0.00569 - 0.00478 * sin(Math.toRadians(125.04 - 1934.136 * centuries))
    val obliquity = 23.0 + (26.0 + ((21.448 - centuries * (46.815 + centuries * (0.00059 - 0.001813 * centuries))) / 60.0)) / 60.0
    val correctedObliquity = obliquity + 0.00256 * cos(Math.toRadians(125.04 - 1934.136 * centuries))
    val declination = asin(sin(Math.toRadians(correctedObliquity)) * sin(Math.toRadians(apparentLongitude)))
    val sidereal = (280.46061837 + 360.98564736629 * (julianDay - 2_451_545.0)).mod(360.0)
    val hourAngle = Math.toRadians(((sidereal + place.lon - Math.toDegrees(atan2(
      cos(Math.toRadians(correctedObliquity)) * sin(Math.toRadians(apparentLongitude)),
      cos(Math.toRadians(apparentLongitude)),
    ))) + 540.0).mod(360.0) - 180.0)
    val latitude = Math.toRadians(place.lat)
    val altitude = asin(sin(latitude) * sin(declination) + cos(latitude) * cos(declination) * cos(hourAngle))
    // Include standard refraction and the solar disk, matching sunrise/sunset.
    return Math.toDegrees(altitude) > -0.833
  }

  /** Draws a NOAA six-minute prediction curve without inventing interpolation. */
  fun tideCurveBitmap(tides: WidgetTides): Bitmap {
    val bitmap = Bitmap.createBitmap(760, 168, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val points = tides.intervalPoints.take(241)
    if (points.size < 2) return bitmap

    val values = points.map { it.heightFt }
    val minValue = values.minOrNull() ?: return bitmap
    val maxValue = values.maxOrNull() ?: return bitmap
    val span = (maxValue - minValue).takeIf { it >= 0.5 } ?: 0.5
    val grid = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(56, 189, 248)
      alpha = 44
      strokeWidth = 1.5f
    }
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(14, 165, 233)
      alpha = 46
      style = Paint.Style.FILL
    }
    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(56, 189, 248)
      style = Paint.Style.STROKE
      strokeWidth = 4.5f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }
    val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(186, 230, 253)
      textSize = 18f
    }
    listOf(24f, 76f, 128f).forEach { y -> canvas.drawLine(14f, y, 746f, y, grid) }

    fun yFor(value: Double) = 132f - (((value - minValue) / span) * 104.0).toFloat()
    val curve = android.graphics.Path()
    points.forEachIndexed { index, point ->
      val x = 14f + (index.toFloat() / (points.size - 1).toFloat()) * 732f
      val y = yFor(point.heightFt)
      if (index == 0) curve.moveTo(x, y) else curve.lineTo(x, y)
    }
    val area = android.graphics.Path(curve).apply {
      lineTo(746f, 140f)
      lineTo(14f, 140f)
      close()
    }
    canvas.drawPath(area, fill)
    canvas.drawPath(curve, line)
    canvas.drawText(String.format(Locale.US, "%.1f ft", maxValue), 16f, 19f, label)
    canvas.drawText(String.format(Locale.US, "%.1f ft", minValue), 16f, 158f, label)
    return bitmap
  }

  private fun hourlyLabel(raw: String?, fallbackOffset: Int): String {
    if (raw.isNullOrBlank()) {
      // A foreground snapshot can arrive before its hourly timestamps. Keep
      // the trend readable instead of drawing null placeholders; the next
      // refresh replaces these local-hour labels with forecast-local times.
      return Calendar.getInstance().apply {
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
        add(Calendar.HOUR_OF_DAY, fallbackOffset)
      }.time.let { SimpleDateFormat("ha", Locale.US).format(it).lowercase(Locale.US) }
    }
    return runCatching {
      // Open-Meteo supplies the timestamp in the forecast location's local
      // clock. Preserve that clock so labels remain attached to their values.
      val date = SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US).parse(raw.take(16))
        ?: return@runCatching "--"
      SimpleDateFormat("ha", Locale.US).format(date).lowercase(Locale.US)
    }.getOrDefault("--")
  }

  fun climateArchBitmap(climo: WidgetClimatology?): Bitmap {
    // Compact climate arch for medium widgets: high line, low line, and the
    // normal temperature range band. The large 4x4 widget uses the richer
    // climateArchLargeBitmap() below.
    val bitmap = Bitmap.createBitmap(520, 104, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val grid = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(37, 99, 235)
      alpha = 72
      style = Paint.Style.STROKE
      strokeWidth = 1.5f
    }
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(14, 165, 233)
      alpha = 42
      style = Paint.Style.FILL
    }
    val highPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(251, 113, 133)
      style = Paint.Style.STROKE
      strokeWidth = 4.5f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }
    val lowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(96, 165, 250)
      style = Paint.Style.STROKE
      strokeWidth = 4.5f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }

    canvas.drawRoundRect(RectF(4f, 8f, 516f, 98f), 18f, 18f, grid)
    for (i in 1..3) {
      val y = 8f + (90f / 4f) * i
      canvas.drawLine(18f, y, 502f, y, grid)
    }

    val highs = climo?.monthlyHighsF?.takeIf { it.size >= 12 } ?: emptyList()
    val lows = climo?.monthlyLowsF?.takeIf { it.size >= 12 } ?: emptyList()
    val values = (highs + lows).mapNotNull { it?.takeIf { value -> value.isFinite() } }
    if (values.size < 4) return bitmap
    val min = (values.minOrNull() ?: 0.0) - 5.0
    val max = (values.maxOrNull() ?: 100.0) + 5.0
    fun x(index: Int) = 28f + (464f / 11f) * index
    fun y(value: Double): Float {
      val pct = ((value - min) / (max - min)).coerceIn(0.0, 1.0)
      return (88f - pct * 68f).toFloat()
    }

    val highPoints = mutableListOf<Pair<Float, Float>>()
    val lowPoints = mutableListOf<Pair<Float, Float>>()
    for (idx in 0 until 12) {
      val hi = highs.getOrNull(idx)
      val lo = lows.getOrNull(idx)
      if (hi != null && hi.isFinite()) {
        highPoints += x(idx) to y(hi)
      }
      if (lo != null && lo.isFinite()) {
        lowPoints += x(idx) to y(lo)
      }
    }
    val highPath = smoothClimatePath(highPoints)
    val lowPath = smoothClimatePath(lowPoints)
    val bandPath = android.graphics.Path().apply {
      highPoints.forEachIndexed { index, point ->
        if (index == 0) moveTo(point.first, point.second) else lineTo(point.first, point.second)
      }
      for (idx in 11 downTo 0) {
        val lo = lows.getOrNull(idx)
        if (lo != null && lo.isFinite()) lineTo(x(idx), y(lo))
      }
      close()
    }
    canvas.drawPath(bandPath, fill)
    canvas.drawPath(highPath, highPaint)
    canvas.drawPath(lowPath, lowPaint)
    return bitmap
  }

  fun climateArchLargeBitmap(climo: WidgetClimatology?): Bitmap {
    // Large 4x4 climate widget chart. This is deliberately drawn as a bitmap so
    // Android launchers can render it without running React Native or Skia.
    val bitmap = Bitmap.createBitmap(960, 520, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val plot = RectF(78f, 38f, 918f, 430f)
    val grid = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(71, 85, 105)
      alpha = 110
      style = Paint.Style.STROKE
      strokeWidth = 2f
    }
    val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(203, 213, 225)
      textSize = 25f
      typeface = android.graphics.Typeface.create(android.graphics.Typeface.DEFAULT, android.graphics.Typeface.BOLD)
    }
    val mutedText = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(148, 163, 184)
      textSize = 21f
      typeface = android.graphics.Typeface.create(android.graphics.Typeface.DEFAULT, android.graphics.Typeface.BOLD)
    }
    val bandPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(226, 232, 240)
      alpha = 115
      style = Paint.Style.FILL
    }
    val normalHighPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(203, 213, 225)
      alpha = 132
      style = Paint.Style.STROKE
      strokeWidth = 3f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }
    val normalLowPaint = Paint(normalHighPaint).apply { alpha = 102 }
    val priorHighPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(251, 113, 133)
      style = Paint.Style.STROKE
      strokeWidth = 5f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }
    val priorLowPaint = Paint(priorHighPaint).apply { color = Color.rgb(96, 165, 250) }
    val todayPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(125, 211, 252)
      alpha = 185
      style = Paint.Style.STROKE
      strokeWidth = 3f
    }
    val todayDot = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(125, 211, 252)
      style = Paint.Style.FILL
    }

    canvas.drawRoundRect(RectF(8f, 8f, 952f, 512f), 30f, 30f, grid)
    val highs = climo?.monthlyHighsF?.takeIf { it.size >= 12 } ?: emptyList()
    val lows = climo?.monthlyLowsF?.takeIf { it.size >= 12 } ?: emptyList()
    val priorHighs = climo?.lastYearHighsF.orEmpty()
    val priorLows = climo?.lastYearLowsF.orEmpty()
    val values = (highs + lows + priorHighs + priorLows).mapNotNull { it?.takeIf { value -> value.isFinite() } }
    if (values.size < 4) {
      canvas.drawText("Open OMNIwx to load climate normals", 84f, 250f, text)
      return bitmap
    }

    val minValue = ((values.minOrNull() ?: 0.0) - 8.0).coerceAtMost(20.0)
    val maxValue = ((values.maxOrNull() ?: 100.0) + 8.0).coerceAtLeast(100.0)
    fun xForDoy(dayOfYear: Int) = plot.left + ((dayOfYear.coerceIn(1, 365) - 1f) / 364f) * plot.width()
    fun y(value: Double): Float {
      val pct = ((value - minValue) / (maxValue - minValue)).coerceIn(0.0, 1.0)
      return (plot.bottom - pct * plot.height()).toFloat()
    }

    val gridValues = listOf(maxValue, (maxValue + minValue) / 2.0, minValue)
    gridValues.forEach { value ->
      val yy = y(value)
      canvas.drawLine(plot.left, yy, plot.right, yy, grid)
      canvas.drawText(value.roundToInt().toString(), 28f, yy + 8f, mutedText)
    }

    val monthMidpoints = intArrayOf(15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349)
    fun normalAt(monthly: List<Double?>, dayOfYear: Int): Double? {
      if (monthly.size < 12) return null
      val before = monthMidpoints.indexOfLast { it <= dayOfYear }
      val leftIndex = if (before < 0) 11 else before
      val rightIndex = (leftIndex + 1) % 12
      val leftDay = if (leftIndex == 11 && before < 0) monthMidpoints[11] - 365 else monthMidpoints[leftIndex]
      val rightDay = if (rightIndex == 0) monthMidpoints[0] + 365 else monthMidpoints[rightIndex]
      // January is bracketed by the prior December anchor (-16) and the
      // current January anchor (15); December is bracketed by 349 and 380.
      val adjustedDay = dayOfYear
      val left = monthly[leftIndex]?.takeIf(Double::isFinite) ?: return null
      val right = monthly[rightIndex]?.takeIf(Double::isFinite) ?: return null
      return left + (right - left) * ((adjustedDay - leftDay).toDouble() / (rightDay - leftDay).toDouble())
    }
    fun normalPath(monthly: List<Double?>): android.graphics.Path {
      val path = android.graphics.Path()
      var open = false
      for (dayOfYear in 1..365) {
        val value = normalAt(monthly, dayOfYear)
        if (value == null) {
          open = false
        } else if (open) {
          path.lineTo(xForDoy(dayOfYear), y(value))
        } else {
          path.moveTo(xForDoy(dayOfYear), y(value))
          open = true
        }
      }
      return path
    }
    fun observedPath(series: List<Double?>): android.graphics.Path {
      val path = android.graphics.Path()
      var open = false
      series.take(365).forEachIndexed { index, value ->
        val usable = value?.takeIf(Double::isFinite)
        if (usable == null) {
          open = false
        } else if (open) {
          path.lineTo(xForDoy(index + 1), y(usable))
        } else {
          path.moveTo(xForDoy(index + 1), y(usable))
          open = true
        }
      }
      return path
    }
    val highPath = normalPath(highs)
    val lowPath = normalPath(lows)
    val bandPath = android.graphics.Path().apply {
      for (dayOfYear in 1..365) {
        normalAt(highs, dayOfYear)?.let { value ->
          if (dayOfYear == 1) moveTo(xForDoy(dayOfYear), y(value)) else lineTo(xForDoy(dayOfYear), y(value))
        }
      }
      for (dayOfYear in 365 downTo 1) {
        normalAt(lows, dayOfYear)?.let { value -> lineTo(xForDoy(dayOfYear), y(value)) }
      }
      close()
    }
    canvas.drawPath(bandPath, bandPaint)
    canvas.drawPath(highPath, normalHighPaint)
    canvas.drawPath(lowPath, normalLowPaint)
    if (priorHighs.size >= 30 && priorLows.size >= 30) {
      canvas.drawPath(observedPath(priorHighs), priorHighPaint)
      canvas.drawPath(observedPath(priorLows), priorLowPaint)
    }

    val monthLabels = listOf("J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D")
    monthLabels.forEachIndexed { idx, label ->
      canvas.drawText(label, xForDoy(intArrayOf(1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335)[idx]) - 7f, 480f, mutedText)
    }

    val cal = Calendar.getInstance()
    val todayX = xForDoy(cal.get(Calendar.DAY_OF_YEAR).coerceAtMost(365))
    canvas.drawLine(todayX, plot.top, todayX, plot.bottom, todayPaint)
    canvas.drawCircle(todayX, plot.top + 28f, 10f, todayDot)
    // December's marker sits next to the right plot edge. Align its label
    // inward so launchers never crop it to a lone "T".
    val todayLabelOnLeft = todayX + text.measureText("Today") + 18f > plot.right
    text.textAlign = if (todayLabelOnLeft) Paint.Align.RIGHT else Paint.Align.LEFT
    canvas.drawText("Today", if (todayLabelOnLeft) todayX - 14f else todayX + 14f, plot.top + 36f, text)
    text.textAlign = Paint.Align.LEFT
    return bitmap
  }

  fun climateVarianceLabel(climo: WidgetClimatology?): String {
    // A quick human label for climate volatility: Minneapolis-like climates show
    // a bigger spread than maritime or low-variance coastal locations.
    val highs = climo?.monthlyHighsF.orEmpty().mapNotNull { it?.takeIf { value -> value.isFinite() } }
    val lows = climo?.monthlyLowsF.orEmpty().mapNotNull { it?.takeIf { value -> value.isFinite() } }
    if (highs.isEmpty() || lows.isEmpty()) return "Seasonal range --"
    val winterLow = lows.minOrNull() ?: return "Seasonal range --"
    val summerHigh = highs.maxOrNull() ?: return "Seasonal range --"
    return "Seasonal spread ${(summerHigh - winterLow).roundToInt()}°"
  }

  fun radarSnapshotBitmap(
    context: Context,
    place: WidgetPlace?,
    weather: WidgetWeather?,
    allowNetwork: Boolean = true,
  ): Bitmap {
    if (OmniwxWidgetExecutor.isCancellationRequested()) {
      return place?.let { cachedRadarSnapshotBitmap(context, radarSnapshotKey(it)) } ?: radarPendingBitmap()
    }
    if (place != null) {
      val key = radarSnapshotKey(place)
      val now = System.currentTimeMillis()
      val manualRefreshAt = widgetPrefs(context).getLong(MANUAL_REFRESH_REQUESTED_AT_MS, 0L)
      radarSnapshotCache
        ?.takeIf {
          it.key == key &&
            it.savedAtMs >= manualRefreshAt &&
            now - it.savedAtMs in 0..WIDGET_RADAR_CACHE_TTL_MS &&
            !it.bitmap.isRecycled
        }
        ?.let { return it.bitmap }

      cachedRadarSnapshotBitmap(context, key, manualRefreshAt)?.let { cached ->
        radarSnapshotCache = CachedRadarSnapshot(key, now, cached)
        return cached
      }

      if (!allowNetwork) return radarPendingBitmap()

      fetchRadarTileComposite(place, weather)?.let { live ->
        radarSnapshotCache = CachedRadarSnapshot(key, now, live)
        saveRadarSnapshotBitmap(context, key, live)
        return live
      }
    }

    return if (allowNetwork) radarUnavailableBitmap() else radarPendingBitmap()
  }

  private fun radarSnapshotKey(place: WidgetPlace) =
    "v2-${String.format(Locale.US, "%.2f", place.lat)},${String.format(Locale.US, "%.2f", place.lon)}"

  private fun radarSnapshotFile(context: Context, key: String): File {
    val safeKey = key.replace(Regex("[^A-Za-z0-9._-]"), "_")
    // Launcher widgets need their last valid snapshot after a process restart
    // or cache eviction. Keep it outside cacheDir, but out of device backups.
    return File(File(context.noBackupFilesDir, "omniwx-widget-radar"), "$safeKey.png")
  }

  private fun cachedRadarSnapshotBitmap(context: Context, key: String, minSavedAtMs: Long = 0L): Bitmap? {
    val file = radarSnapshotFile(context, key)
    if (
      !file.isFile ||
        file.lastModified() < minSavedAtMs ||
        System.currentTimeMillis() - file.lastModified() !in 0..WIDGET_RADAR_DISK_CACHE_TTL_MS
    ) {
      return null
    }
    return BitmapFactory.decodeFile(file.absolutePath)?.takeIf { !it.isRecycled }
  }

  private fun saveRadarSnapshotBitmap(context: Context, key: String, bitmap: Bitmap) {
    runCatching {
      val target = radarSnapshotFile(context, key)
      target.parentFile?.mkdirs()
      val temporary = File(target.parentFile, "${target.name}.tmp")
      FileOutputStream(temporary).use { output -> bitmap.compress(Bitmap.CompressFormat.PNG, 100, output) }
      if (!temporary.renameTo(target)) {
        temporary.delete()
      }
    }
  }

  private fun radarUnavailableBitmap(): Bitmap {
    return radarStatusBitmap("Radar reconnecting", "Refresh or open Maps")
  }

  private fun radarPendingBitmap(): Bitmap {
    return radarStatusBitmap("Radar updating", "Using the latest available view")
  }

  private fun radarStatusBitmap(titleLabel: String, detailLabel: String): Bitmap {
    val bitmap = Bitmap.createBitmap(WIDGET_RADAR_BITMAP_WIDTH, WIDGET_RADAR_BITMAP_HEIGHT, Bitmap.Config.RGB_565)
    val canvas = Canvas(bitmap).apply { scale(WIDGET_RADAR_BITMAP_WIDTH / 720f, WIDGET_RADAR_BITMAP_HEIGHT / 360f) }
    canvas.drawColor(Color.rgb(4, 15, 31))
    val grid = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(56, 189, 248)
      alpha = 18
      strokeWidth = 2f
    }
    for (x in 0..720 step 72) canvas.drawLine(x.toFloat(), 0f, x.toFloat(), 360f, grid)
    for (y in 0..360 step 60) canvas.drawLine(0f, y.toFloat(), 720f, y.toFloat(), grid)
    val title = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(226, 245, 255)
      textSize = 22f
      typeface = android.graphics.Typeface.DEFAULT_BOLD
      textAlign = Paint.Align.CENTER
    }
    val detail = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(125, 211, 252)
      textSize = 15f
      textAlign = Paint.Align.CENTER
    }
    // Keep the fallback inside the center-safe area because the launcher may crop
    // this shared bitmap differently for 4x2, 4x3, and 4x4 widget sizes.
    canvas.drawText(titleLabel, 360f, 170f, title)
    canvas.drawText(detailLabel, 360f, 200f, detail)
    return bitmap
  }

  private fun smoothClimatePath(points: List<Pair<Float, Float>>): android.graphics.Path {
    val path = android.graphics.Path()
    if (points.isEmpty()) return path
    path.moveTo(points.first().first, points.first().second)
    if (points.size == 1) return path
    for (index in 1 until points.lastIndex) {
      val previous = points[index - 1]
      val current = points[index]
      val midpointX = (previous.first + current.first) / 2f
      val midpointY = (previous.second + current.second) / 2f
      path.quadTo(previous.first, previous.second, midpointX, midpointY)
    }
    val penultimate = points[points.lastIndex - 1]
    val last = points.last()
    path.quadTo(penultimate.first, penultimate.second, last.first, last.second)
    return path
  }

  private fun fetchRadarTileComposite(place: WidgetPlace, weather: WidgetWeather?): Bitmap? {
    // Native mini-map renderer for the current+radar widget. Keep this tiny:
    // one RainViewer frame and only the three horizontal tiles needed for this
    // landscape bitmap. The center radar tile is acquired first, before the
    // optional basemap, so a slow basemap can never hide live precipitation.
    return runCatching {
      val bitmap = Bitmap.createBitmap(WIDGET_RADAR_BITMAP_WIDTH, WIDGET_RADAR_BITMAP_HEIGHT, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap).apply { scale(WIDGET_RADAR_BITMAP_WIDTH / 720f, WIDGET_RADAR_BITMAP_HEIGHT / 360f) }
      val background = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(5, 17, 36)
        style = Paint.Style.FILL
      }
      canvas.drawRect(0f, 0f, 720f, 360f, background)

      val zoom = 7
      val frame = latestRainViewerFrame() ?: return@runCatching null
      val center = lonLatToTilePoint(place.lon, place.lat, zoom)
      val centerTileX = floor(center.x).toInt()
      val centerTileY = floor(center.y).toInt()
      val tileMax = 1 shl zoom

      val centerWrappedX = ((centerTileX % tileMax) + tileMax) % tileMax
      val centerRadarTile = fetchRadarTile(frame, zoom, centerWrappedX, centerTileY) ?: return@runCatching null

      val grid = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(56, 189, 248)
        alpha = 18
        strokeWidth = 2f
      }
      for (x in 0..720 step 72) canvas.drawLine(x.toFloat(), 0f, x.toFloat(), 360f, grid)
      for (y in 0..360 step 60) canvas.drawLine(0f, y.toFloat(), 720f, y.toFloat(), grid)

      val radarPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
        alpha = 225
      }
      // The radar tile is transparent, so the single matching MapTiler tile
      // gives geographic context without adding a multi-tile network fan-out.
      radarBasemapTile(zoom, centerWrappedX, centerTileY)?.let { basemap ->
        canvas.drawBitmap(basemap, null, RectF(0f, 0f, 720f, 360f), Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
      }
      // One centered radar tile keeps launcher refreshes bounded and remains
      // geographically centered on the saved location.
      canvas.drawBitmap(centerRadarTile, null, RectF(0f, 0f, 720f, 360f), radarPaint)

      val marker = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(125, 211, 252)
        style = Paint.Style.FILL
      }
      canvas.drawCircle(360f, 180f, 12f, marker)
      val markerStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        alpha = 220
        style = Paint.Style.STROKE
        strokeWidth = 4f
      }
      canvas.drawCircle(360f, 180f, 13f, markerStroke)

      val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(226, 245, 255)
        alpha = 190
        textSize = 19f
        typeface = android.graphics.Typeface.DEFAULT_BOLD
        setShadowLayer(5f, 0f, 2f, Color.rgb(2, 6, 23))
      }
      canvas.drawText(place.name.take(22), 390f, 188f, text)
      text.textSize = 16f
      text.alpha = 130
      canvas.drawText("Live radar", 28f, 330f, text)

      drawRadarChip(canvas, 24f, 24f, radarStatusLabel(weather), accent = true)
      drawRadarChip(canvas, 556f, 24f, radarAgeLabel(frame.timestamp), accent = false)
      bitmap
    }.getOrNull()
  }

  // A foreground weather snapshot always includes its source coordinates.
  // Use it as a recovery path when a launcher refresh races the active-place
  // update, so a newly added or resized widget can still hydrate itself.
  private fun readCachedWeatherPlace(context: Context): WidgetPlace? {
    val raw = OmniwxWidgetStateStore.readString(context, LAST_WEATHER_JSON)
      ?: widgetPrefs(context).getString(LAST_WEATHER_JSON, null)
      ?: return null
    return runCatching {
      val root = JSONObject(raw)
      val savedAtMs = root.optLong("savedAtMs", 0L)
      if (savedAtMs > 0L && System.currentTimeMillis() - savedAtMs > 30L * 24L * 60L * 60L * 1000L) {
        return@runCatching null
      }
      root.optJSONObject("place")?.let { placeFromJson(it) }
    }.getOrNull()
  }

  fun saveActivePlace(context: Context, place: WidgetPlace, source: String = "app") {
    val payload = JSONObject()
      .put("name", place.name)
      .put("lat", place.lat)
      .put("lon", place.lon)
      .put("source", source)
      .put("savedAtMs", System.currentTimeMillis())
    widgetPrefs(context)
      .edit()
      .putString(ACTIVE_PLACE_JSON, payload.toString())
      .apply()
    OmniwxWidgetStateStore.writeString(context, ACTIVE_PLACE_JSON, payload.toString())
  }

  fun saveTideStation(context: Context, id: String, name: String, enabled: Boolean) {
    val payload = JSONObject()
      .put("id", id.trim())
      .put("name", name.trim().ifBlank { "Selected tide station" })
      .put("enabled", enabled)
      .put("savedAtMs", System.currentTimeMillis())
    widgetPrefs(context).edit().putString(ACTIVE_TIDE_STATION_JSON, payload.toString()).apply()
    OmniwxWidgetStateStore.writeString(context, ACTIVE_TIDE_STATION_JSON, payload.toString())
    tideCache = null
  }

  fun saveAviationAirportTarget(
    context: Context,
    station: String,
    name: String,
    lat: Double,
    lon: Double,
    savedAtMs: Long?,
  ) {
    val payload = JSONObject()
      .put("station", station.trim().uppercase(Locale.US))
      .put("name", name.trim().ifBlank { station.trim().uppercase(Locale.US) })
      .put("savedAt", savedAtMs ?: System.currentTimeMillis())
    if (lat.isFinite()) payload.put("lat", lat)
    if (lon.isFinite()) payload.put("lon", lon)
    saveWidgetTarget(context, ACTIVE_AVIATION_AIRPORT_JSON, payload)
  }

  fun saveAviationRouteTarget(
    context: Context,
    title: String,
    category: String,
    summary: String,
    hazards: String,
    altitudeFt: Double,
    departureIso: String?,
    flightCategory: String?,
    turbulence: Int,
    icing: Int,
    sigmet: Int,
    cwa: Int,
    pirep: Int,
    savedAtMs: Long?,
  ) {
    val payload = JSONObject()
      .put("title", title.trim().ifBlank { "Route Briefing" })
      .put("category", category.trim().ifBlank { "--" })
      .put("summary", summary.trim().ifBlank { "Saved route" })
      .put("hazards", hazards.trim().ifBlank { "No matched route advisories" })
      .put("savedAt", savedAtMs ?: System.currentTimeMillis())
      .put("counts", JSONObject()
        .put("turbulence", turbulence.coerceAtLeast(0))
        .put("icing", icing.coerceAtLeast(0))
        .put("sigmet", sigmet.coerceAtLeast(0))
        .put("cwa", cwa.coerceAtLeast(0))
        .put("pirep", pirep.coerceAtLeast(0)))
    if (altitudeFt.isFinite()) payload.put("altitudeFt", altitudeFt)
    departureIso?.trim()?.takeIf { it.isNotBlank() }?.let { payload.put("departureIso", it) }
    flightCategory?.trim()?.takeIf { it.isNotBlank() }?.let { payload.put("flightCategory", it) }
    saveWidgetTarget(context, ACTIVE_AVIATION_ROUTE_JSON, payload)
  }

  fun fetchTides(context: Context): WidgetTides? {
    val station = readTideStation(context) ?: return null
    if (!station.enabled || station.id.isBlank()) return null
    val now = System.currentTimeMillis()
    tideCache?.takeIf { now - it.first in 0..(30L * 60L * 1000L) }?.let { return it.second }

    val calendar = Calendar.getInstance()
    val begin = SimpleDateFormat("yyyyMMdd", Locale.US).format(calendar.time)
    calendar.add(Calendar.DAY_OF_YEAR, 1)
    val end = SimpleDateFormat("yyyyMMdd", Locale.US).format(calendar.time)
    val baseUrl = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter" +
      "?product=predictions&application=OMNIWX&begin_date=$begin&end_date=$end" +
      "&datum=MLLW&station=${Uri.encode(station.id)}&time_zone=lst_ldt&units=english&format=json"
    val root = fetchJsonObject("$baseUrl&interval=hilo", "OMNIwx Android Widget")
    val events = root.optJSONArray("predictions")?.let { predictions ->
      (0 until predictions.length()).mapNotNull { index ->
        predictions.optJSONObject(index)?.let { item ->
          val time = item.optString("t", "").trim()
          val type = item.optString("type", "").trim().uppercase(Locale.US)
          val height = item.optDouble("v", Double.NaN)
          if (time.isBlank() || !height.isFinite() || (type != "H" && type != "L")) null
          else WidgetTideEvent(time, type, height)
        }
      }
    }.orEmpty()
    // This endpoint can be unavailable for individual stations even while
    // high/low predictions work. Keep the event-only widget useful in that
    // case instead of substituting a visually plausible but false curve.
    val intervalPoints = runCatching {
      val intervalRoot = fetchJsonObject("$baseUrl&interval=6", "OMNIwx Android Widget")
      intervalRoot.optJSONArray("predictions")?.let { predictions ->
        (0 until predictions.length()).mapNotNull { index ->
          predictions.optJSONObject(index)?.let { item ->
            val time = item.optString("t", "").trim()
            val height = item.optDouble("v", Double.NaN)
            if (time.isBlank() || !height.isFinite()) null else WidgetTidePoint(time, height)
          }
        }
      }.orEmpty()
    }.getOrDefault(emptyList())
    return WidgetTides(station, events, intervalPoints).also { tideCache = now to it }
  }

  private fun readTideStation(context: Context): WidgetTideStation? {
    val raw = OmniwxWidgetStateStore.readString(context, ACTIVE_TIDE_STATION_JSON)
      ?: widgetPrefs(context).getString(ACTIVE_TIDE_STATION_JSON, null)
      ?: return null
    return runCatching {
      val root = JSONObject(raw)
      val id = root.optString("id", "").trim()
      if (id.isBlank()) return@runCatching null
      WidgetTideStation(
        id = id,
        name = root.optString("name", "Selected tide station").trim().ifBlank { "Selected tide station" },
        enabled = root.optBoolean("enabled", true),
      )
    }.getOrNull()
  }

  private fun latestRainViewerFrame(): WidgetRadarFrame? {
    if (OmniwxWidgetExecutor.isCancellationRequested()) return null
    return runCatching {
      // The worker is the preferred widget boundary: it can serve a cached
      // frame when the launcher process cannot reach RainViewer directly.
      val root = fetchJsonObject(
        "$OMNIWX_API_BASE/v1/radar/rainviewer/frames?includeNowcast=0&maxFrames=1",
        "OMNIwx Android Widget",
      )
      val frames = root.optJSONArray("frames") ?: return@runCatching null
      frames.optJSONObject(frames.length() - 1)?.let { frame ->
        frame.optLong("time", 0L).takeIf { it > 0L }?.let { timestamp ->
          WidgetRadarFrame(timestamp, frame.optString("path", "").takeIf { it.isNotBlank() })
        }
      }
    }.getOrNull() ?: runCatching {
      // A direct public index is only a recovery path when the worker itself
      // is unavailable. It must never be the launcher widget's sole source.
      val root = fetchJsonObject("https://api.rainviewer.com/public/weather-maps.json", "OMNIwx Android Widget")
      val frames = root.optJSONObject("radar")?.optJSONArray("past") ?: return@runCatching null
      frames.optJSONObject(frames.length() - 1)?.let { frame ->
        frame.optLong("time", 0L).takeIf { it > 0L }?.let { timestamp ->
          WidgetRadarFrame(timestamp, frame.optString("path", "").takeIf { it.isNotBlank() })
        }
      }
    }.getOrNull()
  }

  private fun fetchRadarTile(frame: WidgetRadarFrame, zoom: Int, tileX: Int, tileY: Int): Bitmap? {
    // Preserve the provider frame path. Without it, timestamp-only fallback
    // can resolve to a retired RainViewer frame and leave the widget stuck on
    // "Radar reconnecting" even when the timeline response was valid.
    val query = buildString {
      append("ts=${frame.timestamp}&size=512&color=2&smooth=1&snow=1")
      frame.path?.takeIf { Regex("^/v2/radar/[A-Za-z0-9_-]+$").matches(it) }?.let { path ->
        append("&path=${Uri.encode(path)}")
      }
    }
    val workerUrl = "$OMNIWX_API_BASE/v1/radar/rainviewer/tiles/$zoom/$tileX/$tileY.png?$query"
    fetchBitmap(workerUrl, timeoutMs = 5000)?.let { return it }

    val path = frame.path?.takeIf { Regex("^/v2/radar/[A-Za-z0-9_-]+$").matches(it) }
    if (path != null) {
      val directUrl = "https://tilecache.rainviewer.com$path/512/$zoom/$tileX/$tileY/2/1_1.png"
      fetchBitmap(directUrl, timeoutMs = 3500)?.let { return it }
    }
    return null
  }

  private fun radarAgeLabel(timestamp: Long): String {
    if (timestamp <= 0L) return "Radar --"
    val ageMinutes = ((System.currentTimeMillis() / 1000L - timestamp) / 60L).coerceAtLeast(0L)
    return when {
      ageMinutes < 2L -> "Radar now"
      ageMinutes < 90L -> "${ageMinutes}m old"
      else -> "Radar latest"
    }
  }

  private fun drawRadarWidgetOverlays(canvas: Canvas, placeName: String, weather: WidgetWeather?, hasLiveTiles: Boolean) {
    val width = 720f
    val height = 360f
    val cx = width / 2f
    val cy = height / 2f

    val vignette = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(55, 2, 6, 23)
      style = Paint.Style.FILL
    }
    canvas.drawRoundRect(RectF(0f, 0f, width, height), 24f, 24f, vignette)

    val cross = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(125, 211, 252)
      alpha = 42
      strokeWidth = 2f
    }
    canvas.drawLine(cx, 24f, cx, height - 24f, cross)
    canvas.drawLine(24f, cy, width - 24f, cy, cross)

    val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(226, 245, 255)
      alpha = if (hasLiveTiles) 180 else 132
      textSize = 19f
      typeface = android.graphics.Typeface.DEFAULT_BOLD
      setShadowLayer(5f, 0f, 2f, Color.rgb(2, 6, 23))
    }
    canvas.drawText(placeName.take(22), cx + 30f, cy + 8f, label)
    label.textSize = 16f
    label.alpha = 104
    canvas.drawText("Local radar", 28f, height - 30f, label)

    val pulse = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(56, 189, 248)
      alpha = 58
      style = Paint.Style.FILL
    }
    canvas.drawCircle(cx, cy, 29f, pulse)
    pulse.alpha = 96
    canvas.drawCircle(cx, cy, 20f, pulse)
    val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(125, 211, 252)
      style = Paint.Style.FILL
    }
    canvas.drawCircle(cx, cy, 12f, dot)
    val dotStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      alpha = 220
      style = Paint.Style.STROKE
      strokeWidth = 4f
    }
    canvas.drawCircle(cx, cy, 13f, dotStroke)

    drawRadarChip(canvas, 24f, 24f, radarStatusLabel(weather), accent = true)
    drawRadarChip(canvas, width - 164f, 24f, "Radar ${weather?.updatedLabel ?: "--"}", accent = false)
  }

  private fun drawRadarChip(canvas: Canvas, left: Float, top: Float, text: String, accent: Boolean) {
    val chip = RectF(left, top, left + if (accent) 210f else 140f, top + 38f)
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = if (accent) Color.argb(178, 8, 47, 73) else Color.argb(150, 15, 23, 42)
      style = Paint.Style.FILL
    }
    val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = if (accent) Color.rgb(34, 211, 238) else Color.rgb(148, 163, 184)
      alpha = if (accent) 118 else 72
      style = Paint.Style.STROKE
      strokeWidth = 1.5f
    }
    canvas.drawRoundRect(chip, 19f, 19f, fill)
    canvas.drawRoundRect(chip, 19f, 19f, stroke)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      alpha = 232
      textSize = 18f
      typeface = android.graphics.Typeface.DEFAULT_BOLD
    }
    canvas.drawText(text.take(if (accent) 22 else 15), left + 16f, top + 25f, paint)
  }

  private fun radarStatusLabel(weather: WidgetWeather?): String {
    val code = weather?.weatherCode ?: return "Radar loading"
    return when (code) {
      51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82 -> "Rain signal nearby"
      71, 73, 75, 77, 85, 86 -> "Snow signal nearby"
      95, 96, 99 -> "Storms possible"
      else -> "No precip nearby"
    }
  }

  private fun radarBasemapTile(zoom: Int, tileX: Int, tileY: Int): Bitmap? {
    val cacheKey = "$zoom/$tileX/$tileY"
    val now = System.currentTimeMillis()
    synchronized(radarBasemapTileCache) {
      radarBasemapTileCache[cacheKey]
        ?.takeIf { now - it.savedAtMs in 0..WIDGET_RADAR_BASEMAP_CACHE_TTL_MS && !it.bitmap.isRecycled }
        ?.let { return it.bitmap }
    }

    val apiKey = BuildConfig.MAPTILER_API_KEY.trim()
    if (apiKey.isBlank()) return null

    // MapTiler's standard 256px raster tile uses the same Web Mercator
    // coordinates as RainViewer. Drawing it into the 512px footprint keeps
    // both layers registered without ever accepting an HTML/provider error as
    // a bitmap.
    val encodedKey = Uri.encode(apiKey)
    val tile = fetchBitmap("$MAPTILER_DARK_RASTER_TEMPLATE/$zoom/$tileX/$tileY.png?key=$encodedKey") ?: return null
    synchronized(radarBasemapTileCache) {
      radarBasemapTileCache[cacheKey] = CachedRadarBasemapTile(now, tile)
      radarBasemapTileCache.entries
        .filter { (_, cached) -> now - cached.savedAtMs > WIDGET_RADAR_BASEMAP_CACHE_TTL_MS }
        .forEach { (key, cached) ->
          radarBasemapTileCache.remove(key)
          if (!cached.bitmap.isRecycled) cached.bitmap.recycle()
        }
    }
    return tile
  }

  private fun fetchBitmap(url: String, timeoutMs: Int = 2500): Bitmap? {
    if (OmniwxWidgetExecutor.isCancellationRequested()) return null
    var connection: HttpURLConnection? = null
    return try {
      connection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = timeoutMs
        readTimeout = timeoutMs
        requestMethod = "GET"
        setRequestProperty("User-Agent", "OMNIwx Android Widget")
        setRequestProperty("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8")
        instanceFollowRedirects = true
      }
      if (connection.responseCode !in 200..299) return null
      connection.inputStream.use { stream ->
        if (OmniwxWidgetExecutor.isCancellationRequested()) null else BitmapFactory.decodeStream(stream)
      }
    } catch (_: Exception) {
      null
    } finally {
      connection?.disconnect()
    }
  }

  private fun lonLatToTilePoint(lon: Double, lat: Double, zoom: Int): TilePoint {
    val latRad = Math.toRadians(lat.coerceIn(-85.05112878, 85.05112878))
    val scale = (1 shl zoom).toDouble()
    val x = ((lon + 180.0) / 360.0) * scale
    val y = (1.0 - kotlin.math.ln(kotlin.math.tan(latRad) + 1.0 / kotlin.math.cos(latRad)) / Math.PI) / 2.0 * scale
    return TilePoint(x, y)
  }

  private fun nearestMetarJson(place: WidgetPlace, array: JSONArray): JSONObject? {
    var best: JSONObject? = null
    var bestDistance = Double.POSITIVE_INFINITY
    for (idx in 0 until array.length()) {
      val item = array.optJSONObject(idx) ?: continue
      val lat = item.optDouble("lat", Double.NaN)
      val lon = item.optDouble("lon", Double.NaN)
      if (!lat.isFinite() || !lon.isFinite()) continue
      val distance = haversineMiles(place.lat, place.lon, lat, lon)
      if (distance < bestDistance) {
        best = item
        bestDistance = distance
      }
    }
    return best
  }

  private fun metarFromJson(json: JSONObject): WidgetMetar {
    val raw = json.optString("rawOb", "").ifBlank { json.optString("rawText", "") }
    val station = json.optString("icaoId", "").ifBlank { "Nearest METAR" }
    val stationName = json.optString("name", "")
      .ifBlank { json.optString("site", "") }
      .ifBlank { json.optString("reportingStation", "") }
    val category = json.optString("fltCat", "").ifBlank { json.optString("flightCategory", "").ifBlank { "--" } }
    val wspd = json.optDouble("wspd", Double.NaN)
    val wgst = json.optDouble("wgst", Double.NaN)
    val wdir = json.optDouble("wdir", Double.NaN)
    val vis = json.optString("visib", "").ifBlank { "--" }
    val wind = if (wspd.isFinite()) {
      "${windDirectionLabel(wdir)} ${wspd.roundToInt()}${if (wgst.isFinite()) "G${wgst.roundToInt()}" else ""} kt"
    } else {
      "--"
    }
    return WidgetMetar(
      station = station,
      stationName = stationName,
      category = category,
      wind = wind,
      visibility = "$vis sm",
      ceiling = ceilingLabel(json.optJSONArray("clouds")),
      altimeter = altimeterLabel(json),
      hazards = hazardSummary(raw),
      updatedLabel = nowLabel(),
    )
  }

  private fun altimeterLabel(json: JSONObject): String {
    val value = json.optDouble("altim", Double.NaN).takeIf { it.isFinite() }
      ?: json.optDouble("altimeter", Double.NaN).takeIf { it.isFinite() }
      ?: json.optDouble("altimeter_hpa", Double.NaN).takeIf { it.isFinite() }
      ?: json.optDouble("altimeter_in_hg", Double.NaN).takeIf { it.isFinite() }
      ?: return "--"
    return if (value > 100) "${value.roundToInt()} hPa" else String.format(Locale.US, "%.2f inHg", value)
  }

  private fun airportStatusTitle(category: String, hazards: String): String {
    val cat = category.uppercase(Locale.US)
    return when {
      cat == "VFR" && !hazards.startsWith("Hazards") -> "Favorable"
      cat == "MVFR" -> "Marginal"
      cat == "IFR" || cat == "LIFR" -> "Instrument conditions"
      hazards.startsWith("Hazards") -> "Watch hazards"
      else -> "Airport weather"
    }
  }

  private fun airportStatusSummary(metar: WidgetMetar): String {
    val cat = metar.category.ifBlank { "category unavailable" }
    if (metar.hazards.startsWith("Hazards")) return "${metar.hazards}. Check official briefing."
    return "Current METAR is $cat with no obvious station-level concern."
  }

  private fun tafTrendLabel(raw: String?): String {
    val text = raw?.uppercase(Locale.US) ?: return "TAF --"
    return when {
      text.contains("LIFR") -> "TAF LIFR possible"
      text.contains("IFR") || Regex("""\bOVC00|BKN00|VV00""").containsMatchIn(text) -> "TAF IFR possible"
      text.contains("TS") || text.contains("CB") -> "TAF storms possible"
      text.contains("TEMPO") -> "TAF has TEMPO"
      text.contains("BECMG") -> "TAF changing"
      text.isNotBlank() -> "TAF available"
      else -> "TAF --"
    }
  }

  private fun hazardSummary(raw: String): String {
    val text = raw.uppercase(Locale.US)
    val hazards = mutableListOf<String>()
    if (Regex("""\bTS|VCTS|CB\b""").containsMatchIn(text)) hazards.add("Thunderstorms")
    if (text.contains("LLWS") || Regex("""\bWS\d{3}/""").containsMatchIn(text)) hazards.add("LLWS")
    if (text.contains("FZRA") || text.contains("PL") || text.contains("ICING")) hazards.add("Icing")
    if (hazards.isEmpty()) return "No local METAR hazards"
    return "Hazards: ${hazards.joinToString(", ")}"
  }

  private fun ceilingLabel(clouds: JSONArray?): String {
    if (clouds == null || clouds.length() == 0) return "Ceiling --"
    var lowest: Int? = null
    for (idx in 0 until clouds.length()) {
      val cloud = clouds.optJSONObject(idx) ?: continue
      val cover = cloud.optString("cover", "").uppercase(Locale.US)
      if (cover != "BKN" && cover != "OVC" && cover != "VV") continue
      val base = cloudBaseFeet(cloud)
      if (base != null && (lowest == null || base < lowest!!)) lowest = base
    }
    return lowest?.let { "Ceiling $it ft" } ?: "Ceiling unlimited"
  }

  private fun cloudBaseFeet(cloud: JSONObject): Int? {
    // AviationWeather JSON currently returns clouds[].base in feet AGL. Older
    // METAR encodings use hundreds of feet, so only multiply fields that are
    // explicitly named that way. This prevents BKN250/25000 ft from becoming
    // the obviously bogus 2,500,000 ft on widgets.
    val feet = cloud.optDouble("base", Double.NaN).takeIf { it.isFinite() }
      ?: cloud.optDouble("base_ft_agl", Double.NaN).takeIf { it.isFinite() }
      ?: cloud.optDouble("cloud_base_ft_agl", Double.NaN).takeIf { it.isFinite() }
    if (feet != null) return feet.roundToInt().takeIf { it in 0..60000 }

    val hundreds = cloud.optDouble("base_hundreds", Double.NaN).takeIf { it.isFinite() }
      ?: cloud.optDouble("baseHundreds", Double.NaN).takeIf { it.isFinite() }
    return hundreds?.let { (it * 100.0).roundToInt() }?.takeIf { it in 0..60000 }
  }
}

private fun readAviationSelection(context: Context): JSONObject? {
  return readAsyncStorageValue(context, AVIATION_WIDGET_SELECTION_KEY)?.let { raw ->
    runCatching { JSONObject(raw) }.getOrNull()
  }
}

private fun saveWidgetTarget(context: Context, key: String, payload: JSONObject) {
  widgetPrefs(context).edit().putString(key, payload.toString()).apply()
  OmniwxWidgetStateStore.writeString(context, key, payload.toString())
}

private fun readAviationAirportTarget(context: Context): JSONObject? {
  val nativeTarget = OmniwxWidgetStateStore.readString(context, ACTIVE_AVIATION_AIRPORT_JSON)
    ?: widgetPrefs(context).getString(ACTIVE_AVIATION_AIRPORT_JSON, null)
  nativeTarget?.let { raw ->
    runCatching { JSONObject(raw) }.getOrNull()?.let { return it }
  }

  // One-time compatibility path for users updating from the single shared
  // selection key. New app writes keep airport and route pins independent.
  return readAviationSelection(context)?.takeIf { it.optString("type") == "airport" }
}

private fun readAviationRouteTarget(context: Context): JSONObject? {
  val nativeTarget = OmniwxWidgetStateStore.readString(context, ACTIVE_AVIATION_ROUTE_JSON)
    ?: widgetPrefs(context).getString(ACTIVE_AVIATION_ROUTE_JSON, null)
  nativeTarget?.let { raw ->
    runCatching { JSONObject(raw) }.getOrNull()?.let { return it }
  }
  return readAviationSelection(context)?.takeIf { it.optString("type") == "route" }
}

private fun savedAtLabel(savedAtMs: Long): String {
  if (savedAtMs <= 0L) return "previously"
  return SimpleDateFormat("MMM d, h:mm a", Locale.US).format(Date(savedAtMs))
}

private fun readAsyncStorageValue(context: Context, key: String): String? {
  // Same AsyncStorage SQLite access pattern used by Android Auto. This lets
  // native widgets read app-written state without waking the React Native bridge.
  val dbFile = context.getDatabasePath("RKStorage")
  if (!dbFile.exists()) return null

  var db: SQLiteDatabase? = null
  return try {
    db = SQLiteDatabase.openDatabase(dbFile.absolutePath, null, SQLiteDatabase.OPEN_READONLY)
    db.rawQuery("SELECT value FROM catalystLocalStorage WHERE key = ? LIMIT 1", arrayOf(key)).use { cursor ->
      if (cursor.moveToFirst()) cursor.getString(0) else null
    }
  } catch (_: Exception) {
    null
  } finally {
    db?.close()
  }
}

private fun countLabel(counts: JSONObject?, key: String, hazardText: String, fallbackToken: String): String {
  // Route widget can receive structured counts or older plain-English hazard
  // text. Prefer structured values, then parse the text as a compatibility path.
  val direct = counts?.optInt(key, Int.MIN_VALUE)?.takeIf { it != Int.MIN_VALUE }
  if (direct != null) return direct.toString()
  val match = Regex("""(\d+)\s+${Regex.escape(fallbackToken)}""", RegexOption.IGNORE_CASE).find(hazardText)
  return match?.groupValues?.getOrNull(1) ?: "0"
}

private fun formatAltitudeFt(value: Double): String {
  if (!value.isFinite()) return ""
  return if (value >= 18000) "FL${(value / 100.0).roundToInt().toString().padStart(3, '0')}" else "${value.roundToInt()} ft"
}

private fun utcShortLabel(value: String): String? {
  val formats = listOf(
    "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
    "yyyy-MM-dd'T'HH:mm:ss'Z'",
    "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
    "yyyy-MM-dd'T'HH:mm:ssXXX",
  )
  for (pattern in formats) {
    val parsed = runCatching {
      SimpleDateFormat(pattern, Locale.US).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.parse(value)
    }.getOrNull()
    if (parsed != null) return SimpleDateFormat("HHmm'Z'", Locale.US).apply {
      timeZone = java.util.TimeZone.getTimeZone("UTC")
    }.format(parsed)
  }
  return null
}

private fun readAsyncStorageValuesByPrefix(context: Context, prefix: String): List<String> {
  // Cache keys include lat/lon/date suffixes, so prefix scans are used when the
  // widget needs "any current cache for this feature" instead of one exact key.
  val dbFile = context.getDatabasePath("RKStorage")
  if (!dbFile.exists()) return emptyList()

  var db: SQLiteDatabase? = null
  return try {
    db = SQLiteDatabase.openDatabase(dbFile.absolutePath, null, SQLiteDatabase.OPEN_READONLY)
    val values = mutableListOf<String>()
    db.rawQuery(
      "SELECT value FROM catalystLocalStorage WHERE key LIKE ?",
      arrayOf("$prefix%")
    ).use { cursor ->
      while (cursor.moveToNext()) values.add(cursor.getString(0))
    }
    values
  } catch (_: Exception) {
    emptyList()
  } finally {
    db?.close()
  }
}

private fun placeFromJson(json: JSONObject): WidgetPlace? {
  val lat = json.optDouble("lat", Double.NaN).takeIf { it.isFinite() }
    ?: json.optDouble("latitude", Double.NaN).takeIf { it.isFinite() }
    ?: return null
  val lon = json.optDouble("lon", Double.NaN).takeIf { it.isFinite() }
    ?: json.optDouble("lng", Double.NaN).takeIf { it.isFinite() }
    ?: json.optDouble("longitude", Double.NaN).takeIf { it.isFinite() }
    ?: return null
  if (!lat.isFinite() || !lon.isFinite()) return null
  val rawName = json.optString("name", "").ifBlank { "OMNIwx location" }
  val name = if (looksLikeCoordinateLabel(rawName)) "Current Location" else rawName
  return WidgetPlace(name = name, lat = lat, lon = lon)
}

private fun currentPlace(context: Context, fallback: WidgetPlace?): WidgetPlace? {
  val stored = readAsyncStorageValue(context, LAST_COORDS_STORAGE_KEY)
    ?.let { raw -> runCatching { currentPlaceFromJson(JSONObject(raw)) }.getOrNull() }
  val nativeLastKnown = lastKnownCurrentPlace(context)
  return nativeLastKnown ?: stored ?: fallback
}

private fun currentPlaceFromJson(json: JSONObject): WidgetPlace? {
  val lat = json.optDouble("lat", Double.NaN)
  val lon = json.optDouble("lon", Double.NaN)
  if (!lat.isFinite() || !lon.isFinite()) return null
  val label = json.optString("label", "").trim().ifBlank { "Current Location" }
  return WidgetPlace(name = label, lat = lat, lon = lon)
}

private fun lastKnownCurrentPlace(context: Context): WidgetPlace? {
  if (!hasLocationPermission(context)) return null
  val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
  val providers = listOf(
    LocationManager.FUSED_PROVIDER,
    LocationManager.GPS_PROVIDER,
    LocationManager.NETWORK_PROVIDER,
    LocationManager.PASSIVE_PROVIDER,
  ).distinct()

  val best = providers
    .mapNotNull { provider ->
      runCatching {
        if (manager.allProviders.contains(provider)) manager.getLastKnownLocation(provider) else null
      }.getOrNull()
    }
    .filter { it.hasUsableCoordinates() }
    .maxWithOrNull(compareBy<Location> { it.time }.thenByDescending { if (it.hasAccuracy()) it.accuracy else Float.MAX_VALUE })
    ?: return null

  return WidgetPlace(name = "Current Location", lat = best.latitude, lon = best.longitude)
}

private fun hasLocationPermission(context: Context): Boolean {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
  return context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED ||
    context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED
}

private fun Location.hasUsableCoordinates(): Boolean =
  latitude.isFinite() && longitude.isFinite() && latitude in -90.0..90.0 && longitude in -180.0..180.0

private fun readClimoCache(context: Context, place: WidgetPlace): WidgetClimatology? {
  // The phone app stores climate normals keyed by rounded coordinates. Widgets
  // use the same rounding so the launcher and app point at the same cache row.
  val key = "$CLIMO_CACHE_PREFIX:${String.format(Locale.US, "%.3f", place.lat)},${String.format(Locale.US, "%.3f", place.lon)}"
  return readAsyncStorageValue(context, key)?.let { raw ->
    runCatching { climoFromJson(place, JSONObject(raw)) }.getOrNull()
  }
}

private fun readSkyScoreCache(context: Context, place: WidgetPlace): WidgetSkyScore? {
  // Match the app's 90-minute source-age limit, including future-clock rejection.
  val key = "$SKY_SCORE_CACHE_PREFIX:${String.format(Locale.US, "%.3f", place.lat)},${String.format(Locale.US, "%.3f", place.lon)}"
  return readAsyncStorageValue(context, key)?.let { raw ->
    runCatching {
      val payload = JSONObject(raw)
      val savedAt = payload.optLong("savedAt", 0L)
      if (savedAt <= 0L || System.currentTimeMillis() - savedAt !in -5L * 60L * 1000L..90L * 60L * 1000L) return@runCatching null
      payload.optJSONObject("widget")?.let { return@runCatching skyScoreFromWidgetJson(it) }
      skyScoreFromInspectJson(payload.optJSONObject("data") ?: return@runCatching null)
    }.getOrNull()
  }
}

private fun skyScoreFromWidgetJson(root: JSONObject): WidgetSkyScore? {
  // Preferred cache shape: the React Native app pre-formats the exact widget
  // strings so native Android does not re-implement the whole astronomy model.
  val score = root.optInt("score", -1).takeIf { it in 0..100 && !root.isNull("score") }
  return WidgetSkyScore(
    score = score,
    label = root.optString("label", "").ifBlank { score?.let { skyQualityLabel(it) } ?: "Insufficient data" },
    bestWindow = root.optString("bestWindow", "").ifBlank { "Best window --" },
    bortle = root.optString("bortle", "").ifBlank { "Bortle unavailable" },
    cloudLow = root.optString("cloudLow", "").ifBlank { "--" },
    cloudMid = root.optString("cloudMid", "").ifBlank { "--" },
    cloudHigh = root.optString("cloudHigh", "").ifBlank { "--" },
    clouds = root.optString("clouds", "").ifBlank { "Cloud layers --" },
    aurora = root.optString("footer", "").ifBlank { "Cached ${nowLabel()}" },
  )
}

private fun skyScoreFromInspectJson(root: JSONObject): WidgetSkyScore? {
  // Fallback worker/API shape. This has raw inspect values, so format the core
  // widget strings here.
  val score = root.optInt("skyScore", -1).takeIf { it in 0..100 && !root.isNull("skyScore") && root.optInt("integrityVersion", 0) >= 1 && root.optJSONObject("quality")?.optString("status") == "complete" }
  val site = root.optJSONObject("site")
  val bortleClass = site?.optNullableDouble("bortleClass")
  val bortleLabel = site?.optString("bortleLabel", "")?.ifBlank { null }
  val low = root.optNullableDouble("cloudLow")
  val mid = root.optNullableDouble("cloudMid")
  val high = root.optNullableDouble("cloudHigh")
  return WidgetSkyScore(
    score = score,
    label = score?.let { skyQualityLabel(it) } ?: "Insufficient data",
    // The inspect response has a canonical score but no verified hourly window.
    // Do not turn one inspect snapshot into a made-up observing time.
    bestWindow = "Open Space for hourly observing window",
    bortle = bortleLine(bortleClass, bortleLabel),
    cloudLow = pctLabel(low),
    cloudMid = pctLabel(mid),
    cloudHigh = pctLabel(high),
    clouds = cloudLayerShort(low, mid, high),
    aurora = "Cached ${nowLabel()}",
  )
}

private fun climoFromJson(place: WidgetPlace, root: JSONObject): WidgetClimatology? {
  // Worker/cache JSON -> widget model. The widget needs both the current month
  // normals and the full 12-month high/low arrays for the climate arch.
  val normals = root.optJSONArray("normals") ?: return null
  val month = Calendar.getInstance().get(Calendar.MONTH) + 1
  var normalHigh: Double? = null
  var normalLow: Double? = null
  val monthlyHighs = MutableList<Double?>(12) { null }
  val monthlyLows = MutableList<Double?>(12) { null }
  for (idx in 0 until normals.length()) {
    val item = normals.optJSONObject(idx) ?: continue
    val itemMonth = item.optInt("month", -1)
    if (itemMonth in 1..12) {
      monthlyHighs[itemMonth - 1] = item.optNullableDouble("tmaxF")
      monthlyLows[itemMonth - 1] = item.optNullableDouble("tminF")
    }
    if (itemMonth == month) {
      normalHigh = item.optNullableDouble("tmaxF")
      normalLow = item.optNullableDouble("tminF")
    }
  }

  val precipArray = root.optJSONArray("precipMonthlyIn")
  val monthPrecip = precipArray?.optNullableDouble(month - 1)
  var annualPrecip: Double? = null
  if (precipArray != null) {
    var total = 0.0
    var count = 0
    for (idx in 0 until precipArray.length()) {
      val value = precipArray.optNullableDouble(idx) ?: continue
      total += value.coerceAtLeast(0.0)
      count += 1
    }
    if (count > 0) annualPrecip = total
  }

  val station = root.optJSONObject("station")
  val stationName = station?.optString("name", "")?.ifBlank { null } ?: "Nearest climate station"
  val lastYear = root.optJSONObject("lastYear")
  return WidgetClimatology(
    place = place,
    stationName = stationName,
    normalHighF = normalHigh,
    normalLowF = normalLow,
    normalPrecipIn = monthPrecip,
    annualPrecipIn = annualPrecip,
    monthlyHighsF = monthlyHighs,
    monthlyLowsF = monthlyLows,
    lastYearHighsF = lastYear?.optNullableDoubles("tmaxF") ?: emptyList(),
    lastYearLowsF = lastYear?.optNullableDoubles("tminF") ?: emptyList(),
    recordHighF = null,
    recordHighYear = null,
    recordLowF = null,
    recordLowYear = null,
    recordPrecipIn = null,
    recordPrecipYear = null,
    updatedLabel = nowLabel(),
  )
}

private fun readTodayRecordsCache(context: Context): WidgetDailyRecords? {
  // Records are date-specific. Scan valid records caches and pick the freshest
  // one that contains today's MM-DD entry.
  val todayKey = SimpleDateFormat("MM-dd", Locale.US).format(Date())
  var bestSavedAt = 0L
  var best: WidgetDailyRecords? = null
  readAsyncStorageValuesByPrefix(context, RECORDS_CACHE_PREFIX).forEach { raw ->
    val root = runCatching { JSONObject(raw) }.getOrNull() ?: return@forEach
    val savedAt = root.optLong("savedAt", 0L)
    val ttlMs = root.optLong("ttlMs", 30L * 24L * 60L * 60L * 1000L)
    if (savedAt <= 0L || savedAt + ttlMs < System.currentTimeMillis()) return@forEach
    val record = root.optJSONObject("data")?.optJSONObject(todayKey) ?: return@forEach
    if (savedAt < bestSavedAt) return@forEach
    bestSavedAt = savedAt
    best = WidgetDailyRecords(
      recordHighF = record.optNullableDouble("recordHighF"),
      recordHighYear = firstYear(record.optJSONArray("recordHighYears")),
      recordLowF = record.optNullableDouble("recordLowF"),
      recordLowYear = firstYear(record.optJSONArray("recordLowYears")),
      recordPrecipIn = record.optNullableDouble("recordPrecipIn"),
      recordPrecipYear = firstYear(record.optJSONArray("recordPrecipYears")),
    )
  }
  return best
}

private fun WidgetClimatology.withRecords(records: WidgetDailyRecords?): WidgetClimatology {
  if (records == null) return this
  return copy(
    recordHighF = records.recordHighF,
    recordHighYear = records.recordHighYear,
    recordLowF = records.recordLowF,
    recordLowYear = records.recordLowYear,
    recordPrecipIn = records.recordPrecipIn,
    recordPrecipYear = records.recordPrecipYear,
  )
}

private fun firstYear(years: JSONArray?): Int? {
  if (years == null || years.length() == 0) return null
  return years.optInt(0, -1).takeIf { it > 0 }
}

private fun skyQualityLabel(score: Int): String {
  return when {
    score >= 90 -> "Excellent"
    score >= 80 -> "Very Good"
    score >= 65 -> "Good"
    score >= 45 -> "Fair"
    else -> "Poor"
  }
}

private fun bortleLine(bortleClass: Double?, label: String?): String {
  val b = bortleClass?.takeIf { it.isFinite() }?.roundToInt()
  return when {
    b != null && !label.isNullOrBlank() -> "Bortle $b - $label"
    b != null -> "Bortle $b"
    !label.isNullOrBlank() -> label
    else -> "Bortle unavailable"
  }
}

private fun cloudLayerLine(low: Double?, mid: Double?, high: Double?): String {
  return "Low ${pctLabel(low)} / Mid ${pctLabel(mid)} / High ${pctLabel(high)}"
}

private fun cloudLayerShort(low: Double?, mid: Double?, high: Double?): String {
  return "Clouds L ${pctLabel(low)} M ${pctLabel(mid)} H ${pctLabel(high)}"
}

private fun pctLabel(value: Double?): String {
  return value?.takeIf { it.isFinite() }?.let { "${it.roundToInt()}%" } ?: "--"
}

private fun weatherCacheKey(place: WidgetPlace): String {
  return "${place.lat.roundCoord()},${place.lon.roundCoord()}"
}

private fun Double.roundCoord(): String {
  return String.format(Locale.US, "%.3f", this)
}

private fun looksLikeCoordinateLabel(value: String): Boolean {
  return Regex("""^\s*-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?\s*$""").matches(value)
}

private fun fetchJsonObject(url: String, userAgent: String): JSONObject {
  return JSONObject(fetchText(url, userAgent))
}

private fun fetchJsonArray(url: String, userAgent: String): JSONArray {
  return JSONArray(fetchText(url, userAgent))
}

private fun JSONObject.optNullableDouble(name: String): Double? {
  if (!has(name) || isNull(name)) return null
  val value = optDouble(name, Double.NaN)
  return if (value.isFinite()) value else null
}

private fun JSONArray.optNullableDouble(index: Int): Double? {
  if (index < 0 || index >= length() || isNull(index)) return null
  val value = optDouble(index, Double.NaN)
  return if (value.isFinite()) value else null
}

private fun fetchText(url: String, userAgent: String): String {
  if (OmniwxWidgetExecutor.isCancellationRequested()) throw java.util.concurrent.CancellationException("Widget refresh cancelled")
  val conn = (URL(url).openConnection() as HttpURLConnection).apply {
    connectTimeout = 4000
    readTimeout = 4000
    requestMethod = "GET"
    setRequestProperty("User-Agent", userAgent)
    setRequestProperty("Accept", "application/json")
  }
  return try {
    if (conn.responseCode !in 200..299) throw IllegalStateException("HTTP ${conn.responseCode}")
    conn.inputStream.bufferedReader().use { reader ->
      val output = StringBuilder()
      val buffer = CharArray(4096)
      while (true) {
        if (OmniwxWidgetExecutor.isCancellationRequested()) {
          throw java.util.concurrent.CancellationException("Widget refresh cancelled")
        }
        val read = reader.read(buffer)
        if (read < 0) break
        output.append(buffer, 0, read)
      }
      output.toString()
    }
  } finally {
    conn.disconnect()
  }
}

private fun drawSun(canvas: Canvas, cx: Float, cy: Float, radius: Float, fill: Paint, ray: Paint) {
  canvas.drawCircle(cx, cy, radius, fill)
  for (i in 0 until 8) {
    val angle = Math.toRadians((i * 45).toDouble())
    val x1 = cx + ((radius + 11f) * cos(angle)).toFloat()
    val y1 = cy + ((radius + 11f) * sin(angle)).toFloat()
    val x2 = cx + ((radius + 23f) * cos(angle)).toFloat()
    val y2 = cy + ((radius + 23f) * sin(angle)).toFloat()
    canvas.drawLine(x1, y1, x2, y2, ray)
  }
}

private fun JSONArray?.widgetDoubles(start: Int = 0, limit: Int): List<Double> {
  if (this == null) return emptyList()
  return (start.coerceIn(0, length()) until min(length(), start.coerceAtLeast(0) + limit)).mapNotNull { index ->
    optDouble(index, Double.NaN).takeIf(Double::isFinite)
  }
}

private fun JSONObject.optNullableDoubles(name: String): List<Double?> {
  val values = optJSONArray(name) ?: return emptyList()
  return List(values.length()) { index -> values.optNullableDouble(index) }
}

private fun JSONArray?.widgetStrings(limit: Int): List<String> {
  if (this == null) return emptyList()
  return (0 until min(length(), limit)).mapNotNull { index ->
    optString(index, "").trim().takeIf { it.isNotBlank() }
  }
}

private fun JSONObject.optNullableBoolean(key: String): Boolean? {
  return if (has(key) && !isNull(key)) runCatching { getBoolean(key) }.getOrNull() else null
}

private fun drawMoon(canvas: Canvas, cx: Float, cy: Float, radius: Float, fill: Paint) {
  // A crescent remains legible at launcher sizes and avoids presenting a sun
  // when the provider's local forecast explicitly reports nighttime.
  canvas.drawCircle(cx, cy, radius, fill)
  val cutout = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(7, 22, 44) }
  canvas.drawCircle(cx + radius * 0.48f, cy - radius * 0.28f, radius * 0.92f, cutout)
}

private fun drawCloud(canvas: Canvas, paint: Paint, yOffset: Float) {
  canvas.drawCircle(43f, 66f + yOffset, 16f, paint)
  canvas.drawCircle(64f, 58f + yOffset, 24f, paint)
  canvas.drawCircle(86f, 69f + yOffset, 15f, paint)
  canvas.drawRoundRect(RectF(31f, 69f + yOffset, 101f, 88f + yOffset), 13f, 13f, paint)
}

private fun weatherIconColor(code: Int): Int {
  return when (code) {
    0 -> Color.rgb(250, 204, 21)
    1, 2 -> Color.rgb(251, 191, 36)
    3, 45, 48 -> Color.rgb(148, 163, 184)
    51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82 -> Color.rgb(56, 189, 248)
    71, 73, 75, 77, 85, 86 -> Color.rgb(186, 230, 253)
    95, 96, 99 -> Color.rgb(251, 146, 60)
    else -> Color.rgb(34, 211, 238)
  }
}

private fun skyScoreColor(score: Int): Int {
  return when {
    score >= 80 -> Color.rgb(34, 211, 238)
    score >= 65 -> Color.rgb(96, 165, 250)
    score >= 45 -> Color.rgb(250, 204, 21)
    else -> Color.rgb(248, 113, 113)
  }
}

fun weatherCodeLabel(code: Int): String {
  return when (code) {
    0 -> "Clear"
    1, 2 -> "Partly cloudy"
    3 -> "Cloudy"
    45, 48 -> "Fog"
    51, 53, 55, 56, 57 -> "Drizzle"
    61, 63, 65, 66, 67 -> "Rain"
    71, 73, 75, 77 -> "Snow"
    80, 81, 82 -> "Showers"
    85, 86 -> "Snow showers"
    95, 96, 99 -> "Thunderstorms"
    else -> "Current conditions"
  }
}

fun windDirectionLabel(degrees: Double): String {
  if (!degrees.isFinite()) return "--"
  val directions = arrayOf("N", "NE", "E", "SE", "S", "SW", "W", "NW")
  val index = (((degrees + 22.5) / 45.0).toInt() % 8).coerceIn(0, 7)
  return directions[index]
}

fun Double.roundLabel(): String {
  if (!isFinite()) return "--"
  return roundToInt().toString()
}

fun Throwable.shortWidgetMessage(): String {
  val root = generateSequence(this) { it.cause }.last()
  if (root is UnknownHostException || root.message.orEmpty().contains("EAI_NODATA", ignoreCase = true)) {
    return "Network unavailable; keeping the last weather"
  }
  val raw = root.message?.takeIf { it.isNotBlank() } ?: root.javaClass.simpleName
  return raw
    .replace('\n', ' ')
    .replace('\r', ' ')
    .take(96)
}

private fun metersToMiles(meters: Double): Double {
  if (!meters.isFinite()) return Double.NaN
  return meters / 1609.344
}

private fun nowLabel(): String {
  return SimpleDateFormat("h:mm a", Locale.US).format(Date())
}

private fun haversineMiles(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
  val radiusMiles = 3958.7613
  val dLat = Math.toRadians(lat2 - lat1)
  val dLon = Math.toRadians(lon2 - lon1)
  val rLat1 = Math.toRadians(lat1)
  val rLat2 = Math.toRadians(lat2)
  val a = sin(dLat / 2) * sin(dLat / 2) + cos(rLat1) * cos(rLat2) * sin(dLon / 2) * sin(dLon / 2)
  val c = 2 * atan2(sqrt(a), sqrt(1 - a))
  return radiusMiles * c
}
