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

#### Screen-by-screen walk-through (24 Dec 2026, desktop 1440×900 and phone 390×844, about 3.5 s per step)
1. **Landing, 0 to 6 s.** Title "THE SEA WE BREATHE" over a photo-real sky and sea. One line: "We use audio to enhance your experience." One button: LET'S BEGIN. Small HUD text, top left ("Signal connected · Location · Coordinates") makes it feel like a live expedition. Copyright line bottom right, tiny. Cookie dialog on top (a cost: the first thing you meet is a form).
2. **Breathe moment.** After the tap (sound starts here, so the tap is the audio gate): "TAKE A MINUTE TO RELAX AND BREATHE IN TIME WITH THE ROLLING WAVES." On the phone the word above it slowly changes INHALE → EXHALE, timed to the waves. No circle or counter: the sea itself is the pacer. A small DIVE DEEPER button appears only after a few breaths.
3. **Hub, "Journey to a healthy ocean".** One short paragraph, three named journeys placed on a glowing current, each with a small DIVE IN. Hint at the bottom: "Select a current to begin the journey." Exactly three choices, always labelled with a place-like name, never a tab bar.
4. **Transition.** A 2 to 3 s tunnel of glowing particles, the same for every journey. It hides loading and tells you that you are travelling.
5. **Inside a journey.** You scroll, but the camera moves itself smoothly. Every two to four scrolls, one line of text fades in at the centre in capitals, with one or two words in bright cyan ("FISH PLAY **A VITAL ROLE** …"). It then leaves a long empty stretch, around 10 to 15 s of only water, light shafts and fish. About one card in four is a richer "fact" card (icon, heading, two sentences, a photo, a "Project info" link). There are never two pieces of text on screen at once.
6. **Constant frame (HUD).** Bottom left: a small globe, the place name, "Discovery progress 0%", depth and temperature. Right: a dotted vertical progress line. Bottom right: an AUDIO toggle. Top: logo, Journeys, About, Get involved, Education, Share, language. All of it is tiny, thin, white and the same on every screen, so the scene stays the hero.
7. **Colour and depth.** "Rainforests of the Sea" is bright: turquoise water, white sand, mangroves and light rays. "Web of life" is mid-blue open water with shoals. Nothing turns dark or black. On the phone the 3D scene is simpler but the same brightness.
8. **Audio.** Four WebM files only: bg (music bed), general, sf (journey ambience), ui (clicks). Two MP4s for the shoal shots on desktop. The voice is not on every screen: it comes and goes, and most of the time it is just music and sea.

**What we take for MindSpace:**
- One gentle tap starts everything, sound included. Our first tap should do the same: start the sea sound and, later, one calm spoken line.
- The breath cue is words timed to the waves, not a shape. We can do this on the surface with our real waves (no orb; the orb stays banned).
- One line of text at a time, one highlighted word, then long quiet stretches. Our dive captions should follow this rhythm and never stack.
- A small, constant HUD (place, depth) gives a sense of journey without menus. Our Explore needs place names and a clear "you are here", not more buttons.
- Their "deep" is never dark. It is a bright shallow reef or open blue full of life. This confirms the owner's call: our deep ocean should be bright places to visit, not depth into darkness.
- Their weak spots, which we can beat: a cookie form first, a heavy HUD and nav for a calm site, facts about climate rather than help for the visitor, and no help or exit for someone having a hard time.

