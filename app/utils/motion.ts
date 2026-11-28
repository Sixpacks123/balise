/** Spring shared by the board and every animated list. */
export const spring = { type: 'spring', stiffness: 520, damping: 38, mass: 0.8 } as const

/** Props of an animated list item: fades in with a short stagger, slides to its new place, fades out. */
export function listItem(index = 0) {
  return {
    layout: 'position' as const,
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0, transition: { ...spring, delay: Math.min(index, 10) * 0.03 } },
    exit: { opacity: 0, x: -16, transition: { duration: 0.15 } }
  }
}
