# Odle studio preview

Open src/studio.html with terrain=1 on the initial URL. In this mode yaw is degrees and place is scene x,z in metres. Wait for html[data-done]. At the unplaced shore the normal panorama stays visible. For elevated or placed views the tiles replace it, including in the reflection. No transition or collision handling yet.

| Query | Software preview in scratchpad/terrain-preview | Resident desktop / modest |
| --- | --- | --- |
| ?part=noon&yaw=0&lift=0&terrain=1 | mesh-0-0.png | 12 / 9 |
| ?part=noon&yaw=0&lift=4.6&place=0,-2600&terrain=1 | mesh-4.6-0.png | 17 / 14 |
| ?part=noon&yaw=0&lift=4.75&place=-1500,-3000&terrain=1 | mesh-4.75-0.png | 17 / 14 |
| ?part=noon&yaw=180&lift=4.75&place=-1500,-3000&terrain=1 | mesh-4.75-180.png | 4 / 4 |

Vite could not bind port 5191 and Chromium exited at launch. The previews isolate the terrain, even at shore. They use the loader's actual indexed meshes and photos with a software depth buffer, approximate noon light and flat sky and sea. They do not verify WebGL, haze, reflections or final composition. The incomplete wA10 source coverage leaves abrupt vertical edges and no visible land facing back. Re-bake before judging the crossing.

The loader starts at the root. It prioritises the largest projected grid spacing in the frustum, retaining parents until visible children are ready. Three requests for tile pairs can run concurrently. Resident limits include parents (48 desktop, 24 modest). A synthetic full tree with repeated images peaked at 41 / 23 for these views at 760 px height. Each tile shares the index buffer and has a skirt to −160 m. Height reads use the finest resident grid, so clearance accuracy depends on refinement. The elevated forward poses sampled 732.75 m at the centre. Outside the square returns null.

Offline checks used Sharp in place of browser image decoding. Shared index, residency, out-of-range sampling and disposal passed. Camera movement during an outstanding update needs another update after it settles. Studio poses are static.
