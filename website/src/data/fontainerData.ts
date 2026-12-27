export const APP_VERSION = '1.3.8';
export const GITHUB_REPO = 'hystericmoon/Fontainer';
export const MAC_DMG_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/Fontainer-v${APP_VERSION}-macOS-Universal.dmg`;
export const WIN_EXE_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/Fontainer-v${APP_VERSION}-Windows-x64-Setup.exe`;
export const WEB_APP_URL = 'https://app.fontainer.hahostudio.id';
export const RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
export const FIGMA_PLUGIN_URL = `https://github.com/${GITHUB_REPO}/tree/main/plugins/fontainer-figma`;

export interface SceneMeta {
  id: string;
  code: string;
  label: string;
}

export const SCENES: SceneMeta[] = [
  { id: 'hero', code: '01', label: 'Hero' },
  { id: 'workspace', code: '02', label: 'Workspace' },
  { id: 'os-engine', code: '03', label: 'OS Engine' },
  { id: 'cloud-hub', code: '04', label: 'Cloud Hub' },
  { id: 'type-lab', code: '05', label: 'Type Lab' },
  { id: 'ecosystem', code: '06', label: 'Ecosystem' },
  { id: 'download', code: '07', label: 'Download' },
];

export interface MockFont {
  id: string;
  name: string;
  foundry: string;
  category: 'Serif' | 'Sans' | 'Mono' | 'Display';
  source: string;
  weights: string;
  sample: string;
  fontClass: string;
  active: boolean;
  variable?: boolean;
}

export const MOCK_FONTS: MockFont[] = [
  {
    id: 'instrument-serif',
    name: 'Instrument Serif',
    foundry: 'Google Fonts',
    category: 'Serif',
    source: 'Google',
    weights: 'Regular · Italic',
    sample: 'Editorial clarity & rhythm',
    fontClass: 'swiss-serif italic',
    active: true,
  },
  {
    id: 'plus-jakarta-sans',
    name: 'Plus Jakarta Sans',
    foundry: 'Tokotype',
    category: 'Sans',
    source: 'Google',
    weights: 'Variable 200–800',
    sample: 'Geometric precision for UI',
    fontClass: 'font-sans font-bold tracking-tight',
    active: true,
    variable: true,
  },
  {
    id: 'jetbrains-mono',
    name: 'JetBrains Mono',
    foundry: 'JetBrains',
    category: 'Mono',
    source: 'GitHub',
    weights: 'Variable 400–600',
    sample: '0123456789 !== => fn()',
    fontClass: 'swiss-mono',
    active: false,
    variable: true,
  },
  {
    id: 'fraunces',
    name: 'Fraunces',
    foundry: 'Undercase Type',
    category: 'Display',
    source: 'Fontshare',
    weights: 'Variable 200–900',
    sample: 'Soft optical display curves',
    fontClass: 'font-semibold',
    active: true,
    variable: true,
  },
  {
    id: 'archivo-grotesk',
    name: 'Archivo Black',
    foundry: 'Omnibus-Type',
    category: 'Sans',
    source: 'Adobe Kit',
    weights: 'Heavy · Regular',
    sample: 'Swiss poster headlines',
    fontClass: 'font-sans font-extrabold tracking-tight',
    active: false,
  },
  {
    id: 'ibm-plex-mono',
    name: 'Specimen Grotesk',
    foundry: 'Local Folder',
    category: 'Sans',
    source: 'Drive',
    weights: '5 Styles · OTF',
    sample: 'Zero-copy local activation',
    fontClass: 'font-sans font-medium',
    active: true,
  },
];

export interface CloudProviderItem {
  id: string;
  code: string;
  name: string;
  badge: string;
  summary: string;
  mechanics: string[];
  specimen: string;
  specimenStyle: 'serif' | 'sans' | 'mono';
  metaLabel: string;
}

