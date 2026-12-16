import { useEffect } from "react";

/** Sets the browser tab title ("… | Polka") while the page is open. The server sends the same title for search engines. */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return;
    const prev = document.title;
    document.title = `${title} | Polka`;
    return () => {
      document.title = prev;
    };
  }, [title]);
}
