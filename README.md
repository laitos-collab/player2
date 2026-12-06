# Player 2

A gaming buddy pinger for BUSY Bar. Your friend asks "T'es là ?", "On game ?" or "Vocal ?" from Telegram; the bar lights up, and you answer with the wheel without picking up your phone.

## Try it in 30 seconds

No setup needed: without a bot token the app runs a demo with a pretend friend. (The real thing needs a Telegram bot token: see Setup below.)
1. Open the app: after 4 seconds the gamepad blinks and the friend asks "T'ES LA ?". The back screen shows the friend's time in France.
2. **Turn the wheel** to choose an answer, then **OK** to send it. The pretend friend answers a few seconds later.
3. **Hold OK** to say you are free to play, **Start** to mark a ping as seen.

<img src="screenshots/front-1@8x.png" width="576" alt="Player 2, a ping on the front display">
<img src="screenshots/front-3@8x.png" width="576" alt="Player 2, choosing an answer">
<img src="screenshots/front-4@8x.png" width="576" alt="Player 2, the friend's answer">
<img src="screenshots/back-2@8x.png" width="480" alt="Player 2, the back display">

## What it shows

- **Front:** a gamepad that blinks when a ping is waiting, the question, and your friend's name.
- **Back:** your friend's local time, the last ping (when it came, what time it was for them), your answer and the last three pings.

## Controls

| Key | Action |
| --- | --- |
| Wheel | Choose an answer: J'arrive, 5 min, 15 min, Après le souper, Pas ce soir |
| OK | Send the chosen answer |
| OK (hold) | "Dispo !": tell your friend you are free to play |
| Start | Mark the ping as seen ("VU") |
| Back | Quit |

## Setup (Telegram)

1. In Telegram, talk to **@BotFather**, send `/newbot` and keep the token it gives you.
2. In the app's settings on the BUSY Bar, paste the token in **token**, your friend's name in **friend**, and pick their time zone.
3. Start the app: the back screen shows a 4-digit code.
4. Your friend opens a chat with your bot and sends that code. They are paired, and the bot gives them three buttons: T'es là ?, On game ?, Vocal ?.

To use the bot in a group instead, send `/setprivacy` to @BotFather and turn privacy off for the bot, then send the code in the group.

Without a token the app runs a **demo**: a pretend friend pings you every few seconds, so you can try it.

## Privacy

The bot token stays on your BUSY Bar. The app only talks to `api.telegram.org`. It keeps the paired chat and the last five pings on the device, and nothing else.

## License

MIT
