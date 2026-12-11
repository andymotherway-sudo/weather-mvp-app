package com.anonymous.weatherapp.widget

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap

// Small native bridge so launcher widgets and Android Auto can read the current
// OMNIwx place from normal Android preferences instead of depending only on the
// React Native AsyncStorage SQLite implementation.
class OmniwxWidgetStateModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "OmniwxWidgetState"

  @ReactMethod
  fun updatePlace(place: ReadableMap, promise: Promise) {
    try {
      val lat = if (place.hasKey("lat")) place.getDouble("lat") else Double.NaN
      val lon = if (place.hasKey("lon")) place.getDouble("lon") else Double.NaN
      if (!lat.isFinite() || !lon.isFinite()) {
        promise.reject("E_INVALID_PLACE", "Widget place must include finite lat/lon.")
        return
      }

      val source = if (place.hasKey("source")) place.getString("source") ?: "app" else "app"
      OmniwxWidgetData.saveActivePlace(
        reactContext,
        WidgetPlace(
          name = if (place.hasKey("name")) place.getString("name") ?: "OMNIwx location" else "OMNIwx location",
          lat = lat,
          lon = lon,
        ),
        source,
      )

      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("E_WIDGET_PLACE", e)
    }
  }

  @ReactMethod
  fun updateWeather(weather: ReadableMap, promise: Promise) {
    try {
      val placeMap = if (weather.hasKey("place") && !weather.isNull("place")) weather.getMap("place") else null
      val lat = placeMap?.let { readDouble(it, "lat") } ?: Double.NaN
      val lon = placeMap?.let { readDouble(it, "lon") } ?: Double.NaN
      if (!lat.isFinite() || !lon.isFinite()) {
        promise.reject("E_INVALID_WEATHER", "Widget weather must include finite place lat/lon.")
        return
      }

      val place = WidgetPlace(
        name = placeMap?.let { readString(it, "name") } ?: "OMNIwx location",
        lat = lat,
        lon = lon,
      )
      val snapshot = WidgetWeather(
        place = place,
        temperatureF = readDouble(weather, "temperatureF"),
        feelsLikeF = readDouble(weather, "feelsLikeF"),
        highF = readDouble(weather, "highF"),
        lowF = readDouble(weather, "lowF"),
        windMph = readDouble(weather, "windMph"),
        gustMph = readDouble(weather, "gustMph"),
        windDirectionDeg = readDouble(weather, "windDirectionDeg"),
        dewPointF = readDouble(weather, "dewPointF"),
        visibilityMiles = readDouble(weather, "visibilityMiles"),
        humidityPct = readDouble(weather, "humidityPct"),
        cloudPct = readDouble(weather, "cloudPct"),
        weatherCode = readDouble(weather, "weatherCode").takeIf { it.isFinite() }?.toInt() ?: -1,
        isDay = readBoolean(weather, "isDay"),
        updatedLabel = readString(weather, "updatedLabel") ?: "App cache",
        hourlyTemperaturesF = readDoubleArray(weather, "hourlyTemperaturesF"),
        hourlyTimes = readStringArray(weather, "hourlyTimes"),
      )

      // A snapshot proves the app has a usable location. Persist it as the
      // active widget place too, so launcher refreshes cannot arrive before
      // PlaceContext's independent mirror effect.
      OmniwxWidgetData.saveActivePlace(reactContext, place)
      OmniwxWidgetData.saveWeatherSnapshot(reactContext, snapshot)
      // Foreground app updates only persist the latest widget cache. Rendering
      // is intentionally deferred to Android's background widget job so
      // imagery decoding and bitmap work never contend with interactive UI.
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("E_WIDGET_WEATHER", e)
    }
  }

  @ReactMethod
  fun updateMarineTideStation(station: ReadableMap, promise: Promise) {
    try {
      val id = readString(station, "id")?.trim().orEmpty()
      val name = readString(station, "name") ?: "Selected tide station"
      val enabled = !station.hasKey("enabled") || station.getBoolean("enabled")
      if (enabled && id.isBlank()) {
        promise.reject("E_INVALID_TIDE_STATION", "A tide station id is required when tides are enabled.")
        return
      }
      OmniwxWidgetData.saveTideStation(reactContext, id, name, enabled)
      OmniwxWidgetRefreshReceiver.refreshTidesWidget(reactContext.applicationContext)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("E_WIDGET_TIDES", e)
    }
  }

  @ReactMethod
  fun updateAviationAirport(airport: ReadableMap, promise: Promise) {
    try {
      val station = readString(airport, "station")?.trim()?.uppercase().orEmpty()
      if (station.isBlank()) {
        promise.reject("E_INVALID_AIRPORT", "An airport station is required for the widget.")
        return
      }
      OmniwxWidgetData.saveAviationAirportTarget(
        reactContext,
        station = station,
        name = readString(airport, "name") ?: station,
        lat = readDouble(airport, "lat"),
        lon = readDouble(airport, "lon"),
        savedAtMs = readDouble(airport, "savedAt").takeIf { it.isFinite() }?.toLong(),
      )
      OmniwxWidgetRefreshReceiver.refreshAviationWidgets(reactContext.applicationContext)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("E_WIDGET_AIRPORT", e)
    }
  }

  @ReactMethod
  fun updateAviationRoute(route: ReadableMap, promise: Promise) {
    try {
      val title = readString(route, "title") ?: "Route Briefing"
      val counts = if (route.hasKey("counts") && !route.isNull("counts")) route.getMap("counts") else null
      OmniwxWidgetData.saveAviationRouteTarget(
        reactContext,
        title = title,
        category = readString(route, "category") ?: "--",
        summary = readString(route, "summary") ?: "Saved route",
        hazards = readString(route, "hazards") ?: "No matched route advisories",
        altitudeFt = readDouble(route, "altitudeFt"),
        departureIso = readString(route, "departureIso"),
        flightCategory = readString(route, "flightCategory"),
        turbulence = counts?.let { readCount(it, "turbulence") } ?: 0,
        icing = counts?.let { readCount(it, "icing") } ?: 0,
        sigmet = counts?.let { readCount(it, "sigmet") } ?: 0,
        cwa = counts?.let { readCount(it, "cwa") } ?: 0,
        pirep = counts?.let { readCount(it, "pirep") } ?: 0,
        savedAtMs = readDouble(route, "savedAt").takeIf { it.isFinite() }?.toLong(),
      )
      OmniwxWidgetRefreshReceiver.refreshAviationWidgets(reactContext.applicationContext)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("E_WIDGET_ROUTE", e)
    }
  }

  private fun readDouble(map: ReadableMap, key: String): Double {
    return if (map.hasKey(key) && !map.isNull(key)) {
      runCatching { map.getDouble(key) }.getOrDefault(Double.NaN)
    } else {
      Double.NaN
    }
  }

  private fun readString(map: ReadableMap, key: String): String? {
    return if (map.hasKey(key) && !map.isNull(key)) {
      map.getString(key)?.takeIf { it.isNotBlank() }
    } else {
      null
    }
  }

  private fun readCount(map: ReadableMap, key: String): Int {
    return readDouble(map, key).takeIf { it.isFinite() }?.toInt()?.coerceAtLeast(0) ?: 0
  }

  private fun readBoolean(map: ReadableMap, key: String): Boolean? {
    return if (map.hasKey(key) && !map.isNull(key)) runCatching { map.getBoolean(key) }.getOrNull() else null
  }

  private fun readDoubleArray(map: ReadableMap, key: String): List<Double> {
    val values: ReadableArray = if (map.hasKey(key) && !map.isNull(key)) map.getArray(key) ?: return emptyList() else return emptyList()
    return (0 until values.size()).mapNotNull { index ->
      runCatching { values.getDouble(index) }.getOrNull()?.takeIf(Double::isFinite)
    }.take(6)
  }

  private fun readStringArray(map: ReadableMap, key: String): List<String> {
    val values: ReadableArray = if (map.hasKey(key) && !map.isNull(key)) map.getArray(key) ?: return emptyList() else return emptyList()
    return (0 until values.size()).mapNotNull { index ->
      runCatching { values.getString(index) }.getOrNull()?.takeIf { it.isNotBlank() }
    }.take(6)
  }
}
