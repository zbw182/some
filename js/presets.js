/**
 * 36 Curated Somé (染め) Palette Presets
 * Carefully tuned in perceptual shadow -> midtone -> highlight progression.
 * Categories: Cinematic, Noir & Neon, Film Stock, Moody, Editorial, Vibrant
 */

export const PRESET_CATEGORIES = [
  'All',
  'Cinematic',
  'Noir & Neon',
  'Film Stock',
  'Moody',
  'Editorial',
  'Vibrant',
];

export const SOME_PRESETS = [
  // --- CINEMATIC (6) ---
  {
    id: 'teal-amber',
    name: 'Teal & Amber',
    category: 'Cinematic',
    tagline: 'Blockbuster split-tone cinema',
    colors: ['#0B1F28', '#174957', '#3D7A7E', '#D18243', '#F5D6A7'],
  },
  {
    id: 'dune-ochre',
    name: 'Dune Ochre',
    category: 'Cinematic',
    tagline: 'Sun-bleached desert epic',
    colors: ['#1E140E', '#543521', '#9C6639', '#D69E60', '#F4DFB8'],
  },
  {
    id: 'blade-amber',
    name: '2049 Haze',
    category: 'Cinematic',
    tagline: 'Smoggy orange & slate noir',
    colors: ['#14181E', '#363C42', '#824C2B', '#D97B30', '#F7C983'],
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour',
    category: 'Cinematic',
    tagline: 'Warm dusk sunlight glow',
    colors: ['#21151B', '#593335', '#A85C42', '#E59A5C', '#FBE4B4'],
  },
  {
    id: 'nordic-thriller',
    name: 'Nordic Mist',
    category: 'Cinematic',
    tagline: 'Crisp Scandinavian slate blue',
    colors: ['#0E171E', '#233845', '#4D6A79', '#8DA7B3', '#D9E4E8'],
  },
  {
    id: 'matrix-emerald',
    name: 'Emerald Frame',
    category: 'Cinematic',
    tagline: 'Phosphor green sci-fi tint',
    colors: ['#07140E', '#133B2A', '#2B6E4F', '#68AB7C', '#CBE8CF'],
  },

  // --- NOIR & NEON (6) ---
  {
    id: 'neon-afterglow',
    name: 'Neon Afterglow',
    category: 'Noir & Neon',
    tagline: 'Electric violet & hot magenta',
    colors: ['#110B22', '#35175C', '#7C298C', '#E0448A', '#FFB5D6'],
  },
  {
    id: 'tokyo-rain',
    name: 'Tokyo Rain',
    category: 'Noir & Neon',
    tagline: 'Midnight cyan & neon coral',
    colors: ['#0B1020', '#162F54', '#1F6C8A', '#E34E6B', '#FFD2C9'],
  },
  {
    id: 'cyber-pulse',
    name: 'Cyber Pulse',
    category: 'Noir & Neon',
    tagline: 'Synthwave indigo & laser teal',
    colors: ['#0F0A1E', '#291D59', '#5A32A3', '#23B5C9', '#B9F7FF'],
  },
  {
    id: 'silver-noir',
    name: 'Silver Noir',
    category: 'Noir & Neon',
    tagline: 'High-contrast monochrome selenium',
    colors: ['#0A0B0D', '#272A30', '#585D66', '#9CA3AE', '#ECEFF4'],
  },
  {
    id: 'crimson-noir',
    name: 'Crimson Noir',
    category: 'Noir & Neon',
    tagline: 'Shadowy charcoal & blood red',
    colors: ['#0E0B0E', '#2E161C', '#751D2B', '#C93842', '#F5C4BE'],
  },
  {
    id: 'ultraviolet-dusk',
    name: 'Ultraviolet Dusk',
    category: 'Noir & Neon',
    tagline: 'Deep twilight & amber neon',
    colors: ['#100E24', '#2F2563', '#664396', '#D67C56', '#FAD6A5'],
  },

  // --- FILM STOCK (6) ---
  {
    id: 'portra-400',
    name: 'Portra Warmth',
    category: 'Film Stock',
    tagline: 'Natural skin & creamy highlights',
    colors: ['#241D1B', '#594840', '#9E7F6B', '#D4B094', '#F4E5D2'],
  },
  {
    id: 'cinestill-800t',
    name: 'Tungsten 800T',
    category: 'Film Stock',
    tagline: 'Cool night shadows & halation glow',
    colors: ['#0D1821', '#1D3E4E', '#427A82', '#D46E5A', '#F7D5B8'],
  },
  {
    id: 'fuji-eternal',
    name: 'Fuji Eterna',
    category: 'Film Stock',
    tagline: 'Muted cinema greens & soft tones',
    colors: ['#151E1D', '#324743', '#617A70', '#A3B09E', '#E3E6DB'],
  },
  {
    id: 'kodachrome-64',
    name: 'Kodachrome 64',
    category: 'Film Stock',
    tagline: 'Rich archival reds & warm yellow',
    colors: ['#1E1412', '#522922', '#A14630', '#D99345', '#F5DFB0'],
  },
  {
    id: 'velvia-vivid',
    name: 'Velvia Slide',
    category: 'Film Stock',
    tagline: 'Saturated landscape transparency',
    colors: ['#121829', '#23426B', '#2F7D73', '#D47B46', '#F7DC9E'],
  },
  {
    id: 'super-8-vintage',
    name: 'Super 8 Fade',
    category: 'Film Stock',
    tagline: 'Nostalgic warm analog home movie',
    colors: ['#261D17', '#5E4735', '#9E7B56', '#D2B382', '#F2E5C6'],
  },

  // --- MOODY (6) ---
  {
    id: 'pine-mist',
    name: 'Pine & Fog',
    category: 'Moody',
    tagline: 'Deep forest evergreen & stone',
    colors: ['#0D1814', '#203B31', '#456355', '#8A9E8E', '#D8E0D5'],
  },
  {
    id: 'velvet-espresso',
    name: 'Velvet Espresso',
    category: 'Moody',
    tagline: 'Dark roast bronze & cream',
    colors: ['#17100D', '#3D2920', '#755240', '#B38E72', '#EAD9C5'],
  },
  {
    id: 'midnight-ocean',
    name: 'Abyssal Blue',
    category: 'Moody',
    tagline: 'Submerged cobalt & seafoam',
    colors: ['#08121E', '#132D4A', '#26577C', '#5C93B0', '#C5DFE8'],
  },
  {
    id: 'stormy-plum',
    name: 'Stormy Plum',
    category: 'Moody',
    tagline: 'Overcast aubergine & silver rose',
    colors: ['#19111C', '#3F2845', '#734C73', '#B08BA8', '#E8DAE4'],
  },
  {
    id: 'moss-copper',
    name: 'Moss & Copper',
    category: 'Moody',
    tagline: 'Earthy olive & oxidized bronze',
    colors: ['#141810', '#333D26', '#69663B', '#B8834F', '#E8D2B0'],
  },
  {
    id: 'slate-ash',
    name: 'Basalt Ash',
    category: 'Moody',
    tagline: 'Volcanic charcoal & warm ivory',
    colors: ['#141517', '#33363B', '#66696E', '#A8A59E', '#E8E3D9'],
  },

  // --- EDITORIAL (6) ---
  {
    id: 'wes-pastel',
    name: 'Grand Hotel',
    category: 'Editorial',
    tagline: 'Storybook blush, mint & butter',
    colors: ['#2E2129', '#754C61', '#D47B86', '#9BC7B8', '#F7E7C4'],
  },
  {
    id: 'paris-linen',
    name: 'Paris Linen',
    category: 'Editorial',
    tagline: 'Minimalist taupe & soft alabaster',
    colors: ['#26211E', '#574D46', '#8E8176', '#C7BCB0', '#F2EDE6'],
  },
  {
    id: 'terracotta-sun',
    name: 'Terracotta Sun',
    category: 'Editorial',
    tagline: 'Mediterranean clay & sage',
    colors: ['#241612', '#663426', '#BA5E41', '#D4A57B', '#F2E4CE'],
  },
  {
    id: 'vogue-matcha',
    name: 'Matcha Studio',
    category: 'Editorial',
    tagline: 'High-fashion sage & cream',
    colors: ['#1B241A', '#3E523A', '#738C68', '#B8C4A3', '#EFF0E1'],
  },
  {
    id: 'cobalt-gallery',
    name: 'Klein Gallery',
    category: 'Editorial',
    tagline: 'Modernist ultramarine & chalk',
    colors: ['#0E1433', '#1B348A', '#3B64C9', '#99B2E8', '#EEF2FA'],
  },
  {
    id: 'rose-quartz',
    name: 'Rosewood',
    category: 'Editorial',
    tagline: 'Soft dusty rose & champagne',
    colors: ['#26161B', '#613945', '#A86B78', '#D9A7AE', '#F7E6E4'],
  },

  // --- VIBRANT (6) ---
  {
    id: 'miami-vice',
    name: 'Miami Sunset',
    category: 'Vibrant',
    tagline: 'Electric aqua & flamingo pink',
    colors: ['#13122E', '#2B3E78', '#24A8B8', '#F26B8A', '#FFE0A3'],
  },
  {
    id: 'citrus-pop',
    name: 'Citrus Pop',
    category: 'Vibrant',
    tagline: 'Tangerine punch & cobalt pop',
    colors: ['#141B38', '#2A4A8C', '#E8602C', '#F5A623', '#FFF0B8'],
  },
  {
    id: 'tropical-lagoon',
    name: 'Lagoon Breeze',
    category: 'Vibrant',
    tagline: 'Turquoise water & warm sand',
    colors: ['#0A2129', '#125B6B', '#22A3A8', '#7ED4C8', '#F7E7C6'],
  },
  {
    id: 'aurora-borealis',
    name: 'Aurora Borealis',
    category: 'Vibrant',
    tagline: 'Polar violet & emerald ribbon',
    colors: ['#0D1026', '#25265E', '#287D7D', '#52D49B', '#D0FCE8'],
  },
  {
    id: 'marigold-fiesta',
    name: 'Marigold Bloom',
    category: 'Vibrant',
    tagline: 'Radiant saffron & magenta spice',
    colors: ['#260F1D', '#6E1E42', '#C9424B', '#F09D2E', '#FCE59A'],
  },
  {
    id: 'hyper-lilac',
    name: 'Hyper Lilac',
    category: 'Vibrant',
    tagline: 'Dreamy lavender & electric peach',
    colors: ['#1A1333', '#49358A', '#8B6FD1', '#F09C8C', '#FCE6D8'],
  },
];
