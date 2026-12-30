import MapLibreGL from '@maplibre/maplibre-react-native';
import React from 'react';

function radarTileSizeForTemplate(template: string) {
  try {
    const size = new URL(template.replace('{z}', '0').replace('{x}', '0').replace('{y}', '0')).searchParams.get('size');
    return size === '512' ? 512 : 256;
  } catch {
    return template.includes('size=512') ? 512 : 256;
  }
}

export function radarTemplateKey(template?: string | null) {
  if (!template) return 'empty';
  let hash = 0;
  for (let i = 0; i < template.length; i += 1) hash = (hash * 33 + template.charCodeAt(i)) | 0;
  return Math.abs(hash).toString(36);
}

export function radarRasterEntries(templates: (string | null)[], opacities: number[], warmTemplates: string[]) {
  const entries = new Map<string, number>();
  for (const template of warmTemplates) entries.set(template, 0.003);
  const active = new Map<string, number>();
  templates.forEach((template, index) => {
    if (!template) return;
    const opacity = Number.isFinite(opacities[index]) ? Math.max(0, Math.min(1, opacities[index])) : 0;
    active.set(template, Math.max(active.get(template) ?? 0, opacity));
  });
  for (const [template, opacity] of active) entries.set(template, opacity);
  // A source must not move between separate preload/visible React lists.
  // Sorting by URL keeps shared native children in the same relative order.
  return [...entries].sort(([a], [b]) => a.localeCompare(b)).map(([template, opacity]) => ({ template, opacity }));
}

export function RadarRasterSources(props: {
  templates: (string | null)[];
  opacities: number[];
  warmTemplates: string[];
  requestMaxZ: number;
  layerMaxZ: number;
  rasterStyle: (opacity: number) => any;
  belowLayerID?: string;
}) {
  return <>{radarRasterEntries(props.templates, props.opacities, props.warmTemplates).map(({ template, opacity }) => {
    const id = radarTemplateKey(template);
    const tileSize = radarTileSizeForTemplate(template);
    return <MapLibreGL.RasterSource key={template} id={`radar-src-${id}`} tileUrlTemplates={[template]} tileSize={tileSize} maxZoomLevel={props.requestMaxZ}>
      <MapLibreGL.RasterLayer id={`radar-lyr-${id}`} sourceID={`radar-src-${id}`} belowLayerID={props.belowLayerID} maxZoomLevel={props.layerMaxZ} style={props.rasterStyle(opacity)} />
    </MapLibreGL.RasterSource>;
  })}</>;
}
