/**
 * Track definitions and pseudo-3D math helpers for Buggy Dash.
 */

export const SEGMENT_LENGTH = 200;
export const RUMBLE_LENGTH = 3;
export const ROAD_WIDTH = 1900;
export const TOTAL_LAPS = 3;

export const TRACKS = [
  {
    id: 'coral-cove',
    name: 'Coral Cove',
    description: 'Sunny beach curves with wide sand shoulders.',
    lengthLabel: 'Short',
    palette: {
      skyTop: '#2E86AB',
      skyBottom: '#A8DADC',
      sun: '#FFE69A',
      mountain: '#5E8C8E',
      mountainFar: '#7FA8A8',
      roadLight: '#5C5852',
      roadDark: '#504C47',
      shoulderLight: '#E8D1A7',
      shoulderDark: '#DFC596',
      rumbleLight: '#FBF9F4',
      rumbleDark: '#C63D2B',
      stripe: '#FBF9F4',
      ocean: '#2A7F9E',
    },
    buildLayout() {
      const segs = [];
      addStraight(segs, 35);
      addCurve(segs, 55, 2.2, 18);
      addStraight(segs, 25);
      addCurve(segs, 60, -2.8, -14);
      addHill(segs, 40, 26);
      addCurve(segs, 45, 1.8, -22);
      addStraight(segs, 30);
      addCurve(segs, 55, -2.0, 8);
      addStraight(segs, 35);
      return segs;
    },
    props: { sideA: 'palm', sideB: 'umbrella', rock: 'crab' },
  },
  {
    id: 'volcano-ridge',
    name: 'Volcano Ridge',
    description: 'Sunset canyon sweepers and rolling hills.',
    lengthLabel: 'Medium',
    palette: {
      skyTop: '#3B2F4A',
      skyBottom: '#E07A5F',
      sun: '#F2CC8F',
      mountain: '#5B3E3B',
      mountainFar: '#7D544E',
      roadLight: '#494442',
      roadDark: '#3E3A38',
      shoulderLight: '#9E6240',
      shoulderDark: '#8C5435',
      rumbleLight: '#F2CC8F',
      rumbleDark: '#C63D2B',
      stripe: '#F6E7CB',
      ocean: '#6D3B47',
    },
    buildLayout() {
      const segs = [];
      addStraight(segs, 30);
      addCurve(segs, 50, 3.2, 28);
      addHill(segs, 45, -24);
      addCurve(segs, 65, -3.5, 22);
      addStraight(segs, 25);
      addCurve(segs, 40, 2.8, -18);
      addCurve(segs, 45, -2.6, -12);
      addHill(segs, 40, 32);
      addCurve(segs, 50, 2.4, -26);
      addStraight(segs, 30);
      return segs;
    },
    props: { sideA: 'tiki', sideB: 'rock', rock: 'barrel' },
  },
  {
    id: 'lagoon-circuit',
    name: 'Lagoon Circuit',
    description: 'Fast coastal chicanes and tight hairpins.',
    lengthLabel: 'Long',
    palette: {
      skyTop: '#1D5B79',
      skyBottom: '#78C2AD',
      sun: '#FFF2B2',
      mountain: '#3E6B6B',
      mountainFar: '#5D8A88',
      roadLight: '#565552',
      roadDark: '#4A4946',
      shoulderLight: '#DECBA4',
      shoulderDark: '#D2BC92',
      rumbleLight: '#FBF9F4',
      rumbleDark: '#1E4E8C',
      stripe: '#FBF9F4',
      ocean: '#1B6B93',
    },
    buildLayout() {
      const segs = [];
      addStraight(segs, 35);
      addCurve(segs, 45, -3.4, 15);
      addCurve(segs, 45, 3.6, -15);
      addStraight(segs, 25);
      addHill(segs, 45, 36);
      addCurve(segs, 60, 3.8, -20);
      addStraight(segs, 30);
      addCurve(segs, 55, -3.8, 22);
      addCurve(segs, 40, 2.5, -18);
      addStraight(segs, 30);
      addCurve(segs, 50, -3.0, -10);
      addStraight(segs, 30);
      return segs;
    },
    props: { sideA: 'palm', sideB: 'sign', rock: 'crab' },
  },
];

export function getTrackById(id) {
  return TRACKS.find((t) => t.id === id) || TRACKS[0];
}

function easeIn(a, b, percent) {
  return a + (b - a) * Math.pow(percent, 2);
}

function easeInOut(a, b, percent) {
  return a + (b - a) * (-Math.cos(percent * Math.PI) / 2 + 0.5);
}

