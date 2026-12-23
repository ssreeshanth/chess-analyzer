/**
 * Scrolls `child` vertically inside `container` only, adjusting `container.scrollTop`
 * without calling `scrollIntoView` (which would scroll ancestor/window viewports).
 */
export function scrollChildIntoContainer(
  container: HTMLElement | null,
  child: HTMLElement | null,
): void {
  if (!container || !child) {
    return;
  }
  const cRect = container.getBoundingClientRect();
  const eRect = child.getBoundingClientRect();
  if (eRect.top < cRect.top) {
    container.scrollTop -= cRect.top - eRect.top;
  } else if (eRect.bottom > cRect.bottom) {
    container.scrollTop += eRect.bottom - cRect.bottom;
  }
}
