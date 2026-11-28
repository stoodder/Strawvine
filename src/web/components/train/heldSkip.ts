/**
 * Whether a section or subsection of Train shows as "Not today" (its body gone, one muted line in
 * its place). That changes the page's height, so while a field of the page is being typed in (the
 * session notes, under every section) a skip or a Bring back saved elsewhere — another device, a
 * merge — waits (`useTyping` / `useHeldWhile`, CLAUDE.md "the field being typed in stays put"). A
 * tap here shows at once: `ask(skipped)` says which way this device's own tap went. View state
 * only: the save itself is never delayed.
 */
import { useRef } from "react";
import { useHeldWhile, useTyping } from "../useHeldWhileTyping";

export function useHeldSkip(skipped: boolean, scope: string): { shown: boolean; ask: (skipped: boolean) => void } {
  const typing = useTyping();
  const asked = useRef<boolean | null>(null);
  const shown = useHeldWhile(skipped, typing && asked.current !== skipped, scope);
  if (asked.current === skipped) asked.current = null;
  return {
    shown,
    ask: (v: boolean) => {
      asked.current = v;
    },
  };
}
