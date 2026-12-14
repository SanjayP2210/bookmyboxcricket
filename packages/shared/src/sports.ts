/**
 * Sports the platform can host. The initial release enables box cricket only.
 * Sport-specific behaviour must be driven by configuration keyed on these values, never by scattered conditionals.
 */
export const SPORTS = ['box_cricket'] as const;

export type Sport = (typeof SPORTS)[number];

export const SPORT_LABELS: Record<Sport, string> = {
  box_cricket: 'Box Cricket',
};
