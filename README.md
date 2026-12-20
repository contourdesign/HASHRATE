# HASHRATE

A browser Bitcoin mining tycoon. You start in January 2009 with a garage and $2,000 and play forward through real history: build rigs, scale racks, run a data center, and run side businesses.

Single-file game, no dependencies. Open `dist/btc-miner-iso.html` in a browser (WASD to walk, E to use stations, F2 for the Test panel).

## Rebuild

```
python3 build_data.py   # optional: regenerates src/data.js from data-pipeline/
python3 build.py        # inlines src/* into dist/btc-miner-iso.html
```

## Layout
- `src/sim.js` simulation core (no DOM; headless test with `node test_sim.js`)
- `src/ui.js` windows, HUD and Test panel
- `src/world.js`, `src/city.js`, `src/cosmetics.js` isometric world
- `data-pipeline/` historic price, network hashrate, difficulty and hardware timeline (see its README for sources and estimates)
