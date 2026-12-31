/** Fixed-cardinality diagnostic dimensions. Never return raw query values. */
export function weatherPowerDimensions(url: URL, now = Date.now()) {
  const path = url.pathname;
  const kind = path.includes('/tile/') ? 'tile' : path.endsWith('/history') ? 'history' : 'diagnostic';
  const key = path.split('/tile/')[1]?.split('/')[0] ?? '';
  const candidate = url.searchParams.get('product') ?? '';
  let product = 'other';
  if (path.includes('/radar/')) {
    const code = /_(N0B|N0G|N0C|N0X)_/.exec(key)?.[1] ?? candidate;
    product = ({ N0B: 'local-reflectivity', N0G: 'local-velocity', N0C: 'local-cc', N0X: 'local-zdr' } as Record<string,string>)[code] ?? 'other';
  } else if (path.includes('/mrms/')) {
    const products = [
      ['ReflectivityAtLowestAltitude', 'reflectivity', 'base'],
      ['MergedReflectivityQCComposite', 'composite', 'composite'],
      ['EchoTop_18', 'echotop', 'tops'],
      ['PrecipRate', 'rainrate', 'rate'],
      ['MultiSensor_QPE_', 'rain', 'accumulation'],
      ['MESH_Max_30min', 'hail', 'hail'],
    ];
    product = products.find(([prefix, alias]) => key.startsWith(prefix) || candidate === alias)?.[2] ?? 'other';
  }
  const mrms = /__(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(key);
  const local = /_(\d{4})_(\d{2})_(\d{2})_(\d{2})_(\d{2})_(\d{2})$/.exec(key);
  const date = mrms ?? local;
  const age = date ? now - Date.parse(`${date[1]}-${date[2]}-${date[3]}T${date[4]}:${date[5]}:${date[6]}Z`) : NaN;
  const frameAge = !Number.isFinite(age) ? 'unknown' : age < 0 ? 'future' : age <= 15*60_000 ? '0-15m' : age <= 60*60_000 ? '15-60m' : age <= 180*60_000 ? '60-180m' : 'over-180m';
  return { product, kind, frameAge };
}
