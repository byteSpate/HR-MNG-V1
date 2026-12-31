/**
 * Loads a record just before it is opened. Resting the mouse on a row for a
 * moment, or reaching it with the keyboard, is a good sign that it is next.
 * Passing over a row on the way to another one loads nothing.
 */
export function createIntent(load: (id: string) => void, delayMs = 80) {
  let run = load
  let timer: ReturnType<typeof setTimeout> | undefined
  const leave = () => clearTimeout(timer)
  return {
    enter(id: string) {
      leave()
      timer = setTimeout(() => run(id), delayMs)
    },
    leave,
    /** The newest way to load: a component makes a new one on every render. */
    setLoad(next: (id: string) => void) {
      run = next
    },
    now(id: string) {
      leave()
      run(id)
    },
  }
}
