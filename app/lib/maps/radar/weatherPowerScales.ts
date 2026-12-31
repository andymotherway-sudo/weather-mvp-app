// Provider catalog captured 2026-12-29; see docs/radar-operations.md for evidence.
// https://weatherpower.app/wpcc-render/api/mrms/products
// Values are provider display units, not raw MRMS grid units.
export type WeatherPowerScale = {
  product: string; title: string; units: string; detail: string;
  stops: [number, string][]; ticks: [number, number, number];
};
const scales: Record<string, WeatherPowerScale> = {
  "MESH_Max_30min": {
  "product": "hail",
  "title": "Hail size — 30-minute maximum",
  "units": "in",
  "stops": [
    [
      0.25,
      "#7fdcff"
    ],
    [
      0.5,
      "#2f9bff"
    ],
    [
      0.75,
      "#2fd35a"
    ],
    [
      1,
      "#ffe14a"
    ],
    [
      1.25,
      "#ffb020"
    ],
    [
      1.5,
      "#ff7a1f"
    ],
    [
      1.75,
      "#ff2a2a"
    ],
    [
      2,
      "#c40000"
    ],
    [
      2.5,
      "#ff4fd8"
    ],
    [
      3,
      "#9b30ff"
    ],
    [
      4,
      "#ffffff"
    ]
  ],
  "ticks": [
    0.25,
    2,
    4
  ],
  "detail": "Radar-estimated MESH in inches; 30 minutes ending at frame time. Not a ground report. Missing shading does not confirm no hail."
},
  "MergedReflectivityQCComposite": {
    "product": "composite",
    "title": "Composite reflectivity (national mosaic)",
    "units": "dBZ",
    "stops": [
      [
        5,
        "#04e9e7"
      ],
      [
        10,
        "#019ff4"
      ],
      [
        15,
        "#0300f4"
      ],
      [
        20,
        "#02fd02"
      ],
      [
        25,
        "#01c501"
      ],
      [
        30,
        "#008e00"
      ],
      [
        35,
        "#fdf802"
      ],
      [
        40,
        "#e5bc00"
      ],
      [
        45,
        "#fd9500"
      ],
      [
        50,
        "#fd0000"
      ],
      [
        55,
        "#d40000"
      ],
      [
        60,
        "#bc0000"
      ],
      [
        65,
        "#f800fd"
      ],
      [
        70,
        "#9854c6"
      ],
      [
        75,
        "#fdfdfd"
      ]
    ],
    "detail": "Radar reflectivity · dBZ",
    "ticks": [
      5,
      40,
      75
    ]
  },
  "ReflectivityAtLowestAltitude": {
    "product": "reflectivity",
    "title": "Base reflectivity (national mosaic)",
    "units": "dBZ",
    "stops": [
      [
        5,
        "#04e9e7"
      ],
      [
        10,
        "#019ff4"
      ],
      [
        15,
        "#0300f4"
      ],
      [
        20,
        "#02fd02"
      ],
      [
        25,
        "#01c501"
      ],
      [
        30,
        "#008e00"
      ],
      [
        35,
        "#fdf802"
      ],
      [
        40,
        "#e5bc00"
      ],
      [
        45,
        "#fd9500"
      ],
      [
        50,
        "#fd0000"
      ],
      [
        55,
        "#d40000"
      ],
      [
        60,
        "#bc0000"
      ],
      [
        65,
        "#f800fd"
      ],
      [
        70,
        "#9854c6"
      ],
      [
        75,
        "#fdfdfd"
      ]
    ],
    "detail": "Radar reflectivity · dBZ",
    "ticks": [
      5,
      40,
      75
    ]
  },
  "EchoTop_18": {
    "product": "echotop",
    "title": "Echo tops",
    "units": "kft",
    "stops": [
      [
        5,
        "#4a5a8c"
      ],
      [
        10,
        "#2f9bff"
      ],
      [
        20,
        "#2fd35a"
      ],
      [
        30,
        "#ffe14a"
      ],
      [
        40,
        "#ffb020"
      ],
      [
        45,
        "#ff5a1f"
      ],
      [
        50,
        "#d40000"
      ],
      [
        55,
        "#ff4fd8"
      ],
      [
        60,
        "#b388ff"
      ],
      [
        65,
        "#ffffff"
      ]
    ],
    "detail": "18 dBZ threshold · thousands of feet above mean sea level",
    "ticks": [
      5,
      35,
      65
    ]
  },
  "PrecipRate": {
    "product": "rainrate",
    "title": "Rain rate (radar)",
    "units": "in/hr",
    "stops": [
      [
        0.01,
        "#a8ecff"
      ],
      [
        0.05,
        "#4fb3ff"
      ],
      [
        0.1,
        "#2f7bff"
      ],
      [
        0.25,
        "#2fd35a"
      ],
      [
        0.5,
        "#0f8a3c"
      ],
      [
        1,
        "#ffe14a"
      ],
      [
        1.5,
        "#ffb020"
      ],
      [
        2,
        "#ff5a1f"
      ],
      [
        3,
        "#d40000"
      ],
      [
        4,
        "#ff4fd8"
      ],
      [
        6,
        "#ffffff"
      ]
    ],
    "detail": "Radar-estimated precipitation rate · inches per hour",
    "ticks": [
      0.01,
      3,
      6
    ]
  }
};

