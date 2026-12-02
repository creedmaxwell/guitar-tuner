export interface UgSearchResultItem {
  id: number;
  songName: string;
  artistName: string;
  type: 'Chords' | 'Tabs' | 'Ukulele Chords';
  instrumentGroup: 'guitar' | 'ukulele';
  tabUrl: string;
  rating: number;
  votes: number;
  version: number;
  difficulty?: string;
  tonality?: string;
  isAcoustic: boolean;
  versionDescription?: string;
}

export interface UgTabTuningResult {
  id: number | null;
  songTitle: string;
  artist: string;
  tabType: string;
  instrumentGroup: 'guitar' | 'ukulele';
  tabUrl: string;
  tuningName: string;
  tuningValue: string;
  inferredStandard: boolean;
  capo?: number;
  tonality?: string;
  difficulty?: string;
  rating?: number;
  votes?: number;
}

const ALLOWED_FREE_TAB_TYPES = new Set(['Chords', 'Tabs', 'Ukulele Chords']);

/** Decode common HTML entities present inside Ultimate Guitar's data-content attribute. */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    );
}

/** Validate and normalize an Ultimate Guitar tab URL (prevents SSRF). */
export function validateUltimateGuitarTabUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Tab URL is required.');
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP(S) Ultimate Guitar URLs are supported.');
  }

  if (parsed.hostname !== 'tabs.ultimate-guitar.com') {
    throw new Error('URL must point to tabs.ultimate-guitar.com.');
  }

  if (!parsed.pathname.startsWith('/tab/')) {
    throw new Error('URL must be an Ultimate Guitar tab page (/tab/...).');
  }

  parsed.protocol = 'https:';
  parsed.hash = '';
  return parsed.toString();
}

/** Extract the parsed JSON object from Ultimate Guitar's `<div class="js-store" data-content="...">`. */
export function extractJsStore(html: string): Record<string, unknown> {
  const match =
    /<div[^>]+class=["'][^"']*\bjs-store\b[^"']*["'][^>]+data-content=["']([^"']+)["']/i.exec(
      html,
    ) ??
    /<div[^>]+data-content=["']([^"']+)["'][^>]+class=["'][^"']*\bjs-store\b[^"']*["']/i.exec(
      html,
    );

  if (!match?.[1]) {
    throw new Error(
      'Could not find Ultimate Guitar data payload on the page. The page structure may have changed or access was blocked.',
    );
  }

  try {
    return JSON.parse(decodeHtmlEntities(match[1])) as Record<string, unknown>;
  } catch {
    throw new Error('Failed to parse Ultimate Guitar JSON store.');
  }
}

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
}

function parseCapo(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw <= 12) {
    return raw;
  }
  if (typeof raw === 'string') {
    const m = /\d+/.exec(raw);
    if (m) {
      const n = Number.parseInt(m[0], 10);
      if (n > 0 && n <= 12) return n;
    }
  }
  return undefined;
}

