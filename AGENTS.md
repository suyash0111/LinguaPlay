# LinguaPlay engineering rules

These rules apply to the entire repository.

1. Keep every project file, generated deliverable, runtime database, cache, and document inside this LinguaPlay repository.
2. Do not place YouTube, Netflix, Prime Video, Disney+, or other platform-specific logic outside `extension/src/adapters/`.
3. Keep video control and subtitle acquisition behind separate contracts.
4. Normalize every subtitle source into the universal `SubtitleTrack` and `SubtitleCue[]` models before it reaches learning features.
5. Keep heavyweight services replaceable through provider interfaces. Translation, transcription, dictionary/NLP, grammar AI, and Anki integrations must not be hard-coded into unrelated features.
6. Preserve basic operation when Whisper, Ollama, Anki, or any optional provider is unavailable.
7. Bind the local backend to `127.0.0.1` by default. Do not add telemetry, accounts, cloud sync, paid services, or remote exposure without explicit approval.
8. Do not implement DRM decryption, key extraction, protected-stream ripping, or access-control bypasses.
9. Add tests alongside each phase and verify its acceptance criteria before advancing.
10. Preserve the Phase 0–8 MVP boundary until the YouTube workflow is stable in real use.

