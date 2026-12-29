/** The whole text, with the line breaks the writer made. A long link wraps instead of widening the window. */
export function AnnouncementText({ body }: { body: string }) {
  return <p className="text-body-sm leading-relaxed wrap-anywhere whitespace-pre-line text-ink-body">{body}</p>
}
