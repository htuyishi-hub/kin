export const Colors = {
  night:       '#101010',
  ink:         '#1D1D1D',
  inkRaised:   '#292929',
  trust:       '#FFC629',
  trustDim:    '#D99D00',
  trustGlow:   '#FFC62922',
  gold:        '#FFC629',
  goldDim:     '#8C6500',
  bone:        '#F7F5EF',
  boneDim:     '#B7B4AC',
  boneGhost:   '#6F6B63',
  danger:      '#E5534B',
  success:     '#3FB950',
  divider:     '#353535',
  obsidianNavy: '#141414',
  coral:       '#FF6B6B',
  coralDim:    '#E0564C',
  coralGlow:   'rgba(255, 107, 107, 0.35)',
} as const;

export type ColorKey = keyof typeof Colors;

const colors = {
  light: {
    text:              Colors.bone,
    tint:              Colors.trust,
    background:        Colors.night,
    foreground:        Colors.bone,
    card:              Colors.ink,
    cardForeground:    Colors.bone,
    primary:           Colors.trust,
    primaryForeground: Colors.night,
    secondary:         Colors.inkRaised,
    secondaryForeground: Colors.boneDim,
    muted:             Colors.inkRaised,
    mutedForeground:   Colors.boneDim,
    accent:            Colors.gold,
    accentForeground:  Colors.night,
    destructive:       Colors.danger,
    destructiveForeground: Colors.bone,
    border:            Colors.divider,
    input:             Colors.inkRaised,
  },
  radius: 20,
};

export default colors;
