// Claude model families. The version does not matter: every Opus looks like Opus.
export const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];
export const FAMILY_NAMES = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable' };
/** Default palette per family: Opus mountains (051) and Sonnet landscape (058) as asked; Haiku beach, Fable dusk. */
export const DEFAULT_PALETTES = { opus: '051', sonnet: '058', haiku: '074', fable: '059' };

export function family(model) {
  return /fable|opus|sonnet|haiku/i.exec(String(model ?? ''))?.[0].toLowerCase() ?? null;
}
