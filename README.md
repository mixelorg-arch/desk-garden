# Desk Garden

A first-person, touch-controlled idle farming game. Start with a few pots at your desk, then grow out to a one-hectare farm. Sell your crops at the market, online, or to your neighbors.

Play: https://mixelorg-arch.github.io/desk-garden/

On your phone, open the link and add it to your home screen (Safari: Share → Add to Home Screen; Chrome: menu → Install app). Progress is saved on the device. The old 2D version is still at `legacy-2d.html`, and your plants and coins from it carry over the first time you open the 3D game.

## Controls

- **Phone:** drag on the left side to walk (joystick) and drag anywhere else to look. Tap something to use it. If it's far away, you walk there first. Tap the ground to walk to that spot.
- **Computer:** W A S D to move (Shift to run), drag the mouse to look, click to use, 1–8 for the hotbar, M for the map.
- **Hotbar:** ✋ hand, 🚿 watering can, 🟤 plant food, 🎵 sing, ✂️ shears, 🧴 bug spray, 🌱 seeds (tap the slot again to switch seed), 🎒 bag.

## How it plays

- **Grow.** Indoor pots are a nursery where seedlings grow faster. Move a plant to the porch stand when it's a young plant, then to a farm bed. You can also sow straight into farm beds.
- **Pace.** The game runs on real time like a Tamagotchi, and the sky follows your phone's clock. A crop takes about half a day to two days to ripen and needs water a couple of times a day. Time passes while the app is closed, and plants can't wither during your first 2 days away.
- **Buy seeds.** Get them at the market's Seeds & Starts stall, or order on the FarmNet computer at your desk. Online orders cost 20% more and arrive as a box on your porch.
- **Sell.**
  - The market's Produce Buyer pays prices that change daily, with one hot crop each day that pays +50%.
  - FarmNet listings sell to simulated buyers over time: the cheaper the listing, the faster it sells, and FarmNet keeps 5%.
  - Neighbor requests on the Community Board pay above market and earn ⭐ reputation.
- **Neighbors.** Mabel, Rosa and Kenji have farms along the road. Their stands buy their favorite crops and sell exclusive seeds (blueberry, tulip, chili) once your reputation is high enough.
- **Expand.** Buy land next to your farm, 10 × 10 m plots with 25 beds each, up to 100 plots (1 hectare). Each plot costs more than the last.
- **Items.**
  - Upgrades: a big watering can, barn extensions and a delivery van that doubles online buyers.
  - Plot equipment: sprinkler, compost spreader, scarecrow, beehive, greenhouse and farmhand (paid a daily wage). They keep a big farm running while you're away.
  - Decorations to place anywhere on your land.

The town is simulated on your device, so there's no server or account.

## Files

- `index.html`: page, styles and HUD.
- `js/data.js`: crops, items, places and neighbors.
- `js/state.js`: save data, plant simulation, economy and catch-up.
- `js/world.js`: the three.js world (house, farm, market, neighbors).
- `js/ui.js`: hotbar, guide and dialogs.
- `js/main.js`: controls and game loop.
- `sw.js`: service worker.

Three.js loads from jsDelivr.
