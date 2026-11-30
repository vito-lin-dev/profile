// Turns a post's HTML into something a feed reader can show on its own.
//
// Feed readers show the post outside the site, so every link and image
// must be an absolute URL: "/profile/assets/x.webp" or "#section" would
// otherwise point at the reader's own domain.

const URL_ATTR = /\b(src|href)="([^"]*)"/g;

export function absolutizeUrls(html, pageUrl) {
  return html.replace(URL_ATTR, (whole, attr, value) => {
    try {
      return `${attr}="${new URL(value, pageUrl).href}"`;
    } catch {
      return whole; // not a URL we understand; leave it alone
    }
  });
}

// CDATA cannot contain "]]>", so split it across two CDATA sections.
export function cdata(text) {
  return `<![CDATA[${text.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
}