export const CLOUD_PROVIDERS: CloudProviderItem[] = [
  {
    id: 'google',
    code: '01',
    name: 'Google Fonts',
    badge: 'Auto-Refresh',
    summary: 'Full catalog cached locally with stale-cache detection and automatic style replacement.',
    mechanics: [
      'Tracks .google_styles_v1 marker so outdated single-weight files refresh automatically.',
      'Unregisters replaced OS font files cleanly before installing updated weights.',
      'Instant web preview powered by fontPreviewScheduler.ts.',
    ],
    specimen: 'Aa Gg & 01',
    specimenStyle: 'serif',
    metaLabel: 'Catalog + OS Install',
  },
  {
    id: 'adobe',
    code: '02',
    name: 'Adobe Fonts + Core Sync',
    badge: 'Core Sync Check',
    summary: 'Connect Adobe Kits directly and verify local Creative Cloud Core Sync entitlements.',
    mechanics: [
      'Import Adobe Typekit IDs with custom kit naming for client projects.',
      'Built-in AdobeCoreSyncHint warns when entitlements.xml needs a Creative Cloud refresh.',
      'Preview kits directly in the Inspector without manual font downloads.',
    ],
    specimen: 'Kk Rr §',
    specimenStyle: 'sans',
    metaLabel: 'Typekit + Entitlement Check',
  },
  {
    id: 'fontshare',
    code: '03',
    name: 'Fontshare',
    badge: 'Open Commercial',
    summary: 'Browse and preview Indian Type Foundry releases alongside your local library.',
    mechanics: [
      'Live CSS stylesheet loading for every Fontshare slug and weight pair.',
      'Filter by Serif, Sans, Display, or Variable axes in one unified view.',
      'Activate or compare directly against Google Fonts in 2× Compare mode.',
    ],
    specimen: 'Ss Bb fl',
    specimenStyle: 'sans',
    metaLabel: 'Direct Web + Desktop Sync',
  },
  {
    id: 'indie',
    code: '04',
    name: 'Indie Foundries',
    badge: 'Curated',
    summary: 'Keep independent open-source and trial foundry releases organized in one place.',
    mechanics: [
      'Tag commercial vs trial licenses with Inspector notes and custom tags.',
      'Group foundry releases into Smart Lists automatically by style or tag.',
      'Compare kerning and x-height across indie releases side by side.',
    ],
    specimen: 'Æ Œ fi',
    specimenStyle: 'serif',
    metaLabel: 'Tags + Notes + Smart Lists',
  },
  {
    id: 'github',
    code: '05',
    name: 'GitHub Repos',
    badge: 'Direct Import',
    summary: 'Paste any open-source GitHub font repository URL to pull type families straight in.',
    mechanics: [
      'Scans repo releases and font directories without manual zip extraction.',
      'Great for fast-moving variable fonts like Inter, Geist, or JetBrains Mono.',
      'Tracks source library badge so updates stay predictable.',
    ],
    specimen: 'fn() => {}',
    specimenStyle: 'mono',
    metaLabel: 'Repo URL Import',
  },
  {
    id: 'drive',
    code: '06',
    name: 'Google Drive Zero-Copy',
    badge: 'Zero-Copy',
    summary: 'Stream client font folders from Google Drive or activate local Drive mirrors without duplicating files.',
    mechanics: [
      'Sign in with Google to browse and batch-import remote font files.',
      'Zero-copy activation registers directly from your local Google Drive mirror folder.',
      'Saves gigabytes of duplicate storage across agency machines.',
    ],
    specimen: '02 Drive',
    specimenStyle: 'mono',
    metaLabel: 'OAuth + Local Mirror',
  },
  {
    id: 'watched',
    code: '07',
    name: 'Watched Folders',
    badge: 'Local OS',
    summary: 'Point Fontainer at project directories or scan system fonts natively via Rust.',
    mechanics: [
      'Native macOS/Windows folder picker via Tauri v2 dialog plugin.',
      'Detects OTF, TTF, WOFF, and WOFF2 families with PostScript names and file sizes.',
      'Duplicate Finder flags redundant files before they slow down design tools.',
    ],
    specimen: '/Fonts/26',
    specimenStyle: 'mono',
    metaLabel: 'Native System Scan',
  },
];