### Our own site, walked the same way (24 Dec 2026, production build, desktop 1440×900 and phone 390×844)
What a first-time visitor meets, in order, and how it compares with The Sea We Breathe (TSWB):
1. **Opening film, 0 to 8 s.** A dark start: black space, a burning planet, then a grey storm sea. Lines fade in ("In the beginning, fire…"). Help and Skip are visible. *Against TSWB:* theirs opens bright (sky and sea) with one line and one button. Ours breaks our own "calm and bright" rule for the first few seconds, and makes a visitor in a hard moment wait.
2. **Shore.** Bright and strong: mountains, sailboat, "Infinite Ocean, a quiet place for a busy mind". The question "What would help right now?" with its five answers is open at the top. *Good:* this is clearer than TSWB's hub, and it is about the visitor, not facts.
3. **Dive (scroll).** Six named places: The bay, Waterline, Coral terraces, The shoal, Blue ravine, Open blue. The colours are bright and lovely down to The shoal. Problems:
   - Seven long scrolls only reach Blue ravine; the chapters are long, so "Open blue" feels never-ending.
   - The deepest frame is a dark rock arch. It is the darkest and least calm moment of the dive, and it is where the dive stops.
   - Only a chapter title appears per place. There is no one-line thought per place (TSWB's best device), so the dive has nothing to say.
   - The titles are thin and pale, and hard to read on bright water ("Blue ravine", "Coral terraces").
   - Too many controls at once: the "What would help?" pill, the help pill, Sound off, Pause, Hide controls, Return to surface and the depth rail. TSWB has one quiet frame.
4. **The five answers.**
   - *My mind won't stop:* the paper boat. Clear and good.
   - *I feel tense / I feel low:* both open the same dark navy box on the left that hides part of the view. TSWB puts its words straight on the scene, centred, with no box.
   - *I can't sleep:* glides to night over about 12 s. The night is sharp and beautiful.
   - *I just need a break:* the controls fade and a small "Open water" player appears. Calm, but nothing tells the visitor what is happening or for how long.
5. **Explore menu.** Atlas, Lead the shoal, Begin drift, Free glide, Slow swell, Watch it form, Waterline, Practices, About. These are our own words, and a newcomer can't tell what any of them does. There is no one-line description and no picture.

**Ranked fixes (most help first):**
1. Open bright: replace the dark first seconds of the film with sky and sea, or skip straight to the shore for first visits, and keep the film in Explore.
2. Make the deep ocean bright places to visit, not darkness: end the dive in open blue with light from above and a far shoal, never the dark arch. (Options with pictures are needed before building.)
3. Give each dive place one short line, timed and spaced the TSWB way: one line, one bright word, then quiet.
4. Explore: a short line and a small picture for each item, in plain words ("Lead the shoal: swim and fish follow you").
5. Tense and low: words on the scene without the dark box, the way TSWB does it.
6. During the dive, fewer controls on screen, with one quiet frame.
7. Shorter dive chapters, so the whole dive takes about 2 minutes of scrolling.

### Voice: Duet's narrator (studied 24 Dec 2026)
- Duet (Kumobius) is narrated by a human voice actor, Jojo Petrina. The game frames the voice as "the Comforter": soft, caring and unhurried. Its distinctive feel comes from the pacing and the space around the voice, not from a synthesiser.
- **What we take:** slow delivery, long pauses, few words, a slight sense of space at night. **What we never do:** copy a real person's voice. Our samples are made locally with Kokoro (open licence), with gentle processing: slightly lower, soft echoes and, as an option, a faint chorus for an otherworldly night voice.
- Browsers allow sound only after a tap, so the welcome voice plays on the visitor's first tap, together with the sea sound.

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

## 4c. Research: "I can't sleep" and saying goodbye (26 Dec 2026)

Today "I can't sleep" turns the drift to moonlight and plays one short line. Then it runs forever at full brightness. A screen glowing all night in bed works against the visitor.

What the evidence and the best apps say (no claims on the site):
- **Picture a calm scene.** In a study of 41 people with insomnia, those asked to picture a calm, interesting scene fell asleep sooner and had fewer pre-sleep thoughts than those given no instructions. General distraction did not help the same way (Harvey & Payne, *Behaviour Research and Therapy*, 2002). The idea is that the scene fills enough of the mind that worries don't come back. https://data.zhenzhi.com/details/1/868961708
- **Small, unrelated pictures.** Cognitive shuffling (serial diverse imagining) means picturing one simple thing after another without linking them. In a 2016 conference study it lowered pre-sleep arousal. The evidence is early, and the researcher has a commercial app. https://www.sfu.ca/~lpb/insomnia · https://en.wikipedia.org/wiki/Cognitive_shuffle
- **A place, not a plot.** Headspace sleepcasts open with a short wind-down, then describe a place. They avoid a clear beginning, middle and end on purpose: people who can't sleep use a story's progress to count the time, which makes them anxious. https://help.headspace.com/hc/en-us/articles/360009450393-What-is-a-Sleepcast
- **Calm's writers** put anything interesting at the start, then only wind down. They choose soft words ("hush", "drift") over sharp ones ("crack", "bolt"). Listeners often never reach the end. https://calm.com/blog/the-thinking-behind-sleep-stories
- **Dim the screen.** Any bright light, even orange, lowers melatonin. Night mode alone shows little effect in studies, so lowering brightness matters more than changing colour (Consumer Reports; TU Eindhoven, 2022). https://www.tue.nl/en/news-and-events/news-overview/20-06-2022-this-is-how-your-phone-keeps-you-awake
- **The NHS** says that if you're still awake after about 20 minutes, get up, sit somewhere comfortable, do something calm, and go back to bed when you feel sleepy. https://www.nhs.uk/every-mind-matters/mental-wellbeing-tips/how-to-fall-asleep-faster-and-sleep-better/
- **Stopping cues.** Humane design gives a clear, kind ending and treats leaving as a success, not a loss. There are no "come back tomorrow" hooks. https://blog.logrocket.com/ux-design/humane-design-ux/

Decision: **a short spoken wind-down that ends by itself.** It is about 3 minutes of slow, soft lines, using the same voice as the rest of the site. Each line gives one small, calm picture from the night sea in front of you (stars, a slow swell, moonlight on the water), with long pauses between. There's no story and no progress bar. As it goes, the scene slowly dims, though it never goes fully dark: moon and stars stay. The last line invites the visitor to put the phone down and close their eyes. The sea sound then fades out over about 10 minutes, and the screen settles to a very dim, still night. One quiet line about the NHS advice appears on screen: it's okay to get up for a while and come back when sleepy. Why this is best: picturing a calm scene has the strongest evidence of the options, our night sea already *is* that scene, and dimming plus a natural end stops the site from keeping anyone awake.

Goodbye: a "Leave" choice (and the end of the sleep wind-down) shows one kind closing line on the scene, then a calm still. There's no tracking and no "come back" push.

## 5. Checklist for a new community website

1. One sentence: who it helps and how, in under five minutes.
2. Research: what helps (sources), what people find calming or scary, three reference sites studied.
3. A one-page visual plan, approved before building.
4. Assets from the free sources above, licences recorded.
5. Help and exit that never depend on 3D or sound; works with keyboard, screen readers and reduced motion; no streaks, scores or tracking.
6. Build in small steps, each shown with before/after pictures.
7. Test on real phones and with 5 to 10 real people; no invented results.
8. Credits page and a short case study.
