/** Interests offered in onboarding and Settings → Personalization. The ids must match the backend's
 *  INTEREST_KEYWORDS (main.py), which seeds memory with a matching product for each. */
export const INTERESTS = [
  { id: 'Building & Construction Sets', desc: 'LEGO, architectural sets, modular bricks' },
  { id: 'Puzzles & Family Board Games', desc: 'Jigsaws, strategy and party games' },
  { id: 'STEM & Learning Toys', desc: 'Robotics, science kits, logic circuits' },
  { id: 'Arts & Creative Crafts', desc: 'Painting, slime, sculpting, DIY kits' },
  { id: 'Pretend Play & Dolls', desc: 'Dolls, action figures, storytelling' },
  { id: 'Vehicles & Action Playsets', desc: 'Die-cast cars, tracks, remote control' },
  { id: 'Outdoor & Active Play', desc: 'Ride-ons, sports sets, outdoor gear' },
] as const
