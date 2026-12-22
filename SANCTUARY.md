# MindSpace sanctuary roadmap

## 1. Infinite Ocean • continuous dive

Open the root URL for a free, untimed experience. No account, prompts or practice required. The ocean uses Three.js, a procedural water surface and a perspective reef scene. Sound and fonts load locally. The previous app, including its Firebase integration, lives at practices.html.

## 2. Review before adding worlds

- Test on physical iOS and Android phones and integrated graphics. Measure sustained frame times, heat and battery use over ten minutes. Aim for stable 30 fps. Reduce render resolution when needed.
- Check keyboard and screen reader navigation, contrast, pause, reduced motion, WebGL fallback and quiet audio on headphones. Keep pause available without a time limit. Follow [WCAG guidance on moving content](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html).
- Invite voluntary feedback on comfort, distraction, motion sensitivity and whether controls are easy to find. Allow people to stop immediately. Compare still water and slow movement without collecting health histories. Refine the reflection, wave speed and sound mix before expanding.

## 3. Add one environment at a time

Build Breathing Universe next. Once two scenes exist, add a small environment picker with still previews. Load only the selected scene. Share pause, sound, reduced motion and resource cleanup across scenes. Follow with Liquid Silk, Above the Clouds and Rain Room after individual comfort and performance checks.

## 4. Separate guided support

