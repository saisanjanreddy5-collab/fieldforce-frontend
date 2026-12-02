import { useEffect, useRef } from "react";
import { useNotifications } from "../context/NotificationContext";
import type { DataChange } from "../api/notification-api";

// Keeps a screen's data current without a refresh: whenever someone else (or
// a webhook, an import, a scheduled job) changes a record of one of these
// kinds, `refresh` runs. The server sends only "what changed" - the screen
// reloads through its normal API calls.
//
//   topics - API areas this screen shows: "leads", "activities", "quotes", ...
//   match  - optional narrower test, e.g. only changes to the lead on screen.
//
// Calm by design: changes arriving together reload once (after a short
// pause), at most once every 2 seconds; a tab in the background reloads once
// when it is looked at again.
const SETTLE_MS = 700;
const MIN_GAP_MS = 2000;

export function useLiveRefresh(topics: string[], refresh: () => void, match?: (c: DataChange) => boolean) {
  const { onDataChanged } = useNotifications();
  const latest = useRef({ refresh, match });
  useEffect(() => {
    latest.current = { refresh, match };
  }, [refresh, match]);
  const key = topics.join(",");

  useEffect(() => {
    const wanted = new Set(key.split(","));
    let timer: number | undefined;
    let lastRun = 0;
    let pendingWhileHidden = false;

    const run = () => {
      timer = undefined;
      if (document.visibilityState === "hidden") {
        pendingWhileHidden = true;
        return;
      }
      lastRun = Date.now();
      latest.current.refresh();
    };
    const schedule = () => {
      if (timer !== undefined) return;
      const wait = Math.max(SETTLE_MS, lastRun + MIN_GAP_MS - Date.now());
      timer = window.setTimeout(run, wait);
    };
    const stop = onDataChanged((c) => {
      if (c.topic !== "*" && !wanted.has(c.topic)) return;
      if (c.topic !== "*" && latest.current.match && !latest.current.match(c)) return;
      schedule();
    });
    const onVisible = () => {
      if (document.visibilityState === "visible" && pendingWhileHidden) {
        pendingWhileHidden = false;
        schedule();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onDataChanged, key]);
}

// The API areas that change what a lead list shows.
export const LEAD_TOPICS = ["leads", "opportunities", "activities", "fofo-onboarding"];