export function getWeatherPowerScale(product: string): WeatherPowerScale | null {
  if (product === "RotationTrack30min" || product === "RotationTrackML30min") {
    const midLevel = product === "RotationTrackML30min";
    return {
      product: midLevel ? "rotation-mid" : "rotation",
      title: `${midLevel ? "Mid-level" : "Low-level"} rotation track`,
      units: "s⁻¹",
      ticks: [0.003, 0.012, 0.024],
      stops: [[0.003, "#4fb3ff"], [0.006, "#2fd35a"], [0.012, "#ffe14a"], [0.018, "#ff5a1f"], [0.024, "#d40000"]],
      detail: "30-minute maximum azimuthal-shear track; radar-derived rotation signal, not a tornado detection or warning.",
    };
  }
  const rain = /^MultiSensor_QPE_(01|03|06|12|24|48|72)H_Pass2$/.exec(product);
  if (rain) return {
    product: "rain",
    title: `${Number(rain[1])}h precipitation total`,
    units: "in",
    ticks: [0.01, 5, 10],
    stops: [
      [0.01, "#a8ecff"], [0.1, "#4fb3ff"], [0.25, "#2f7bff"],
      [0.5, "#2fd35a"], [1, "#0f8a3c"], [1.5, "#ffe14a"],
      [2, "#ffb020"], [3, "#ff5a1f"], [4, "#d40000"],
      [6, "#ff4fd8"], [8, "#b388ff"], [10, "#ffffff"],
    ],
    detail: `${Number(rain[1])} hours ending at frame time. Delayed hourly multi-sensor estimate of liquid-equivalent precipitation; not a gauge reading.`,
  };
  return scales[product] ?? null;
}

// Single-site catalog verified 2026-12-30 against immutable renderer/API tiles.
export function getWeatherPowerLevel3Scale(product: string): WeatherPowerScale | null {
  if (product === 'N0B') return {
    ...scales.ReflectivityAtLowestAltitude, product: 'N0B', title: 'Base reflectivity',
    detail: 'Single-site lowest-tilt reflectivity · dBZ',
  };
  // Public catalog and two-station history/tile identity checked 2026-12-30.
  if (product === 'N0C') return {
  "product": "N0C",
  "title": "Correlation coefficient",
  "units": "unitless",
  "stops": [
    [
      0.2,
      "#15154a"
    ],
    [
      0.45,
      "#3838b8"
    ],
    [
      0.6,
      "#6f8cff"
    ],
    [
      0.75,
      "#3fcf7c"
    ],
    [
      0.85,
      "#ffe14a"
    ],
    [
      0.9,
      "#ff9a1f"
    ],
    [
      0.95,
      "#ff3c3c"
    ],
    [
      0.97,
      "#b3005c"
    ],
    [
      1,
      "#ff9ce8"
    ],
    [
      1.05,
      "#ffffff"
    ]
  ],
  "ticks": [
    0.2,
    0.9,
    1.05
  ],
  "detail": "Target consistency in the radar beam; not a confidence percentage. Low values alone do not identify hail or tornado debris."
};
  if (product === 'N0X') return {
  "product": "N0X",
  "title": "Differential reflectivity",
  "units": "dB",
  "stops": [
    [
      -4,
      "#2a2a2a"
    ],
    [
      -2,
      "#5a5a7a"
    ],
    [
      0,
      "#a0a0a0"
    ],
    [
      0.5,
      "#4f9cff"
    ],
    [
      1,
      "#3fcf7c"
    ],
    [
      2,
      "#ffe14a"
    ],
    [
      3,
      "#ff9a1f"
    ],
    [
      4,
      "#ff3c3c"
    ],
    [
      6,
      "#ff4fd8"
    ],
    [
      8,
      "#ffffff"
    ]
  ],
  "ticks": [
    -4,
    0,
    8
  ],
  "detail": "Horizontal versus vertical reflectivity in dB; a particle-shape clue, not rainfall intensity or a stand-alone precipitation classification."
};
  if (product !== 'N0G') return null;
  return {
    product: 'N0G', title: 'Base radial velocity', units: 'kt', ticks: [-120, 0, 120],
    stops: [[-120, '#8cf7ff'], [-80, '#00ff5a'], [-50, '#00d23c'], [-25, '#00a332'],
      [-10, '#2f7a3a'], [-2, '#5a6b5a'], [0, '#666666'], [2, '#6b5a5a'],
      [10, '#8f2f2f'], [25, '#c40000'], [50, '#ff2a2a'], [80, '#ff6b6b'], [120, '#ffb8e0']],
    detail: 'Negative: toward radar · Positive: away. Knots along the beam; not surface wind or storm-relative velocity.',
  };
}
