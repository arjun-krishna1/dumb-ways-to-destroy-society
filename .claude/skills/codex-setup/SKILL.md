---
name: codex-setup
description: Install the Codex CLI and sign it in to the user's ChatGPT subscription with a device code. Do this at the start of every new cloud session, before any work that needs image generation (sprites, mockups, screenshots) or Codex. Also use when `codex` is missing or reports it is not logged in.
---

# Codex setup for cloud sessions

The user wants Codex available in every new cloud session, signed in to their
ChatGPT subscription (not an API key). Cloud containers are ephemeral, so the
login does not carry over: check at the start of each session and redo it
without being asked.

## Steps

1. Check the current state:

   ```bash
   codex --version && codex login status
   ```

   If it is installed and logged in, stop here.

2. Install if missing (the environment's setup script normally does this):

   ```bash
   npm install -g @openai/codex
   ```

3. Make sure the session's environment allows `api.openai.com`,
   `auth.openai.com` and `chatgpt.com`. If a request to one is refused by the
   network proxy, propose adding exactly those hosts with the environment
   tools. Do not ask for an API key.

4. Start the device-code login in the background, writing to a log in the
   scratchpad, then read the log:

   ```bash
   nohup codex login --device-auth > codex-login.log 2>&1 &
   ```

5. Give the user the link (`https://auth.openai.com/codex/device`) and the
   one-time code from the log. The code expires in 15 minutes. Carry on with
   other work while waiting.

6. Confirm with `codex login status` before relying on Codex. If the code
   expired, start a new login and send the new code.

## Notes

- Never print, commit or copy `~/.codex/auth.json`.
- Use Codex's image generation for game art: sprites, backdrops, mockups.
