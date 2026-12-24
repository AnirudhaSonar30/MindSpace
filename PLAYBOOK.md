# Playbook: building calm, high-quality immersive websites

What we learn while building MindSpace, written so the next community website
(any subject) can be made faster and better. Update it whenever we learn something.

## 1. The stack we use

| Layer | What | Why |
|---|---|---|
| Build | Vite 6, TypeScript 5, React 18 for the interface | Fast dev server, small production bundles, typed code |
| 3D | three.js (WebGL 2), our own shaders | Full control of water, light and sky; runs in every modern browser |
| Models | glTF/GLB, meshopt compression, quantised meshes, WebP textures | Small downloads; three.js loads them natively |
| Sound | Web Audio API; starts only after a tap | Browsers block autoplay; calm sites never surprise people with sound |
| Voice | Kokoro-82M (Apache 2.0), run locally with `kokoro-js` | Free, no paid service, nothing sent anywhere |
| Images and video | sharp (images), ffmpeg-static (video and audio) | Scriptable, repeatable asset processing |
| Tests | Node test scripts + Playwright (real Chromium, desktop and iPhone sizes) | Catches broken layouts, slow frames and missing fallbacks |
| Hosting | GitHub Pages from `main` | Free, simple |

## 2. Where free, legal assets come from

Always record the source and licence in `public/credits.html` and check the licence before use.

| Need | Source | Licence notes |
|---|---|---|
| Sky photos (HDRI) | Poly Haven | CC0, no credit required (we credit anyway) |
| Real terrain | South Tyrol open data (2.5 m terrain model, aerial photos) | CC0 |
| Fish scans | ffish.asia / floraZia | CC0 |
| Corals and reef | Sketchfab scans (Agisoft challenge, Patric Lengacher, others) | CC BY 4.0, credit each author |
| Turtle, manta, whale | Digital Life 3D, UMass Amherst | CC BY-NC 4.0: **not for commercial use** |
| Earth | NASA Blue Marble, GEBCO | Public domain |
| Video | NOAA (public domain, credit NOAA), Wikimedia Commons (check each file) | Most Commons video is low resolution; check before planning around it |
| Self-help guides | WHO "Doing What Matters in Times of Stress" | CC BY-NC-SA 3.0 IGO: link to it, don't copy it into a commercial product |
| Helplines | findahelpline.com | Link to it |

## 3. Lessons learned (with dates)

- **Agree the idea before building.** Show a one-page sketch or picture first, then build one step at a time with before/after pictures (24 Dec 2026, after a lot of rework).
- **Calm means light, distance and softness.** People find dark, deep water and big close creatures unsettling; fear of deep water comes from not being able to see. Keep water lit, show life small and far away, low contrast, no black (24 Dec 2026: two drawn dark deeps and five film versions were all rejected).
- **Don't mix film into a rendered world.** Low-resolution footage looks blurry next to sharp 3D, and switching styles breaks the spell.
- **Many fish calm people more than an empty tank.** Aquarium study, University of Exeter / Plymouth, 2015 (preliminary).
- **Purpose beats prettiness.** The most-liked part was the plain "Need help now?" page, because it helps. Give every feature a clear job.
- **Measure speed on mains power.** Below about 20% battery a Mac slows its graphics chip; compare old and new versions under the same conditions before calling something a regression.
- **A very fast "finish" may be a failure.** Check exit codes and logs (e.g. the ChatGPT/Codex usage limit made jobs fail instantly).
- **Phones first.** Test at 360, 390 and 320 px wide; check safe areas, text overlap and tap sizes.
- **Never hand-draw natural things in code.** A drawn cartoon fish, a 2D sand garden and a tide pool with painted pebbles and procedural light were all rejected as cheap and ugly next to the scanned, photographic ocean (24 Dec 2026). Use real scans, photo-scanned CC0 assets or the existing scene.
- **Research before building, every time.** Study the best and most popular examples and the evidence for what helps, write it down here, pick on evidence, show a picture, then build. This rule is in `CLAUDE.md` so every session follows it.
- **Images in contact sheets get cropped.** Resize with `fit: 'contain'` when judging layouts from tiled screenshots.

