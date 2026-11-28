/** Spring shared by the board and every animated list. */
export const spring = { type: 'spring', stiffness: 520, damping: 38, mass: 0.8 } as const

/**
 * Props of an animated list item: fades in with a short stagger, slides to its new place, fades out.
 * Items enter from above and leave to the left: an offset down or right would overflow the list for a frame and flash a scrollbar.
 */
export function listItem(index = 0) {
  return {
    layout: 'position' as const,
    initial: { opacity: 0, y: -6 },
    animate: { opacity: 1, y: 0, transition: { ...spring, delay: Math.min(index, 10) * 0.03 } },
    exit: { opacity: 0, x: -16, transition: { duration: 0.15 } }
  }
}
