# VYRA trailer

`vyra-trailer.mp4`: 1080×1920, 60 fps, H.264 + AAC, 46 s, mastered to −14 LUFS for TikTok/Reels/Shorts.

It's rendered from the website's own code. `trailer.js` reuses `assets/js/scenes.js` (the Neon Fist fight and the camera dive) and `assets/js/ribbon.js` (the WebGL ribbon). Each frame is a pure function of time, so the render is deterministic.

| Step | Command |
| --- | --- |
| Voice-over | Kokoro-82M (offline TTS), one clip per line |
| Score, sound design, mix | `python3 tools/score.py <vo_dir> build` (writes `build/mix.wav` and `build/cues.json`) |
| Site footage | Playwright screenshots of `index.html` saved to `build/shots/` |
| Picture | `node tools/render.mjs video` (writes `build/frames.mp4`) |
| Stills for QA | `node tools/render.mjs stills 8.3,26.55` |

Everything in the score is synthesized: braams, sub drops, risers, whooshes, punch impacts locked to the fight's hit frames, heartbeat, drums and pads.
