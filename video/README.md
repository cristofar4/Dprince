# VYRA trailer: "Enter the Next Reality"

`vyra-trailer.mp4` is a 1:11 vertical video for TikTok, Reels and Shorts. It opens on a "ta… DUM" logo ident for Christopher Praise, then plays a 36 s cinema teaser for VYRA. Then it turns into a pitch: *"Need a website that hits like this? We can build it for you."* After that it shows the real VYRA website, recorded frame by frame, and ends on a contact sting.

- **Video:** 1080×1920, 24 fps, H.264 at about 9 Mb/s.
- **Audio:** AAC 256k, mastered to −14 LUFS with a −1 dBTP ceiling.
- **Poster:** `vyra-trailer-poster.jpg`.

The teaser is cut from real stock footage (fighters, night racing, lasers, light tunnels) and finished in a small Python grading and compositing engine. The showcase uses the website itself, recorded by a headless browser on a virtual clock. Every frame is a pure function of time, so the render is deterministic.

## Structure

Times are in the finished video. In the code, the teaser and pitch times start after the 4.25 s ident.

| Time | Act | What happens |
| --- | --- | --- |
| 0:00 | Ident | Black, then *ta…*: a slit of light, and ribbons of light fall into place to weave the CP monogram. *DUM*: it locks and blooms, its ring draws on, and CHRISTOPHER PRAISE appears. The camera dives into the C until the frame is a wall of ribbons, then cuts to the teaser. The animation and the two-hit logo sound are original. |
| 0:04 | I · The signal | 1.85:1 letterbox. Cold open on lasers over a visor. Narrator: *"Every world you've ever known… has limits. We build the ones that don't."* |
| 0:11 | II · Put it on | Hard cut to black. The VYRA bust in a white void, with the visor lighting up: *"Put it on."* Push through the lasers into a light tunnel: *"Step inside."* The bars open with the speed, then one beat of silence. |
| 0:17 | III · The fight | **Drop.** Full frame. The cuts land on the punches; speed ramps into optical-flow slow motion. |
| 0:22 | IV · The race | "ANY WORLD." Tach, night city, red sports car, light tunnel. "ANY SPEED." |
| 0:29 | V · Climax | A 9-shot micro-cut burst, then a slow-motion knockout. The sound goes underwater with tinnitus: *"Feel… everything."* |
| 0:33 | VI · Title | Black, then VYRA on smoke with a light streak. *"Vyra. Enter the next reality."* |
| 0:38 | End card | The bust on paper, the wordmark, "WE BUILD BRANDS BEYOND REALITY", and the BOOK A DEMO → VYRA.STUDIO button. |
| 0:40 | VII · The pivot | The end card freezes: a tape stop on the actual music, a glitch, then black. "NEED A WEBSITE / THAT HITS / LIKE THIS?" slams in, one line per beat of the VO. |
| 0:43 | Answer | WE CAN / BUILD IT / FOR YOU. on smoke, each line landing on the VO, with a braam and a light sweep: *"We can build it for you."* A snare roll and a breath of silence follow. |
| 0:45 | Showcase | **Drop**, 120 BPM. The real site in a floating browser: 01 the VR-lens loader opening into the hero, 02 the island navbar and its menu, 03 the scroll-driven dive into the headset. The dive bursts out of the browser into the game, full frame on a phone, and the K.O. lands on the downbeat. Then 04 every section (horizontal work rail, studio, voices, contact) and 05 the mobile site and its menu. |
| 0:59 | Final card | A stereo-lens iris opens onto the cream card: LET'S BUILD YOURS., "Websites people don't just see. They step inside.", the CALL OR TEXT · 0903 696 1268 button, and a laptop and phone running the site. *"Let's build yours."* |
| 1:02 | Sting | Hard cut to black. *ta…* (a point of light) *DUM* (a </> mark slams in). "NEED A WEBSITE? / CONTACT", then the number builds group by group as the VO reads it: *"Need a website? Contact… 0903 696 1268."* The sting is an original synthesized two-hit logo sound. |

## Rebuild

Requirements: Python 3 with `opencv-python-headless`, `numpy` and `pillow`, plus `ffmpeg` built with libx264, libvpx and rubberband.

```bash
cd video/tools
./fetch_footage.sh                      # 14 Mixkit clips -> ../build/clips/
python3 reel.py capture                 # all-intra copies of the site's fight loop, for frame-exact seeking
node capture_site.mjs                   # record the website frame by frame -> ../build/site/<shot>/
python3 trailer.py cues                 # ../build/cues.json (edit points for the score)
python3 score.py vo ../build            # ../build/mix.wav (all sound design + VO)
python3 trailer.py ident                # ../build/ident_v.mp4 (the opening logo)
python3 trailer.py video                # ../build/trailer_v.mp4 (teaser + pitch)
./master.sh                             # ident + trailer, loudnorm, 2-pass encode -> ../vyra-trailer.mp4
# or open on a supplied intro clip instead of the built-in ident:
python3 ident_clip.py <clip.mp4> <end_seconds>
IDENT_V=../build/ext_ident_v.mp4 MIX=../build/mix_ext.wav OUT=../build/<name>.mp4 ./master.sh
python3 trailer.py stills 8.0,13.2,27   # QA frames -> ../build/stills/
python3 reel.py                         # the website's in-headset loop -> ../../assets/video/reel-*
```

## Files

| File | Role |
| --- | --- |
| `tools/cine.py` | Finishing engine. It covers clip random access, speed ramps, optical-flow slow motion (DIS) and shutter-accumulated speed-ups. It also does the grade (S-curve LUT, teal/orange split tone, temperature), flares, light leaks, chromatic aberration, motion and zoom blur, film grain, vignette and typography. |
| `tools/trailer.py` | The edit: shot list, looks, letterbox, cards, subtitles, title and end card, and the impact list (shake, punch-in, flash). |
| `tools/ident.py` | The opening logo: the CP monogram woven from vertical ribbons of light, drawn procedurally in screen space so the dive into the C stays crisp at 60x. |
| `tools/ident_clip.py` | Swaps the built-in ident for a supplied intro clip: trims it, reframes it to vertical (scaled and centre-cropped, so corner watermarks fall outside the frame), resamples it to 24 fps and level-matches its sound. |
| `tools/showcase.py` | The pitch (0:35.9 onward): the pivot, question and name cards, the browser and phone mockups in 3D perspective, the showcase cut, the final card and the end sting. |
| `tools/capture_site.mjs` | Records the website with Playwright on a virtual clock. It replaces requestAnimationFrame, timers and `performance.now`/`Date.now`, scrubs CSS animations, and seeks the in-headset video frame by frame. Each frame advances exactly 1/24 or 1/48 s, so motion is perfectly even. No server is involved: requests are answered from the repo. |
| `tools/score.py` + `tools/sfxlib.py` | The score and sound design, all synthesized: braams, sub drops, risers, whooshes, engine passes, punch impacts locked to the cut list, tinnitus and the knockout muffle. It also places and processes the voice-over. |
| `tools/reel.py` | A graded 12 s fight loop for the website. `assets/js/reel.js` draws it inside the VR lenses with a game HUD whose health bars drop on the actual punches (`REEL_HITS`). |
| `tools/master.sh` | Puts the ident in front of the trailer, then a two-pass loudnorm to −14 LUFS / −1 dBTP, a two-pass H.264 encode and the poster frame. |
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
| w1 | Need a website that hits like this? |
| w2 | We can build it for you. |
| w3 | Let's build yours. |
| w4 | Need a website? Contact… zero nine zero three, six nine six, one two six eight. |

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