Keep exercises optional. Review content against [WHO’s Doing What Matters in Times of Stress](https://www.who.int/publications/i/item/9789240003927) and seek qualified practitioner review before describing any exercise as reviewed. The guide does not establish a therapeutic effect for this animation. Avoid clinical promises. Defer wearable data until there is a clear user need, consent model and privacy review.

## Current priority • Infinite Ocean only

Treat competition quality as a release criterion. Keep other worlds on hold until the ocean passes visual, interaction, accessibility and sustained performance reviews. Capture comparable desktop and phone views at the sunset, crossing, shallows and deepest point. Check transitions in motion, including abrupt direction changes and repeated taps. Review the depth controls with first-time visitors before expanding navigation.

The Atlas connects Sunset, Waterline, Kelp garden, The shoal, Blue ravine and Moon drifters. Drag sideways or use the left and right arrows to pan while playing. Escape recenters the view. Scroll or use the right-edge location controls. The dive button goes directly to The shoal. Pause freezes ambient movement while allowing manual navigation. Reduced motion starts paused.

### Rendering decision

Keep React for controls, Three.js WebGL for rendering, Web Audio for sound and Vite for the two entry points. The current projection works for a guided descent. Free glide moves over the surface. The underwater route remains guided. The camera follows a bounded path through the terrain. The Atlas is a schematic route.

- `src/ocean.ts` owns the clock, resolution budget, pause and renderer lifecycle. A two-second frame-rate sample controls pixel count. The displaced ocean writes depth first. Sky fills uncovered pixels. The waterline combines above-water and submerged lighting before the reef and lens passes.
- `src/ocean/world.ts` owns the perspective camera and marine objects. Its depth input is normalized from zero to one. Marine objects share the first pass clock. The school uses instanced shapes and the jellyfish share one parametric mesh.
- `src/main.tsx` maps scroll to a target. The visible depth drives audio and navigation, including during reversals. The existing practices bundle stays separate.

Consider a WebGPU experiment if profiling shows a GPU bottleneck that simpler geometry, fewer samples or lower resolution cannot address. Compare the same six camera positions, frame timing, startup time and power use on physical devices before committing to a shader rewrite.

The reef combines seeded shelves, rock instances, kelp and branching fans. Tap to disturb particles and fish. Surface lighting alternates on successive returns from the deep when the second sky is available. The lighting control also works independently.

### Regression checks

Run `npm ci`, then `npx playwright install chromium` on a new machine. Run `npm run test:ocean` to build and test the production files in a temporary local preview. The script saves screenshots in the system temporary directory under `mindspace-ocean`. Chromium software rendering verifies interaction and visual output. It cannot establish sustained device performance, audio quality or comfort.

For a timed WebKit check, install the browser with `npx playwright install webkit` and run `npm run build && node tests/voyage.mjs`. This plays the whole drift with sound through the first moonlit return. The log lists the drawing buffer width, average frame submissions per second and 95th percentile interval between submissions. It measures the final WebGL draw calls in a 960 × 600 headless browser. GPU completion, screen presentation, hardware thermals and physical phone behavior need separate measurements.

Run `npm run atlas` after visual changes to refresh both sets of location previews and the opening still. The interface uses locally bundled Instrument Serif and DM Sans.

Reference notes from Awwwards project descriptions
- [Atlas of Uzbekistan](https://www.awwwards.com/sites/atlas-of-uzbekistan) connects locations through scroll. Keep the journey continuous and reversible.
- [ARTIS](https://www.awwwards.com/sites/artis-from-the-milky-way-to-a-microbe) combines a change of scale with audio. Tie the ocean sound filter to the visible depth.
- [Animals in Crisis](https://www.awwwards.com/sites/animals-in-crisis) uses tap interactions along a journey. Keep discovery optional, with no checklist.

### Motion and audio pass

Begin drift follows a repeating 96-second route with continuous velocity through the intermediate stops. The playback strip lets you pause, resume or seek within a lap. Moving the pointer, touching the screen or using the keyboard reveals hidden controls. Sound continues independently while viewing a still frame. Wheel, touch scrolling, navigation keys, or Stop drift return control to the visitor. Enter stillness keeps the current scene. Motion-sensitive visitors can use the location buttons while paused.

The surface pass in `src/ocean/swell.ts` synthesizes 26 directional waves into a repeating height and slope texture. The camera projects a 256 × 196 grid of cells across the water in `src/ocean/surface.vert`. Three longer swells, filtered height samples and local impacts displace the grid. The surface normals in `src/ocean.frag` steer reflections into the panoramic sky. The manta in `src/ocean/manta.ts` uses a custom disc and animated fins. The crossing still blends two projections, so review its appearance at the waterline before extending the camera path.

Sound is off initially. Mix adjusts piano, strings, glass harp and waves. The synthesized harp changes voicing on successive loops and responds to taps in the current chord. At night, it plays a different rhythm as the piano recedes. The level meter reads the actual mix. Four buffers start together. Depth filters the music and crossfades the surf into submerged currents. Keep [credits](public/audio/credits.txt) alongside the audio assets. See the [original sample library](https://archive.org/details/SalamanderGrandPianoV3) for provenance.

### Free glide

Choose Free glide at the surface while motion is playing. Drag to steer through a full turn and adjust pitch. The camera advances automatically. Scroll up to climb and down to skim the water, or use the minus and plus controls. The arrow keys or WASD steer, and Q and E change height. Home or the compass recenters the camera. The sound and light buttons remain available in this view. Escape and Exit glide return to normal scrolling.

Test a full turn both ways at low and high altitude. Check both skies and the reflections for seams at the rear of the panorama. Tap a nearby wave, turn the camera and check that the ring stays on the water. Verify the wheel changes height in Free glide and restores normal scroll after exit. The coast is a distant horizon profile and has no landing or collision geometry.

### Open water

The surface is a continuous view of the sea. Camera height and angle change as you scroll. Pointer movement adjusts the view slightly, and taps in the water make ripples. Pause holds the camera and waves still. The opening still image covers loading and GPU or sky asset failures.

The sky and reflections share a pair of environment maps. The sunset source is [Kloppenheim 06 (Pure Sky)](https://polyhaven.com/a/kloppenheim_06_puresky), by Greg Zaal and Jarod Guest, released under [CC0](https://polyhaven.com/license). To regenerate the compact texture from the 4K Radiance file using Node 22 or later, run `node tools/sky.mjs kloppenheim_06_puresky_4k.hdr 2506 public/sky.png`. The file stores logarithmic light values. Keep it in data space when sampling in Three.js.

Review long takes with the controls hidden. Watch the horizon during the descent, highlights as the waves turn, and the change from warm surface light to cooler underwater light. Use real devices to evaluate smoothness and heat.

The moonlit scene uses [Kloppenheim 02 (Pure Sky)](https://polyhaven.com/a/kloppenheim_02_puresky) by Greg Zaal and Jarod Guest under the same CC0 license. Regenerate with `node tools/sky.mjs kloppenheim_02_puresky_4k.hdr 2453 public/night.png`.

### Surface motion and Blue ravine

The horizon drives the camera movement for the shoreline, sail and birds. The boat is an indexed 3D mesh with two deforming sails, spars, railings, a cabin and running lights. Its direct view and its wave-distorted reflection use a shared transparent texture. The boat fades away in Free glide. The visitor can steer over open water in every direction. The northern lights use a second angular texture shared by sky and water. The pointer ray intersects the water height field in `src/ocean/disturbance.ts`. The resulting wave centres remain at those ocean coordinates while the camera moves. Below the water the lens uses a separate damped wave simulation at 60 steps per second to displace the scene and light disturbed particles.

The whales follow the tangent of an elliptical route through Blue ravine. The calf follows at a different height and stroke rate. Their calls are synthesized pitch contours, with stereo movement and filtered echoes. The Waves slider also controls these sounds. Review the crossing on headphones with the audio mix enabled and again in silence.

Run `node --experimental-strip-types tests/motion.mjs` on Node 22.13 or later to check two complete camera cycles, stop alignment and wake consistency at 30, 60 and 120 Hz. The automated test compares simulation states. To check frame delivery separately, play a full drift through the first night return. Watch for first-use stalls at the waterline, the whale approach near 56 seconds and the first moonlit surface at 96 seconds. Check the same route in portrait and landscape.


### Camera composition

The camera tracks the turtle, manta and adult whale more closely as the viewport narrows. Horizontal drag adds a visitor-controlled pan. The turtle uses separate shoulder strokes and rear steering flippers. A school of 1,152 small fish follows a rolling current around the manta. The larger fish and the surrounding school respond to taps. Check each subject at several points in its swim cycle. The Atlas captures a single pose per stop.

Run `node tests/glide.mjs` after building to verify full turns in both directions, altitude changes, moonlight, recentering and scroll recovery after exit in WebKit. Captures go to the system temporary directory under `mindspace-glide`.

## Paper boat

The boat gives visitors one small choice at a time. Write something or leave the page blank. Fold the sheet. Steer by dragging on the water or pressing the left and right arrows. Nothing advances until the visitor chooses to let go. The camera stays with the empty sea after the boat has left. Escape or Back to shore leaves at any point.

The textarea is uncontrolled and deliberately has no form field name. Reset it before changing scenes. Never put its contents in state, analytics, textures, URLs or storage. The renderer receives a chapter number and a steering value. The boat uses the surface's wave function and depth buffer. Keep the interaction independent of audio.

Build and run `node tests/letter.mjs` to exercise both viewport sizes in WebKit. Review the fold, motion on the swell, steering near the screen edges and final fade with sound off and on. Check mobile keyboards on physical devices separately.
