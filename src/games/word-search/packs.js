/**
 * Curated explorer packs for Word Search Explorer.
 * Each pack has 3 themed levels with words sized cleanly for 8x8, 10x10, and 12x12 grids.
 */

export const PACKS = [
  {
    id: 'safari',
    name: 'Safari & Savanna',
    description: 'Wildlife, rivers, and camp gear.',
    levels: [
      {
        title: 'Plains',
        words: ['LION', 'ZEBRA', 'GIRAFFE', 'HYENA', 'IMPALA', 'JACKAL', 'ACACIA'],
      },
      {
        title: 'Riverbank',
        words: ['HIPPO', 'HERON', 'REED', 'DELTA', 'OTTER', 'STORK', 'CANOE', 'BANK'],
      },
      {
        title: 'Night Camp',
        words: ['LANTERN', 'TENT', 'EMBER', 'COMPASS', 'STARS', 'SHADOW', 'TRAIL', 'FIRE'],
      },
    ],
  },
  {
    id: 'ocean',
    name: 'Ocean & Coast',
    description: 'Reefs, tides, and open water.',
    levels: [
      {
        title: 'Coral Reef',
        words: ['CORAL', 'CLAM', 'KELP', 'SQUID', 'RAY', 'URCHIN', 'SHELL'],
      },
      {
        title: 'Open Sea',
        words: ['WHALE', 'DOLPHIN', 'TUNA', 'CURRENT', 'WAVE', 'DRIFT', 'BUOY', 'SALT'],
      },
      {
        title: 'Harbor',
        words: ['ANCHOR', 'PIER', 'SAIL', 'MAST', 'KNOT', 'DECK', 'BEACON', 'TIDE'],
      },
    ],
  },
  {
    id: 'sky',
    name: 'Night Sky',
    description: 'Planets, stars, and orbit.',
    levels: [
      {
        title: 'Planets',
        words: ['MARS', 'VENUS', 'EARTH', 'SATURN', 'URANUS', 'JUPITER', 'PLUTO'],
      },
      {
        title: 'Starfield',
        words: ['COMET', 'ORBIT', 'NOVA', 'PULSAR', 'NEBULA', 'MOON', 'GLOW', 'DUST'],
      },
      {
        title: 'Launch',
        words: ['ROCKET', 'CAPSULE', 'RADAR', 'SOLAR', 'SIGNAL', 'PROBE', 'STAGE', 'FUEL'],
      },
    ],
  },
  {
    id: 'kitchen',
    name: 'Kitchen & Spice',
    description: 'Bakery, herbs, and market stalls.',
    levels: [
      {
        title: 'Bakery',
        words: ['BREAD', 'CRUST', 'FLOUR', 'YEAST', 'DOUGH', 'MUFFIN', 'LOAF'],
      },
      {
        title: 'Herbs',
        words: ['BASIL', 'THYME', 'SAGE', 'DILL', 'MINT', 'CUMIN', 'CLOVE', 'PEPPER'],
      },
      {
        title: 'Market',
        words: ['MANGO', 'GUAVA', 'LEMON', 'MELON', 'BERRY', 'OLIVE', 'FIG', 'PEAR'],
      },
    ],
  },
  {
    id: 'cities',
    name: 'World Cities',
    description: 'Streets, transit, and landmarks.',
    levels: [
      {
        title: 'Street',
        words: ['PLAZA', 'ALLEY', 'BRIDGE', 'ARCH', 'SQUARE', 'BENCH', 'GATE'],
      },
      {
        title: 'Transit',
        words: ['METRO', 'TRAM', 'TRAIN', 'TICKET', 'ROUTE', 'FERRY', 'STOP', 'RAIL'],
      },
      {
        title: 'Landmarks',
        words: ['TOWER', 'DOME', 'MUSEUM', 'LIBRARY', 'STATUE', 'PARK', 'HALL', 'SPIRE'],
      },
    ],
  },
];

export function getPackById(id) {
  return PACKS.find((p) => p.id === id) || PACKS[0];
}
