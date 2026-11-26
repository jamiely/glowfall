export const BALL_TYPES = ['comet', 'jawbreaker', 'bouncy', 'sprinkle', 'taffy', 'splitter'] as const;
export type BallType = typeof BALL_TYPES[number];
export const BALLS = {
  comet: { size: 1, speed: 1, trail: [0xfff6de, 0xffd64a], stamp: '' },
  jawbreaker: { size: 1.5, speed: 1, trail: [0xa5e496, 0x78cee8], stamp: 'JAWBREAKER!' },
  bouncy: { size: 1, speed: 1, trail: [0xff5f8f, 0xffb6db], stamp: 'BOUNCY!' },
  sprinkle: { size: 0.6, speed: 1.25, trail: [0xffffff, 0x78cee8, 0xffd64a], stamp: 'SPRINKLE!' },
  taffy: { size: 1, speed: 1, trail: [0xc49aff, 0xffb6db], stamp: 'TAFFY!' },
  splitter: { size: 1, speed: 1, trail: [0xffa45e, 0xffd64a, 0xa5e496], stamp: '' },
} as const;
