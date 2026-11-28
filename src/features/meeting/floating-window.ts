/** Copies the page's styles into another document, so the same Tailwind classes work there. */
function copyStyles(from: Document, to: Document): void {
  for (const sheet of from.styleSheets) {
    try {
      const style = to.createElement("style");

      style.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
      to.head.append(style);
    } catch {
      // A cross-origin sheet's rules are not readable; link it instead.
      if (sheet.href !== null) {
        const link = to.createElement("link");

        link.rel = "stylesheet";
        link.href = sheet.href;
        to.head.append(link);
      }
    }
  }

  to.documentElement.className = from.documentElement.className;
}

/**
 * Opens an always-on-top floating window (Document Picture-in-Picture) styled like this page.
 * Needs a user gesture; the person drags it to any corner of their screen.
 */
export async function openFloatingWindow(width: number, height: number): Promise<Window> {
  const api = window.documentPictureInPicture;

  if (api === undefined) {
    throw new Error("Floating windows need Chrome or Edge on a computer.");
  }

  const floating = await api.requestWindow({ width, height });

  copyStyles(document, floating.document);
  floating.document.title = "Ishara";
  floating.document.body.className = "m-0 bg-background text-foreground";

  return floating;
}
