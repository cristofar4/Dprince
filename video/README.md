# VYRA trailer: "Enter the Next Reality"

`vyra-trailer.mp4` is a 38 s vertical cinema teaser for TikTok, Reels and Shorts.

- **Video:** 1080×1920, 24 fps, H.264 at about 9 Mb/s.
- **Audio:** AAC 256k, mastered to −14 LUFS with a −1 dBTP ceiling.
- **Poster:** `vyra-trailer-poster.jpg`.

It is cut from real stock footage (fighters, night racing, lasers, light tunnels) and finished in a small Python grading and compositing engine. Every frame is a pure function of time, so the render is deterministic.

## Structure

| Time | Act | What happens |
| --- | --- | --- |
| 0:00 | I · The signal | 1.85:1 letterbox. Cold open on lasers over a visor. Narrator: *"Every world you've ever known… has limits. We build the ones that don't."* |
| 0:07 | II · Put it on | Hard cut to black. The VYRA bust in a white void, with the visor lighting up: *"Put it on."* Push through the lasers into a light tunnel: *"Step inside."* The bars open with the speed, then one beat of silence. |
| 0:12.5 | III · The fight | **Drop.** Full frame. The cuts land on the punches; speed ramps into optical-flow slow motion. |
| 0:18 | IV · The race | "ANY WORLD." Tach, night city, red sports car, light tunnel. "ANY SPEED." |
| 0:24 | V · Climax | A 9-shot micro-cut burst, then a slow-motion knockout. The sound goes underwater with tinnitus: *"Feel… everything."* |
| 0:29 | VI · Title | Black, then VYRA on smoke with a light streak. *"Vyra. Enter the next reality."* |
| 0:33 | End card | The bust on paper, the wordmark, "WE BUILD BRANDS BEYOND REALITY", and the BOOK A DEMO → VYRA.STUDIO button. |

## Rebuild

Requirements: Python 3 with `opencv-python-headless`, `numpy` and `pillow`, plus `ffmpeg` built with libx264, libvpx and rubberband.

```bash
cd video/tools
./fetch_footage.sh                      # 14 Mixkit clips -> ../build/clips/
python3 trailer.py cues                 # ../build/cues.json (edit points for the score)
python3 score.py vo ../build            # ../build/mix.wav (all sound design + VO)
python3 trailer.py video                # ../build/trailer_v.mp4 (picture)
./master.sh                             # loudnorm + 2-pass encode -> ../vyra-trailer.mp4
python3 trailer.py stills 8.0,13.2,27   # QA frames -> ../build/stills/
python3 reel.py                         # the website's in-headset loop -> ../../assets/video/reel-*
```

## Files

| File | Role |
| --- | --- |
| `tools/cine.py` | Finishing engine. It covers clip random access, speed ramps, optical-flow slow motion (DIS) and shutter-accumulated speed-ups. It also does the grade (S-curve LUT, teal/orange split tone, temperature), flares, light leaks, chromatic aberration, motion and zoom blur, film grain, vignette and typography. |
| `tools/trailer.py` | The edit: shot list, looks, letterbox, cards, subtitles, title and end card, and the impact list (shake, punch-in, flash). |
| `tools/score.py` + `tools/sfxlib.py` | The score and sound design, all synthesized: braams, sub drops, risers, whooshes, engine passes, punch impacts locked to the cut list, tinnitus and the knockout muffle. It also places and processes the voice-over. |
| `tools/reel.py` | A graded 12 s fight loop for the website. `assets/js/reel.js` draws it inside the VR lenses with a game HUD whose health bars drop on the actual punches (`REEL_HITS`). |
| `tools/master.sh` | Two-pass loudnorm to −14 LUFS / −1 dBTP, then a two-pass H.264 encode and the poster frame. |
| `tools/vo/` | The voice-over lines, from Kokoro-82M (offline TTS, voice blend `am_fenrir:0.6,am_michael:0.4`). `score.py` lowers the pitch with formants preserved, then applies EQ and compression. |
| `tools/fonts/` | Cinzel, League Gothic and Inter, under the SIL Open Font License (see `tools/fonts/OFL.txt`). |
| `tools/assets/visor-bust.jpg` | The hero figure, the same as `assets/img/hero-visor.webp`. |

| VO | Line |
| --- | --- |
| v1 | Every world you've ever known… |
| v2 | …has limits. |
| v3 | We build the ones that don't. |
| n3 | Put it on. |
| n7 | Step inside. |
| v9 | Feel… everything. |
| n5a | Vyra. |
| v8 | Enter the next reality. |

## Footage

All the footage is from [Mixkit](https://mixkit.co) under the [Mixkit free license](https://mixkit.co/license/#videoFree), which allows commercial use with no attribution required.

| ID | Used for |
| --- | --- |
| 40974, 40970, 40966, 40276 | Boxing fight: jabs, the glove whip, the ring |
| 40992 | The knockout |
| 50458, 50461 | Neon lasers, man under laser lights (cold open, push-through) |
| 51192, 40453 | Cold-open inserts |
| 50990 | Light-tunnel timelapse |
| 64 | Accelerating car dashboard (tach) |
| 42038 | Driving through a night city |
| 52427 | Red sports car |
| 50950 | Smoke (title) |

The fight in the trailer and the site is generic boxing stock. No characters, art, music or footage from any existing game is used.