export interface OpenTypeOption {
  key: 'liga' | 'dlig' | 'tnum' | 'onum' | 'smcp' | 'zero';
  code: string;
  label: string;
  sample: string;
}

export const OPENTYPE_OPTIONS: OpenTypeOption[] = [
  { key: 'liga', code: 'liga', label: 'Standard Ligatures', sample: 'fi fl' },
  { key: 'dlig', code: 'dlig', label: 'Discretionary', sample: 'st ct' },
  { key: 'tnum', code: 'tnum', label: 'Tabular Figures', sample: '0198' },
  { key: 'onum', code: 'onum', label: 'Oldstyle Figures', sample: '1984' },
  { key: 'smcp', code: 'smcp', label: 'Small Caps', sample: 'Caps' },
  { key: 'zero', code: 'zero', label: 'Slashed Zero', sample: '0O0' },
];

export const GLYPH_INSPECTOR_SET = Array.from(
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ&§¶0123456789ÆŒß!?,.:;—/%@*+',
);

export interface PairingPreset {
  id: 'saas' | 'editorial' | 'brand' | 'docs';
  label: string;
  heading: string;
  headingClass: string;
  headingSample: string;
  body: string;
  bodyClass: string;
  bodySample: string;
  rationale: string;
  css: string;
}

export const PAIRING_PRESETS: PairingPreset[] = [
  {
    id: 'saas',
    label: 'SaaS & UI',
    heading: 'Plus Jakarta Sans',
    headingClass: 'font-sans font-extrabold tracking-tight',
    headingSample: 'Ship type cleanly.',
    body: 'JetBrains Mono',
    bodyClass: 'swiss-mono',
    bodySample: 'v1.3.8 · 60fps · active: 48 fonts',
    rationale: 'Crisp geometric sans anchors headings while tabular mono keeps metrics aligned.',
    css: `:root {\n  --font-heading: 'Plus Jakarta Sans', sans-serif;\n  --font-mono: 'JetBrains Mono', monospace;\n}`,
  },
  {
    id: 'editorial',
    label: 'Editorial',
    heading: 'Instrument Serif',
    headingClass: 'swiss-serif italic',
    headingSample: 'Form follows legibility.',
    body: 'Plus Jakarta Sans',
    bodyClass: 'font-sans',
    bodySample: 'High-contrast serif headlines paired with open sans body text for long reading.',
    rationale: 'Sharp editorial contrast with balanced x-heights at small reading sizes.',
    css: `:root {\n  --font-heading: 'Instrument Serif', serif;\n  --font-body: 'Plus Jakarta Sans', sans-serif;\n}`,
  },
  {
    id: 'brand',
    label: 'Brand & Hero',
    heading: 'Fraunces',
    headingClass: 'font-bold',
    headingSample: 'Crafted in ink.',
    body: 'Plus Jakarta Sans',
    bodyClass: 'font-sans',
    bodySample: 'Warm optical softness in display sizes grounded by crisp utility captions.',
    rationale: 'Expressive display presence without sacrificing clarity in buttons and navigation.',
    css: `:root {\n  --font-heading: 'Fraunces', serif;\n  --font-body: 'Plus Jakarta Sans', sans-serif;\n}`,
  },
  {
    id: 'docs',
    label: 'Docs & Tech',
    heading: 'JetBrains Mono',
    headingClass: 'swiss-mono font-semibold',
    headingSample: 'font-feature-settings',
    body: 'Plus Jakarta Sans',
    bodyClass: 'font-sans',
    bodySample: 'Clear technical headings make API specs and design-system docs quick to scan.',
    rationale: 'Monospace headers distinguish technical tokens immediately from prose.',
    css: `:root {\n  --font-heading: 'JetBrains Mono', monospace;\n  --font-body: 'Plus Jakarta Sans', sans-serif;\n}`,
  },
];
