# Quantum Brawl

Low-poly party game with PINGO (penguin), ZAPPY (hamster), SIR QUACK (duck) and KAPOW (capybara).

- **BRAWL**: 2.5D platform fighter, 2 arenas, up to 4 fighters, training mode.
- **DERP RACING**: sci-fi bike racing on 3 tracks (Neon City, Castle Canyon, Orbit Station).
  Collect energy cores, pick 1 of 3 upgrades every 10 cores (12 upgrades: rockets, shield, turbo, mines, EMP, …).
  Quick race, 3-race Derp Cup, time trial. Steer with buttons or by tilting the phone.

Models, tracks, music and sound effects are generated in code (three.js + WebAudio).

## Play on a TV, with phones as controllers
1. On the TV's web browser (Samsung Internet on Tizen works), open **https://yiuw86.github.io/quantum-brawl/**
   (TVs open the TV lobby automatically; on a laptop hooked up to the TV, choose **PLAY ON TV**, or add `?tv=1`).
2. Each player scans the QR code (or opens `…/pad.html` and types the 4-letter room code). Up to 4 phones.
3. Pick a character on the phone, then start BRAWL or DERP RACING from the TV remote or any phone.
   Racing with 2–4 players is split-screen. Menus can be driven with the TV remote or the phones' D-pad.

Phones and TV talk over WebRTC (PeerJS public signalling server), so both need internet access.
In the Android app, **PHONE AS TV CONTROLLER** opens the same controller page.

## Layout
- `game/`     web game (`src/*.js`, `src/race/*`, `src/net.js` + `src/tv.js` TV host, `src/pad.js` phone controller).
              `./build.sh` -> `game/dist/`
- `android/`  minimal WebView wrapper. `./build.sh` -> `QuantumBrawl.apk` (no Gradle: aapt + javac + dx +
              zipalign + apksigner; Ubuntu packages `aapt apksigner zipalign android-sdk-platform-23 dalvik-exchange`)
- `docs/`     built site served by GitHub Pages (+ the APK for download). Refresh with `./publish.sh`.
- `game/dev/` headless test scripts (`flow.cjs` brawl, `raceflow.cjs` racing, `tvflow.cjs` TV + 2 phones
              against a local PeerJS server, `race/sim.cjs` race simulator, `perf.cjs`)

Keyboard: brawl A/D move, W/Space jump, J punch, K shoot, L special, Shift shield;
racing A/D steer, J fire, K shield, L/Shift boost, S drift. Esc/P pause. Arrow keys + Enter drive the menus.

The APK is debug-signed: fine for sideloading, not for the Play Store.
