// Claude model families. The version does not matter: every Opus looks like Opus.
export const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];
export const FAMILY_NAMES = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable', repo: 'Repository' };
/** Default palette per family (and for the repository core). */
export const DEFAULT_PALETTES = { opus: '055', sonnet: '065', haiku: '053', fable: '072', repo: '064' };

export function family(model) {
  return /fable|opus|sonnet|haiku/i.exec(String(model ?? ''))?.[0].toLowerCase() ?? null;
}
