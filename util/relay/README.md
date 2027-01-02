# The relay

Two devices in The Scribble Inn talk to each other directly. Mobile networks and offices often do not allow that, and then a relay (TURN) has to
pass on what they say. `games/scribble_inn.html` → this Worker → a key that is good for twelve hours → Cloudflare Realtime TURN.
Browsers use the relay only where there is no direct way. Without this Worker the page works as before, and tells people on such a network why not.

**Cost:** the first 1,000 GB a month are free, then $0.05 per GB ([pricing](https://developers.cloudflare.com/realtime/turn/faq/)). Drawings are strokes,
not video, so an evening is a few MB.

## Setting it up (once, about five minutes)

Needs Node.js 20.3 or newer and the Cloudflare account that already runs `chatgpt.tobiasmue91.workers.dev`.

1. **Key.** Open [Realtime → TURN Server](https://dash.cloudflare.com/?to=/:account/realtime/turn) and create a TURN key, for example `gptgames`.
   Copy the **key ID** and the **secret**; the secret is shown only this once.
2. **Worker.** In this folder (`util/relay`):

   ```sh
   npx wrangler@4.86.0 login
   ```
   ```sh
   npx wrangler@4.86.0 deploy
   ```
   ```sh
   npx wrangler@4.86.0 secret put TURN_KEY_ID
   ```
   ```sh
   npx wrangler@4.86.0 secret put TURN_KEY_API_TOKEN
   ```

   The last two ask for the key ID and the secret: paste them. `deploy` should print `https://relay.tobiasmue91.workers.dev`; if it is another
   address, put that one into `RELAY` in `games/scribble_inn.html`.
3. **Try it:**

   ```sh
   curl -X POST -H "Origin: https://www.gptgames.dev" https://relay.tobiasmue91.workers.dev
   ```

   `{"iceServers":[…]}` is right. `{"error":"relay"}` means that the key ID or the secret is wrong.

## Living with it

- How much goes through it stands under *Realtime → TURN Server*. Somebody could take a key from the page and use the relay for something else until
  it runs out; if the numbers jump, delete the TURN key there and make a new one.
- To stop it: `npx wrangler@4.86.0 delete`.
