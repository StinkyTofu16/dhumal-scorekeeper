# Dhumal scorekeeper

A score tracker for the card game Dhumal (also called Dhumbal or Jhyap). It installs to a phone's Home Screen and works offline.

## Turn on the website

In this repository: **Settings > Pages > Deploy from a branch**, choose `main` and `/ (root)`, then **Save**. On a free GitHub plan the repository has to be public for this.

## Install it

- **iPhone:** open the site in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open the site in Chrome, tap the menu, then **Add to Home screen** or **Install app**.

Games are saved on the device you play on. They don't sync between devices.

## Default rules

- Out when over 100. Landing on exactly 100 resets to 75.
- J, Q, K are worth 11, 12, 13.
- A wrong call costs 25 plus the caller's hand, and nobody else scores.

All of these can be changed in the app under **Players and rules**.

The code is plain HTML, CSS and JavaScript with no build step.
