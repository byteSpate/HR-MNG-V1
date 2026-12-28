/** Finds the places a guide lights up: elements with `data-guide="name"`. */

/** A table draws its rows twice, for a wide and a narrow screen. Only one of them has a size. */
export function findPlace(at: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-guide~="${at}"]`)) {
    const { width, height } = el.getBoundingClientRect()
    if (width > 0 && height > 0) return el
  }
  return null
}

export const isPlaceThere = (at: string) => findPlace(at) !== null
