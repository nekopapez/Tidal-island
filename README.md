# ⏳ 12 Days Left 🏝️

A multiplayer, Roblox-style 3D island survival game that runs in the browser. Designed by Grayson.

Your plane crashed on a cursed island. Chop trees, mine caves, revive the stone passengers as workers and soldiers,
fight zombies, gremlins, dragons, rock crabs and sea serpents, and build a shelter strong enough to survive a
series of random disasters (tsunamis, earthquakes, tornadoes). Survive 12 days and the rescue speedboat arrives. One kind of monster comes each night (zombies, gremlins, dragons, evil clowns) and the Nightmare King boss rises on night 10. Survive 5 waves and a speedboat appears so you can escape.

Extra helpers: 18 stone passengers plus 8 castaways living in jungle camps (bring them 4 berries + 1 coconut to recruit them).
Storms with freezing rain and lightning roll in every couple of days and hurt anyone not under a roof.

## Play
Open the site, pick a name and outfit, type an island code, and press Play. Friends who type the same code join the same island.

**Controls:** WASD move · Space jump · Shift sprint · Right-drag camera · Wheel zoom · Left click use/hit · E interact
· R revive as soldier · 1-9 hotbar · C craft · B build (right-click removes a wall) · I bag · Enter chat · H help.
Phones get a joystick and buttons.

## Run locally
```
npm install
npm start        # http://localhost:3000
npm test         # game rule tests
```

## How it works
- `server/` Node + Express + Socket.io. The server runs the whole island (10 ticks/sec): day and night, hunger and water, monsters, workers and soldiers, and the tidal wave physics. Islands are saved to `data/` every 30 seconds.
- `public/` Three.js client: blocky 3D world, HUD, crafting, building, minimap, touch controls.
- `public/shared.js` holds the game rules (items, recipes, wall strength, wave strength) shared by both.

## Deploy on Render
Connect this repo as a Render **Web Service** (or use `render.yaml`): build `npm ci --omit=dev`, start `npm start`.
On the free plan the server sleeps after ~15 minutes with nobody playing and island saves reset on restart.
