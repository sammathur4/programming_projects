// Stable anatomy taxonomy/data contract. Asset IDs must map to these regions.
// Do not invent subdivisions unsupported by the selected licensed asset.

export const METRICS = [
  { id: 'volume', label: 'Training volume', unit: 'kg' },
  { id: 'sets', label: 'Working sets', unit: 'sets' },
  { id: 'frequency', label: 'Training frequency', unit: 'sessions' },
  { id: 'recency', label: 'Last trained', unit: 'days' },
];

export const RANGES = [
  { id: '7d', label: '7 days', days: 7 },
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
  { id: '1y', label: '1 year', days: 365 },
  { id: 'all', label: 'All time', days: null },
];

// Required taxonomy. Left/right IDs are the stable contract for a future asset.
export const MUSCLES = [
  { id: 'pectoralis_major', label: 'Pectoralis major', group: 'Chest', view: 'front', sides: ['left', 'right'] },
  { id: 'anterior_deltoid', label: 'Anterior deltoid', group: 'Shoulders', view: 'front', sides: ['left', 'right'] },
  { id: 'lateral_deltoid', label: 'Lateral deltoid', group: 'Shoulders', view: 'front', sides: ['left', 'right'] },
  { id: 'posterior_deltoid', label: 'Posterior deltoid', group: 'Shoulders', view: 'back', sides: ['left', 'right'] },
  { id: 'trapezius', label: 'Trapezius', group: 'Back', view: 'back', sides: ['left', 'right'] },
  { id: 'latissimus_dorsi', label: 'Latissimus dorsi', group: 'Back', view: 'back', sides: ['left', 'right'] },
  { id: 'rhomboids', label: 'Rhomboids', group: 'Back', view: 'back', sides: ['left', 'right'] },
  { id: 'erector_spinae', label: 'Spinal erectors', group: 'Back', view: 'back', sides: ['left', 'right'] },
  { id: 'biceps', label: 'Biceps', group: 'Arms', view: 'front', sides: ['left', 'right'] },
  { id: 'triceps', label: 'Triceps', group: 'Arms', view: 'back', sides: ['left', 'right'] },
  { id: 'forearms', label: 'Forearms', group: 'Arms', view: 'front', sides: ['left', 'right'] },
  { id: 'rectus_abdominis', label: 'Rectus abdominis', group: 'Core', view: 'front', sides: ['center'] },
  { id: 'obliques', label: 'Obliques', group: 'Core', view: 'front', sides: ['left', 'right'] },
  { id: 'gluteus_maximus', label: 'Gluteus maximus', group: 'Hips', view: 'back', sides: ['left', 'right'] },
  { id: 'adductors', label: 'Adductors', group: 'Hips', view: 'front', sides: ['left', 'right'] },
  { id: 'abductors', label: 'Abductors', group: 'Hips', view: 'front', sides: ['left', 'right'] },
  { id: 'quadriceps', label: 'Quadriceps', group: 'Legs', view: 'front', sides: ['left', 'right'] },
  { id: 'hamstrings', label: 'Hamstrings', group: 'Legs', view: 'back', sides: ['left', 'right'] },
  { id: 'calves', label: 'Calves', group: 'Legs', view: 'back', sides: ['left', 'right'] },
];

export const MUSCLE_BY_ID = Object.fromEntries(MUSCLES.map((m) => [m.id, m]));
export const MUSCLE_GROUPS = [...new Set(MUSCLES.map((m) => m.group))];

// Normalize legacy/free-form exercise muscle strings to taxonomy IDs.
// Returns array because a coarse label can map to multiple specific regions.
export function normalizeMuscle(raw) {
  const k = String(raw || '').toLowerCase().trim();
  if (!k) return [];
  if (k.includes('pector') || k.includes('chest')) return ['pectoralis_major'];
  if (k.includes('front delt') || k.includes('anterior delt')) return ['anterior_deltoid'];
  if (k.includes('lateral delt') || k.includes('side delt') || k.includes('middle delt')) return ['lateral_deltoid'];
  if (k.includes('rear delt') || k.includes('posterior delt')) return ['posterior_deltoid'];
  if (k.includes('shoulder') || k.includes('delt')) return ['anterior_deltoid', 'lateral_deltoid', 'posterior_deltoid'];
  if (k.includes('trap')) return ['trapezius'];
  if (k.includes('lat')) return ['latissimus_dorsi'];
  if (k.includes('rhomboid')) return ['rhomboids'];
  if (k.includes('erector') || k.includes('spinal') || k.includes('lower back')) return ['erector_spinae'];
  if (k.includes('back')) return ['latissimus_dorsi', 'trapezius', 'rhomboids'];
  if (k.includes('bicep')) return ['biceps'];
  if (k.includes('tricep')) return ['triceps'];
  if (k.includes('forearm')) return ['forearms'];
  if (k.includes('abdom') || k.includes('rectus') || k === 'abs' || k.includes('abs')) return ['rectus_abdominis'];
  if (k.includes('oblique')) return ['obliques'];
  if (k.includes('core')) return ['rectus_abdominis', 'obliques'];
  if (k.includes('glute')) return ['gluteus_maximus'];
  if (k.includes('adduct')) return ['adductors'];
  if (k.includes('abduct')) return ['abductors'];
  if (k.includes('hip')) return ['gluteus_maximus', 'adductors', 'abductors'];
  if (k.includes('quad')) return ['quadriceps'];
  if (k.includes('ham')) return ['hamstrings'];
  if (k.includes('calf') || k.includes('calves')) return ['calves'];
  if (k.includes('leg')) return ['quadriceps', 'hamstrings', 'calves'];
  if (k.includes('arm')) return ['biceps', 'triceps', 'forearms'];
  return [];
}

export function muscleLabel(id) {
  return MUSCLE_BY_ID[id]?.label || id;
}