/** Parse search results from Ultimate Guitar's search page HTML. */
export function parseUgSearchHtml(
  html: string,
  filterGroup?: 'guitar' | 'ukulele',
): UgSearchResultItem[] {
  const root = extractJsStore(html);
  const store = asObj(root.store);
  const page = asObj(store.page);
  const data = asObj(page.data);
  const rawResults = Array.isArray(data.results) ? data.results : [];

  const items: UgSearchResultItem[] = [];
  const seenUrls = new Set<string>();

  for (const entry of rawResults) {
    const r = asObj(entry);
    // Skip paid/official marketing stubs that don't expose free tab pages
    if (r.marketing_type) continue;

    const type = typeof r.type === 'string' ? r.type : '';
    if (!ALLOWED_FREE_TAB_TYPES.has(type)) continue;

    const tabUrl = typeof r.tab_url === 'string' ? r.tab_url : '';
    if (!tabUrl.startsWith('https://tabs.ultimate-guitar.com/tab/')) continue;
    if (seenUrls.has(tabUrl)) continue;
    seenUrls.add(tabUrl);

    const instrumentGroup: 'guitar' | 'ukulele' =
      type === 'Ukulele Chords' ? 'ukulele' : 'guitar';

    if (filterGroup && instrumentGroup !== filterGroup) continue;

    const recording = asObj(r.recording);
    const votes = typeof r.votes === 'number' ? r.votes : 0;
    const rating = typeof r.rating === 'number' ? Math.round(r.rating * 100) / 100 : 0;

    items.push({
      id: typeof r.id === 'number' ? r.id : items.length + 1,
      songName: typeof r.song_name === 'string' ? r.song_name : 'Unknown Song',
      artistName: typeof r.artist_name === 'string' ? r.artist_name : 'Unknown Artist',
      type: type as UgSearchResultItem['type'],
      instrumentGroup,
      tabUrl,
      rating,
      votes,
      version: typeof r.version === 'number' ? r.version : 1,
      difficulty:
        typeof r.difficulty === 'string' && r.difficulty.trim()
          ? r.difficulty.trim()
          : undefined,
      tonality:
        typeof r.tonality_name === 'string' && r.tonality_name.trim()
          ? r.tonality_name.trim()
          : undefined,
      isAcoustic: recording.is_acoustic === 1 || recording.is_acoustic === true,
      versionDescription:
        typeof r.version_description === 'string' && r.version_description.trim()
          ? r.version_description.trim()
          : undefined,
    });
  }

  // Sort high-confidence community tabs to top (combining votes + rating while keeping Chords/Tabs accessible)
  items.sort((a, b) => {
    const scoreA = a.rating * Math.log10(10 + a.votes);
    const scoreB = b.rating * Math.log10(10 + b.votes);
    return scoreB - scoreA;
  });

  return items.slice(0, 25);
}

/** Parse exact song metadata, tuning, and capo from an Ultimate Guitar tab page HTML. */
export function parseUgTabHtml(html: string, requestedUrl: string): UgTabTuningResult {
  const root = extractJsStore(html);
  const store = asObj(root.store);
  const page = asObj(store.page);
  const data = asObj(page.data);

  const tab = asObj(data.tab);
  const tabView = asObj(data.tab_view);
  const meta = asObj(tabView.meta);
  const tuningObj = asObj(meta.tuning);

  const songTitle =
    typeof tab.song_name === 'string' && tab.song_name.trim()
      ? tab.song_name.trim()
      : 'Imported Song';
  const artist =
    typeof tab.artist_name === 'string' && tab.artist_name.trim()
      ? tab.artist_name.trim()
      : 'Unknown Artist';
  const tabType = typeof tab.type === 'string' ? tab.type : 'Chords';
  const instrumentGroup: 'guitar' | 'ukulele' =
    tabType.toLowerCase().includes('ukulele') ? 'ukulele' : 'guitar';

  const explicitValue =
    typeof tuningObj.value === 'string' && tuningObj.value.trim()
      ? tuningObj.value.trim()
      : '';
  const explicitName =
    typeof tuningObj.name === 'string' && tuningObj.name.trim()
      ? tuningObj.name.trim()
      : '';

  const inferredStandard = !explicitValue;
  const tuningValue = explicitValue
    ? explicitValue
    : instrumentGroup === 'ukulele'
      ? 'G4 C4 E4 A4'
      : 'E A D G B E';

  const tuningName = explicitName
    ? explicitName
    : instrumentGroup === 'ukulele'
      ? 'Standard (High-G)'
      : 'Standard';

  const capo = parseCapo(meta.capo);
  const tonality =
    typeof meta.tonality === 'string' && meta.tonality.trim()
      ? meta.tonality.trim()
      : typeof tab.tonality_name === 'string' && tab.tonality_name.trim()
        ? tab.tonality_name.trim()
        : undefined;

  return {
    id: typeof tab.id === 'number' ? tab.id : null,
    songTitle,
    artist,
    tabType,
    instrumentGroup,
    tabUrl: typeof tab.tab_url === 'string' ? tab.tab_url : requestedUrl,
    tuningName,
    tuningValue,
    inferredStandard,
    capo,
    tonality,
    difficulty:
      typeof meta.difficulty === 'string' && meta.difficulty.trim()
        ? meta.difficulty.trim()
        : undefined,
    rating: typeof tab.rating === 'number' ? Math.round(tab.rating * 100) / 100 : undefined,
    votes: typeof tab.votes === 'number' ? tab.votes : undefined,
  };
}
