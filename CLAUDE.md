# MindSpace: rules for every session

MindSpace (Infinite Ocean) is a calm website that helps people through a hard few minutes. The bar is award-winning: every new part must be as good as the best in the world, and actually help people.

## Before building anything new (a game, a screen, a character, a visual)

1. **Research first.** Study the best and most popular examples: apps, games and websites (e.g. Awwwards winners, App Store and Steam favourites, The Sea We Breathe). Look at what they do, why people love them, and what evidence says actually helps (studies, reviews, numbers of users). Write the findings into `PLAYBOOK.md`.
2. **Decide on evidence.** Pick the idea that research shows helps people most, not the first idea. Say in one line why it is the best choice.
3. **Show before building.** Show the owner a still picture, mock-up or reference of what it will look like, and get a yes before writing feature code.
4. **Real assets, not hand-drawn stand-ins.** Natural things (fish, stones, sand, water, light) come from the real ocean scene, real 3D scans or photo-scanned CC0 assets. Art drawn from scratch in code (gradients, ovals, noise) has looked cheap every time and was rejected.
5. **Judge your own screenshots honestly** against the best site you studied. If it isn't as good, don't show it; fix it or say plainly what is missing.

## Always

- Help and exit never depend on WebGL. "Need help now?" stays on every screen.
- No medical or psychological claims, no streaks, badges or scores, no mood inference. Nothing the visitor writes or chooses is stored or sent.
- Sound only after a user gesture. Keep keyboard, Escape, focus, reduced motion and the no-WebGL fallback working.
- Calm and bright, never dark or scary.
- Don't push or publish anything without the owner's explicit OK.
- Show the owner a fresh production build (`vite preview`), not a long-open dev tab.
