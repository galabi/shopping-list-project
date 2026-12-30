import { useEffect, useState } from "react";

/** Opens the phone's own share menu, or copies the link where there is none. */
export function ShareButton() {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), result === "copied" ? 2_500 : 6_000);
    return () => clearTimeout(timer);
  }, [result]);

  async function share() {
    const url = window.location.href;
    // Computers have a share menu too, but there a copied link is what people expect.
    if ("share" in navigator && window.matchMedia("(pointer: coarse)").matches) {
      try {
        return await navigator.share({ title: "Shopping list", url });
      } catch (error) {
        // Closing the menu without choosing is not a failure.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }

  return (
    <div className="share">
      <button aria-label="Share link" onClick={() => void share()}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 15V3.5M8 7l4-3.800L16 7M7 11H5.5v9.5h13V11H17" />
        </svg>
      </button>
      <p role="status" className={result ? "share-result" : "for-screen-readers"}>
        {result === "copied" && "Link copied"}
        {result === "failed" && "Copy the link from the address bar"}
      </p>
    </div>
  );
}
