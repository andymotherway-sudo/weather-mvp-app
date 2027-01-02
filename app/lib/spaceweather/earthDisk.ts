export type EarthDiskImage = {
  imageUrl: string;
  caption: string;
  date: string;
  source: string;
  view: EarthDiskView;
  centroid?: {
    lat: number;
    lon: number;
  };
};

export type EarthDiskView = 'goes-east' | 'goes-west';

const GOES_GEOCOLOR_IMAGES: Record<'east' | 'west', { imageUrl: string; source: string }> = {
  east: {
    imageUrl: 'https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/GEOCOLOR/1808x1808.jpg',
    source: 'NOAA GOES-East GeoColor',
  },
  west: {
    imageUrl: 'https://cdn.star.nesdis.noaa.gov/GOES18/ABI/FD/GEOCOLOR/1808x1808.jpg',
    source: 'NOAA GOES-West GeoColor',
  },
};

export async function fetchLatestTerminatorEarthDisk(hemisphere: 'east' | 'west', forceRefresh = false): Promise<EarthDiskImage> {
  const config = GOES_GEOCOLOR_IMAGES[hemisphere];
  const imageUrl = forceRefresh ? `${config.imageUrl}?refresh=${Date.now()}` : config.imageUrl;
  return {
    // Keep a stable URI so the native image cache can reuse a successful disk
    // while the explicit Refresh action controls when a new request is made.
    imageUrl,
    caption:
      'GOES GeoColor full-disk view: true color during daylight and multispectral infrared at night, showing the day-night terminator.',
    date: new Date().toISOString(),
    source: config.source,
    view: hemisphere === 'east' ? 'goes-east' : 'goes-west',
  };
}
