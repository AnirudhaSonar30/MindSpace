# Odle terrain bake

Run node /path/to/tools/terrain-bake.mjs from ~/.cache/mindspace/tk.

UTM 32N west, south, east, north (m): 701797.22, 5155797.22, 720202.78, 5174202.78.

25.7 s. Tiles L0–6: 1, 4, 15, 53, 195, 391, 67. PNG 17291396 bytes, WebP 13726810 bytes. Largest pair 4/4_11 (55045 bytes), largest file 2/1_1.png (33030 bytes).

L5 391 pairs, 16707090 bytes. L6 67 pairs, 2605427 bytes

Scene x / z / cubic y / field().height y (m) at whole scan cells, before edge taper and panorama edits: -1500.000 / -5300.000 / 732.804 / 732.804; -1150.448 / -5242.961 / 496.224 / 496.224; -1722.542 / -4991.809 / 490.936 / 490.936; -1400.518 / -5667.746 / 779.500 / 779.500.

Missing terrain and the outer border taper to −80 m over approximately 600 m. Shared grid edges. All height PNGs decoded byte-exact. Box averages use 2 m height and 0.5 m photo subpixels. Hillshade uses the full L4 source grid, including submerged cells.

![Root colour](terrain-L0.jpg) ![Hillshade](terrain-shade.jpg)

Missing at bake time, including filter margins (0): none
