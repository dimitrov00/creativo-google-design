/** What became of a link handed to {@link shareOrCopyLink}. */
export const LinkHandoff = {
  /** The device's share sheet took it. */
  Shared: 'SHARED',
  /** The link is on the clipboard. */
  Copied: 'COPIED',
  /** The person closed the share sheet without picking anybody. */
  Cancelled: 'CANCELLED',
  /** The browser refused both: the tap that asked is too old. Ask again from a fresh one. */
  Blocked: 'BLOCKED',
} as const;
export type LinkHandoff = (typeof LinkHandoff)[keyof typeof LinkHandoff];

/** The browser the helper reaches — the page's own `window` by default; a spec hands a stand-in. */
export type LinkHandoffHost = { readonly navigator: Navigator };

/** What is shared: a sentence, and the address it leads to. */
export type SharedLink = { readonly text: string; readonly url: string };

/**
 * THE APP'S ONE WAY TO GIVE SOMEBODY A LINK, beside
 * `shareOrDownloadFile`: the device's share sheet where there is one, else
 * the address alone on the clipboard.
 *
 * - Closing the sheet (`AbortError`) is `CANCELLED`: nothing is copied
 *   behind the person's back.
 * - Any other refusal falls back to the clipboard. The one that matters is
 *   `NotAllowedError`: a browser shares only within moments of a tap, and
 *   a call to the server in between can outlast them. Safari holds the
 *   clipboard to the same rule, so both may refuse: `BLOCKED`, and the
 *   caller offers a fresh tap with the link already in hand.
 */
export async function shareOrCopyLink(
  link: SharedLink,
  host: LinkHandoffHost = window,
): Promise<LinkHandoff> {
  const { navigator } = host;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: link.text, url: link.url });
      return LinkHandoff.Shared;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return LinkHandoff.Cancelled;
      }
      // Any other refusal: the clipboard below.
    }
  }
  try {
    // `clipboard` is absent outside a secure context: the read throws too.
    await navigator.clipboard.writeText(link.url);
    return LinkHandoff.Copied;
  } catch {
    return LinkHandoff.Blocked;
  }
}
