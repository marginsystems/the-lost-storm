# Stilled Reach traversal in Chrome

Use a disposable offline Vite session on a Mergestorm Cloud NVIDIA machine. Keep the game server URL unset. The replay changes only the disposable character and is never imported by the shipped game. Use a fresh profile for each run.

The route uses the Descent Table command at Depth 5 with layout 2, seed 23, no pins and the left branch of the first fork. The driver positions the character once, then issues ordinary movement commands six metres either side of the fork every 2.3 seconds. It waits for movement past the fork after warmup and checks the 3456 × 1836 drawing buffer. The player is invulnerable so the traversal sample can finish independently of gear. Use live play separately for combat, loot and the return portal.

Run this command through `box_run` from the absolute worktree root with `size: "nvidia"`. Set `OUT` to separate paths for each version. Fetch `measure/**` and follow `box_wait` through completion. The machine's `measure-page` launches Chrome muted. The bootstrap also mutes the game and sets High at 2× density, 4× MSAA, 2048 shadows, bloom and wet effects before it starts.

```bash
set -eu
OUT=measure/before
mkdir -p "$OUT"
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5247 --strictPort >"$OUT/vite.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
curl -fsS --retry 20 --retry-all-errors --retry-delay 1 http://127.0.0.1:5247/play/ >/dev/null
measure-page 'http://127.0.0.1:5247/play/?mute=1&quality=desktop' \
  --before '(()=>{ if(location.pathname!=="/play/")return; const k="the-lost-storm.audio.v1"; localStorage.setItem(k,JSON.stringify({volumes:{master:0,effects:0,voice:0,ambience:0},muted:true})); if(!JSON.parse(localStorage.getItem(k)).muted||new URL(location.href).searchParams.get("mute")!=="1")throw Error("Mute failed"); localStorage.setItem("the-lost-storm.settings.v1",JSON.stringify({graphics:{quality:"high",display:{resolution:"2",samples:"4",shadows:"2048",bloom:"on"},showFps:true,lensWater:true,streakEffects:true}})); localStorage.setItem("lost-storm.hero","woman"); addEventListener("DOMContentLoaded",()=>{const s=document.createElement("script");s.type="module";s.src="/tools/descent-replay.ts";document.head.append(s);});})()' \
  --ready 'document.documentElement.dataset.reach === "moving"' \
  --ready-seconds 300 --seconds 24 --out "$OUT"
```

For a comparison against a revision without the driver, copy `tools/descent-replay.ts` into that worktree. Confirm the route and graphics readout in `page.png`. Check the NVIDIA renderer, canvas size, errors, quiet machine and steady measurement flags in `report.json`. Compare the browser frame intervals and the game's submitted scene intervals separately. The game may defer a draw while earlier frames are queued.
