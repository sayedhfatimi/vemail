"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Global keyboard shortcuts: c = compose, g then i/s/t = go to Inbox/Sent/Starred.
// (⌘K / open the command palette — see command-palette.tsx.) Ignored while typing.
export function KeyboardShortcuts() {
  const router = useRouter();

  useEffect(() => {
    function typingIn(el: EventTarget | null): boolean {
      const t = el as HTMLElement | null;
      return (
        !!t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      );
    }

    function onKey(e: KeyboardEvent) {
      if (typingIn(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "c") {
        e.preventDefault();
        router.push("/compose");
      } else if (e.key === "g") {
        const onNext = (e2: KeyboardEvent) => {
          window.removeEventListener("keydown", onNext, true);
          if (e2.key === "i") router.push("/inbox");
          else if (e2.key === "s") router.push("/inbox/sent");
          else if (e2.key === "t") router.push("/inbox/starred");
        };
        window.addEventListener("keydown", onNext, true);
        window.setTimeout(
          () => window.removeEventListener("keydown", onNext, true),
          1200,
        );
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return null;
}