## 4. Studying other sites (teardowns)

How: open the site in Playwright, record network responses (models, textures, audio, video), take timed screenshots while scrolling, then note the story, pacing and techniques.

### The Sea We Breathe (Blue Marine Foundation, Awwwards Site of the Day, Webby)
- **Story:** a gentle landing ("Inhale, exhale"), then three short guided journeys, each with facts, a quiz and an action at the end.
- **Look:** stylised 3D, soft mid-blue water, light shafts from above, haze, a distant shoal of many tiny fish. Never dark.
- **Tech seen:** one WebGL canvas, KTX2 textures (water normals, caustics, sky map), very small GLB models (2 to 50 KB per fish), a matcap, dust and bubble sprites, MP4 video for some sections, WebM audio (background music, UI sounds) behind an "we use audio" gate.
- **Takeaway:** small, simple assets plus great light and atmosphere beat heavy realism.

### To study next
Award-winning calm or nature sites from Awwwards and the Webbys, for example: Be Still & Still Moving (Groove Jones), Convex Seascape Survey, OceanX, and the meditation apps Calm, Headspace, Endel (adaptive sound) and Finch (companion character). For each: story structure, first 10 seconds, sound, how they show purpose, assets and sizes, phone behaviour.

## 4b. Research: calm games that actually help (24 Dec 2026)

What the evidence says (all small studies, so no claims on the site):
- **Flower** (thatgamecompany): 20 minutes of play lowered stress in 80 students, though less than a body-scan meditation (Wong et al., *Trends in Psychology*, 2021). The authors credit calm music, nature, an easy start and low difficulty. https://pmc.ncbi.nlm.nih.gov/articles/PMC7952082
- **Watching fish**: in a large aquarium tank, heart rate and blood pressure fell, and *more fish* held attention longer and lifted mood (Cracknell et al., 2015, Exeter/Plymouth, preliminary). https://news-archive.exeter.ac.uk/2015/july/title_463208_en.html
- **Casual games**: a systematic review found promising effects on anxiety, stress and low mood (Pine et al., 2020). Bejeweled II improved mood and heart-rate variability in a small trial (Russoniello, 2009). https://pubmed.ncbi.nlm.nih.gov/32053021/
- **Busy hands, quieter mind**: tasks that hold visual attention (Tetris) reduced intrusive memories in lab studies by Holmes and colleagues, though replications are mixed. This fits "my mind won't stop". https://pmc.ncbi.nlm.nih.gov/articles/PMC4526368

What the most-loved calm games share (Journey, Flower, Zen Koi, Kind Words, Unpacking, Alto's Odyssey Zen mode):
- No score, no timer, no failure; nothing to lose.
- One simple gesture, learned in seconds.
- Nature, slow motion and music that responds to you.
- Something grows as you play (petals gather in Flower; koi grow in Zen Koi).
- Kind Words (BAFTA 2020, "Game Beyond Entertainment"; 5.3 million letters) shows that people value warmth and feeling less alone.
- Lists warn that "calm" games with timers or challenge raise stress instead.

Decision: **Lead the shoal.** In the real sunlit reef, a small school of the real scanned fish follows your finger. Lone fish join as you pass, until hundreds swirl with you; when you rest, they circle you slowly. This combines Flower's gathering, the aquarium finding that more fish calm more, and steady visual attention, using only real assets.

## 5. Checklist for a new community website

1. One sentence: who it helps and how, in under five minutes.
2. Research: what helps (sources), what people find calming or scary, three reference sites studied.
3. A one-page visual plan, approved before building.
4. Assets from the free sources above, licences recorded.
5. Help and exit that never depend on 3D or sound; works with keyboard, screen readers and reduced motion; no streaks, scores or tracking.
6. Build in small steps, each shown with before/after pictures.
7. Test on real phones and with 5 to 10 real people; no invented results.
8. Credits page and a short case study.
