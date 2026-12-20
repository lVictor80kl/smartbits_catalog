// Física Framer Motion centralizada para Smartbits Bento ACTIVO

export const SPRING_FILTER = {
  type: 'spring',
  stiffness: 380,
  damping: 32,
  mass: 0.9,
};

export const SPRING_SLIDER = {
  type: 'spring',
  stiffness: 340,
  damping: 28,
  mass: 0.9,
};

export const SPRING_POP = {
  type: 'spring',
  stiffness: 420,
  damping: 28,
};

export const SPRING_MODAL = {
  type: 'spring',
  stiffness: 360,
  damping: 32,
  mass: 0.9,
};

export const CARD_HOVER = {
  y: -4,
  transition: { type: 'spring', stiffness: 400, damping: 26 },
};

export const BACKDROP_TRANSITION = {
  duration: 0.18,
  ease: 'easeOut',
};
