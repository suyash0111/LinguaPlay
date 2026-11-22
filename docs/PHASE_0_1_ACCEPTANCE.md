# Phase 0–1 acceptance record

Date: 2026-09-01

## Automated verification

| Check | Result |
| --- | --- |
| Extension TypeScript type-check | Pass |
| Extension adapter unit tests | Pass: 3 tests |
| Extension production build | Pass |
| Backend Ruff lint | Pass |
| Backend health/database test | Pass: 1 test |
| Live `GET /health` on `127.0.0.1:8765` | Pass |
| SQLite database initialization | Pass |

Verified live response:

```json
{
  "status": "ok",
  "version": "0.1.0",
  "database": {
    "status": "ready"
  }
}
```

## Manual browser acceptance

On 2026-11-21, the installed extension's Chrome side panel reported YouTube detected, backend connected, and SQLite ready. On “Me at the zoo,” play advanced the timer, pause held it, and the five-second buttons moved between `00:14` and `00:19`.

After following the recommendation for “Riemann Hypothesis - Numberphile” in the same tab, the panel detected the video, updated its title, and reported the backend connected and SQLite ready. Once the pre-roll ended, **Pause** held the video at 24.970 seconds. **◀ 5 sec** moved playback to 19.970 seconds and **5 sec ▶** returned it to 24.970 seconds, both while paused. **Play** resumed playback and advanced it to 25.896 seconds. The Phase 1 real-browser checklist passed.

Test procedure:

1. Start the backend with `scripts/start-backend.ps1`.
2. Build and load `extension/dist` as described in the root README.
3. Open at least one normal YouTube watch page and refresh it.
4. Open the LinguaPlay side panel.
5. Confirm the panel shows `YouTube`, `YouTubeAdapter`, video detected, live current time, backend connected, and database ready.
6. Confirm play, pause, seek backward five seconds, and seek forward five seconds work.
7. Navigate to a second YouTube video without closing the tab and repeat the checks.

Phase 1 is fully accepted only after this real-browser checklist passes.