function lastY(segs) {
  return segs.length === 0 ? 0 : segs[segs.length - 1].p2.world.y;
}

function addSegment(segs, curve, y) {
  const index = segs.length;
  segs.push({
    index,
    curve,
    p1: { world: { x: 0, y: lastY(segs), z: index * SEGMENT_LENGTH }, camera: {}, screen: {} },
    p2: { world: { x: 0, y, z: (index + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
    colorIndex: Math.floor(index / RUMBLE_LENGTH) % 2,
    boostPadLane: null,
    sprites: [],
  });
}

function addRoad(segs, enter, hold, leave, curve, y) {
  const startY = lastY(segs);
  const endY = startY + y * SEGMENT_LENGTH;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n += 1) {
    addSegment(segs, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  }
  for (let n = 0; n < hold; n += 1) {
    addSegment(segs, curve, easeInOut(startY, endY, (enter + n) / total));
  }
  for (let n = 0; n < leave; n += 1) {
    addSegment(segs, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
}

function addStraight(segs, num = 25) {
  addRoad(segs, num / 2, 0, num / 2, 0, 0);
}

function addCurve(segs, num = 45, curve = 2, height = 0) {
  const enter = Math.round(num * 0.25);
  const leave = Math.round(num * 0.25);
  const hold = num - enter - leave;
  addRoad(segs, enter, hold, leave, curve, height);
}

function addHill(segs, num = 40, height = 25) {
  addRoad(segs, num / 2, 0, num / 2, 0, height);
}

/**
 * Deterministic PRNG so tracks always have consistent scenery and item placements.
 */
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildTrack(trackId) {
  const def = getTrackById(trackId);
  const segments = def.buildLayout();
  const trackLength = segments.length * SEGMENT_LENGTH;

  // Deterministic scenery, boost pads, crates, and hazards
  const seed = trackId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 7);
  const rng = createRng(seed);

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (i > 4 && i < segments.length - 4) {
      // Roadside scenery
      if (i % 6 === 0) {
        seg.sprites.push({
          type: rng() < 0.72 ? def.props.sideA : def.props.sideB,
          offset: -1.45 - rng() * 0.9,
          scale: 0.9 + rng() * 0.4,
        });
      }
      if (i % 7 === 2) {
        seg.sprites.push({
          type: rng() < 0.72 ? def.props.sideA : def.props.sideB,
          offset: 1.45 + rng() * 0.9,
          scale: 0.9 + rng() * 0.4,
        });
      }
    }

    // Boost pads every ~55 segments
    if (i > 20 && i < segments.length - 20 && i % 55 === 0) {
      const lanes = [-0.52, 0, 0.52];
      seg.boostPadLane = lanes[Math.floor(rng() * lanes.length)];
    }

    // Finish arch marker on segment 0
    if (i === 1) {
      seg.sprites.push({ type: 'arch', offset: 0, scale: 1 });
    }
  }

  // Power-up crates in rows across the track
  const items = [];
  for (let i = 34; i < segments.length - 25; i += 72) {
    const laneOffsets = [-0.55, 0, 0.55];
    laneOffsets.forEach((offset) => {
      items.push({
        id: `crate_${i}_${offset}`,
        z: i * SEGMENT_LENGTH,
        x: offset,
        cooldown: 0,
      });
    });
  }

  // On-track hazards near edges/mid lanes
  const hazards = [];
  for (let i = 48; i < segments.length - 28; i += 64) {
    const x = (rng() - 0.5) * 1.15;
    hazards.push({
      id: `haz_${i}`,
      type: def.props.rock,
      z: i * SEGMENT_LENGTH,
      x,
    });
  }

  return {
    id: def.id,
    name: def.name,
    palette: def.palette,
    segments,
    trackLength,
    items,
    hazards,
  };
}

export function findSegmentIndex(track, z) {
  const len = track.segments.length;
  const wrapped = ((z % track.trackLength) + track.trackLength) % track.trackLength;
  return Math.floor(wrapped / SEGMENT_LENGTH) % len;
}

export function wrapZ(z, trackLength) {
  return ((z % trackLength) + trackLength) % trackLength;
}

export function projectPoint(p, cameraX, cameraY, cameraZ, cameraDepth, width, height, roadWidth) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;
  const z = Math.max(1, p.camera.z);
  p.screen.scale = cameraDepth / z;
  p.screen.x = Math.round(width / 2 + (p.screen.scale * p.camera.x * width) / 2);
  p.screen.y = Math.round(height / 2 - (p.screen.scale * p.camera.y * height) / 2);
  p.screen.w = Math.round((p.screen.scale * roadWidth * width) / 2);
}
