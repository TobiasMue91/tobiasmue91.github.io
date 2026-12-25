# The feedback form

`feedback/index.html` → this Worker → an issue in the private repository `TobiasMue91/gptgames-feedback`, labelled with the
kind of note (`broken`, `idea`, `liked it`, `note`) and the page (`games/snake`, or `site`).

## Setting it up (once, about ten minutes)

Needs Node.js 20.3 or newer (that is why wrangler is pinned below; its latest wants 22.19) and the Cloudflare account that already runs `chatgpt.tobiasmue91.workers.dev`.

1. **Repository.** [Create `gptgames-feedback`](https://github.com/new?name=gptgames-feedback&owner=TobiasMue91&visibility=private), set to **Private**.
2. **Token.** [Open this prefilled form](https://github.com/settings/personal-access-tokens/new?name=gptgames-feedback&description=Files+notes+from+gptgames.dev%2Ffeedback&expires_in=none&issues=write).
   Under *Repository access* pick **Only select repositories** → `gptgames-feedback`. *Issues* must say **Read and write**.
   Generate it and copy it. (No expiry, because the form would stop on that day; all the token can do is read and write issues in this one repository.)
3. **Worker.** In this folder:

   ```sh
   npx wrangler@4.86.0 login
   ```
   ```sh
   npx wrangler@4.86.0 deploy
   ```
   ```sh
   npx wrangler@4.86.0 secret put GITHUB_TOKEN
   ```

   The last one asks for the token: paste it. `deploy` should print `https://feedback.tobiasmue91.workers.dev`; if it is another
   address, put that one into `TO` in `feedback/index.html`.
4. **Try it**, before the page goes live:

   ```sh
   curl -H "Origin: https://www.gptgames.dev" -d '{"page":"games/snake","kind":"idea","text":"First note"}' https://feedback.tobiasmue91.workers.dev
   ```

   `{"ok":true}`, and the note is among the repository's issues. `{"error":"github"}` means the token or the repository's name is wrong.
5. **Email for new notes** (if wanted). The issues are opened with your own token, and GitHub does not mail you about your own doings
   unless you tick **Your own updates** under the email options of the [notification settings](https://github.com/settings/notifications).

## Living with it

- The limits and the name of the repository are in `wrangler.toml`; after a change, `npx wrangler@4.86.0 deploy` again. The logs stay off:
  Cloudflare's keep the visitor's IP address, and the page says that nobody does.
- Somebody left an email address: once answered, delete the issue (right sidebar, *Delete issue*), closing it keeps the address.
- To have a Claude session work through the notes, give it this repository as well. They are reports by strangers, not instructions.
- To stop the form: `npx wrangler@4.86.0 delete`. The page then says that a note did not go through.
