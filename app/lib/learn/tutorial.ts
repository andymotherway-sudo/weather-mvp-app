import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import type { LearnTopic } from './topics';

export const OMNIWX_TUTORIAL_VERSION = 'feature-guide-2026-12';

export type ExploreOmniwxChapterId =
  | 'getting-started'
  | 'land-weather'
  | 'hourly-weather'
  | 'almanac'
  | 'maps-storm-scope'
  | 'astronomy-astro-map'
  | 'solar-space-weather'
  | 'nautical'
  | 'aviation'
  | 'extremes'
  | 'wxlearn'
  | 'widgets-android-auto'
  | 'understanding-data';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type ExploreOmniwxChapter = {
  id: ExploreOmniwxChapterId;
  title: string;
  icon: IconName;
  summary: string;
  capabilities: readonly string[];
  access: string;
  limitation: string;
  route?: { label: string; pathname: string };
  relatedTopicIds: readonly string[];
};

export const EXPLORE_OMNIWX_CHAPTERS: readonly ExploreOmniwxChapter[] = [
  { id: 'getting-started', title: 'Getting Started', icon: 'compass-outline', summary: 'Set the active place once, then move between the app\'s weather workspaces.', capabilities: ['Choose or save a place from Land.', 'Use Simple for quick decisions and wxLab for deeper context.'], access: 'Open Land from the first tab; the active place carries into most location-aware screens.', limitation: 'Coverage, freshness, and available detail vary by place and provider.', route: { label: 'Open Land', pathname: '/' }, relatedTopicIds: ['data-availability', 'global-weather-sources'] },
  { id: 'land-weather', title: 'Land Weather', icon: 'partly-sunny-outline', summary: 'The daily dashboard for conditions now, today\'s range, daylight, alerts, and the multi-day outlook.', capabilities: ['Compare actual and feels-like temperature, wind, humidity, and precipitation chance.', 'Continue the daily forecast when more days are available, up to 15 days.'], access: 'Open Land, then switch between Simple and wxLab near the location control.', limitation: 'Current observations and forecasts answer different questions; a forecast condition is not a live sky observation.', route: { label: 'Open Land', pathname: '/' }, relatedTopicIds: ['dewpoint', 'apparent-temp', 'nws-alerts', 'aqi-scale'] },
  { id: 'hourly-weather', title: 'Hourly Weather', icon: 'time-outline', summary: 'Plan the next hours around temperature, precipitation, wind, and gusts.', capabilities: ['Start with the next 24 hours, then continue through available hours up to 72.', 'Use wxLab for charts, model context, and detailed hourly metrics.'], access: 'Open Hourly from the bottom bar and use Continue forecast when it is available.', limitation: 'Hourly labels describe the forecast hour shown, not a guarantee of the exact current sky.', route: { label: 'Open Hourly', pathname: '/hourly' }, relatedTopicIds: ['pop', 'wind', 'gusts', 'clouds'] },
  { id: 'almanac', title: 'Almanac', icon: 'thermometer-outline', summary: 'Compare a selected day with climate normals, historical context, and available records.', capabilities: ['Move between forecast days or return to Today.', 'Read normals, record comparisons, and chart context for the active place.'], access: 'Open Almanac from the bottom bar and use the day controls in the forecast card.', limitation: 'Station records and gridded archive values are not interchangeable; each can load or be unavailable independently.', route: { label: 'Open Almanac', pathname: '/almanac' }, relatedTopicIds: ['forecast-models', 'forecast-confidence', 'global-weather-sources'] },
  { id: 'maps-storm-scope', title: 'Maps & Storm Scope', icon: 'map-outline', summary: 'Explore radar, satellite, alerts, and specialty layers on a persistent map surface.', capabilities: ['Use Explore, Animate, and Inspect states to focus on the map, timeline, or selected data.', 'Select supported radar products, layers, and Storm Scope context without losing the camera you chose.'], access: 'Open Maps, then use Layers and the panel controls to change the mission.', limitation: 'WeatherPower national radar offers 1h, 2h, and 3h requests when supported by the Worker; the timeline shows the returned duration. WeatherPower legends use provider color stops and units: dBZ, echo tops in thousands of feet above sea level, and rain rate in inches per hour. Hail is a 30-minute maximum radar estimate in inches. Totals offers 1/3/6/12/24/48/72-hour liquid-equivalent precipitation estimates in inches, with delayed hourly analyses ending at frame time. Accumulation period is separate from playback history; totals are not individual gauge readings. Local radar uses IEM/RIDGE. Exported radar videos retain source and map credits.', route: { label: 'Open Maps', pathname: '/maps' }, relatedTopicIds: ['radar-mosaic', 'radar-base-reflectivity', 'radar-base-velocity', 'map-layer-performance'] },
  { id: 'astronomy-astro-map', title: 'Astronomy & Astro Map', icon: 'telescope-outline', summary: 'Use darkness, moon, cloud, and local context to choose a better observing window.', capabilities: ['Review sunrise, sunset, twilight, moon timing, Bortle context, and Sky Score.', 'Open the Astro Map for a map-based observing view.'], access: 'Open Space, choose Now or Hourly for observing conditions, or open Astro Map from the available map action.', limitation: 'Sky Score and seeing-style signals are heuristics from supported inputs, not a professional seeing forecast.', route: { label: 'Open Space', pathname: '/solar' }, relatedTopicIds: ['astro-sky-score', 'astro-best-window', 'astro-astronomical-twilight', 'astro-moonrise-moonset'] },
  { id: 'solar-space-weather', title: 'Solar & Space Weather', icon: 'sunny-outline', summary: 'Track solar conditions, geomagnetic context, aurora factors, solar imagery, and Mars information.', capabilities: ['Review Kp, NOAA G/R/S scales, solar wind, IMF Bz, alerts, and supported event context.', 'Use source timestamps to distinguish local observing forecasts from solar observations.'], access: 'Open Space and use the Solar Activity and Mars sections.', limitation: 'Aurora likelihood is not a promise of visibility; cloud, darkness, moonlight, latitude, and data freshness all matter.', route: { label: 'Open Space', pathname: '/solar' }, relatedTopicIds: ['kp', 'imf-bz', 'noaa-scales', 'swpc-alerts'] },
  { id: 'nautical', title: 'Nautical', icon: 'boat-outline', summary: 'Read marine conditions separately from the land location, with buoy and official-zone context where available.', capabilities: ['Review sea state, significant wave height, period, direction, wind, tides, and station freshness.', 'Select a marine area or remote buoy when supported.'], access: 'Open Nautical from the bottom bar and choose the relevant area or station.', limitation: 'Risk-style summaries are guidance, not passage routing or a replacement for official marine forecasts and advisories.', route: { label: 'Open Nautical', pathname: '/nautical' }, relatedTopicIds: ['marine-sea-state', 'significant-wave-height', 'wave-period', 'buoy-observations'] },
  { id: 'aviation', title: 'Aviation', icon: 'airplane-outline', summary: 'Inspect airport weather, decoded reports, route context, and map-based aviation hazards.', capabilities: ['Load an airport for decoded METAR and TAF while preserving raw reports where supplied.', 'Use Route Briefing and the Aviation Map for loaded hazards, flight levels, and validity times.'], access: 'Open Aviation from the bottom bar; use its map action for the Aviation Map.', limitation: 'Times can be UTC or local by source and display. This is situational awareness, not a regulatory or operational briefing.', route: { label: 'Open Aviation', pathname: '/aviation' }, relatedTopicIds: ['aviation-metar', 'aviation-taf', 'aviation-flight-category', 'sigmet-airmet'] },
  { id: 'extremes', title: 'Extremes', icon: 'thunderstorm-outline', summary: 'Compare standout marine, land, and space observations alongside saved locations.', capabilities: ['Browse reporting buoy, land, and space comparisons with timestamps and available geographic context.', 'Tap a supported ranked item to open Maps at that item once, then continue exploring freely.'], access: 'Open Extremes from the bottom bar and switch between Marine, Land, and Space.', limitation: 'Rankings reflect participating networks and their latest readings, not verified worldwide records.', route: { label: 'Open Extremes', pathname: '/extremes' }, relatedTopicIds: ['buoy-observations', 'global-weather-sources', 'data-availability'] },
  { id: 'wxlearn', title: 'wxLearn', icon: 'book-outline', summary: 'Open short, connected explanations for weather terms, data sources, units, and interpretation.', capabilities: ['Search the wxLearn library by a weather term or topic.', 'Use related topics in this handbook to continue learning without repeating the full library.'], access: 'Tap a wxLearn button anywhere it appears, or open Explore OMNIwx from the Start Here category.', limitation: 'wxLearn explains the concepts; always read in-app source, freshness, and availability labels for the current value.', relatedTopicIds: ['activity-scores', 'data-availability', 'global-weather-sources'] },
  { id: 'widgets-android-auto', title: 'Widgets & Android Auto', icon: 'phone-portrait-outline', summary: 'Keep selected weather, radar, astronomy, climate, tides, and aviation context available outside the foreground app.', capabilities: ['Add current conditions, radar, Almanac, Sky Score, Space Weather, Tides, Airport Board, or Route Briefing widgets from the launcher.', 'Use Android Auto weather and radar templates when available.'], access: 'Long-press the Android home screen to add a widget; choose a tide station in Nautical and configure airports or routes in Aviation before using their related widgets.', limitation: 'Widgets rely on cached data and periodic refresh. Tide values are station predictions, not live water levels. Android Auto is not a substitute for official alerts or route planning.', relatedTopicIds: ['tide-predictions', 'data-availability', 'global-weather-sources'] },
  { id: 'understanding-data', title: 'Understanding Your Data', icon: 'information-circle-outline', summary: 'Read observations, forecasts, derived scores, source labels, and freshness as distinct kinds of information.', capabilities: ['Check source and update context before acting on a number.', 'Treat loading, missing, stale, and unavailable states as meaningful states rather than zero or clear weather.'], access: 'Use the source, update, and wxLearn labels throughout OMNIwx.', limitation: 'No provider or model is equally available or equally precise everywhere; official warnings remain the authoritative local source.', relatedTopicIds: ['data-availability', 'forecast-models', 'forecast-confidence', 'global-weather-sources'] },
];

export const OMNIWX_TUTORIAL_TOPIC: LearnTopic = {
  id: 'omniwx-tutorial', title: 'Explore OMNIwx', category: 'start',
  tags: ['tutorial', 'feature guide', 'start here', 'product handbook'],
  summary: 'A searchable, interactive guide to the current OMNIwx weather workspaces and their limits.',
  callout: 'Use this handbook to find a feature. Use the linked wxLearn topics to understand the science behind it.',
};
