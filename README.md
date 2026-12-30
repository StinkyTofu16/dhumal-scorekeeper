# Dhumal scorekeeper

A score tracker for the card game Dhumal (also called Dhumbal or Jhyap). It installs to a phone's Home Screen and works offline.

## Turn on the website

In this repository: **Settings > Pages > Deploy from a branch**, choose `main` and `/ (root)`, then **Save**. On a free GitHub plan the repository has to be public for this.

## Install it

- **iPhone:** open the site in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open the site in Chrome, tap the menu, then **Add to Home screen** or **Install app**.

Games are saved on the device you play on. They don't sync between devices.

## Online play

One person creates a room and shares its 5-character code. Their phone is the host: it deals, checks every move and must keep the app open. Phones talk through four free public MQTT relays at once, and any one they share is enough, with messages encrypted between the host and each player. The relays come with no uptime promise. To use others, change `RELAYS` in `net.js`.

`game.js` holds the card rules, `net.js` the connection and `online.js` the screens.

## Default rules

- Out when over 100. Landing on exactly 100 resets to 75.
- J, Q, K are worth 11, 12, 13.
- Getting dhumalled (a wrong call) costs a flat 25. Whoever caught the caller (a hand equal or lower) scores 0, and everyone else scores their hand.

All of these can be changed in the app under **Players and rules**.

The code is plain HTML, CSS and JavaScript with no build step.
