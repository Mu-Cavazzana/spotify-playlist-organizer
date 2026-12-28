# Playlist Organizer

Permanently reorder your Spotify playlists from the browser, without adding or removing a single song.

![Preview of a playlist before and after sorting by newest first](docs/preview.png)

*Screenshots use made-up playlists.*

## Why

Spotify adds new songs to the end of a playlist. Sorting by "Recently added" only changes the view on your own device, so people who follow your playlist still find the oldest songs first.

Playlist Organizer changes the real order (Spotify calls it "Custom order"). Everyone who opens the playlist sees it, and the link and followers stay the same.

## What it does

- Finds a playlist by name, which helps when you have many.
- Sorts by newest first, oldest first, title or artist, and shows a preview first.
- Changes nothing until you press **Apply**.
- Undoes the last change, even after you close the page, in the same browser.
- Works with repeated songs, unavailable songs, podcasts and local files.
- Reads the playlist again at the end, to check the order and that no song is missing.

<img src="docs/mobile.png" alt="The same screen on a phone" width="280">

## Set it up

You need a Spotify Premium account, which Spotify requires for creating an app, and either Node.js or Python.

1. Clone this repository and open its folder:

   ```sh
   git clone https://github.com/Mu-Cavazzana/spotify-playlist-organizer.git
   cd spotify-playlist-organizer
   ```

2. Start a local web server on port 5500:

   ```sh
   npm start
   ```

   Or, with Python: `python -m http.server 5500 --bind 127.0.0.1`

3. Open <http://127.0.0.1:5500/>. Use this address and not `localhost`, which Spotify does not accept.
4. Follow the steps on the page to create your app in the [Spotify dashboard](https://developer.spotify.com/dashboard) and paste its Client ID.

You only create the app once. Each person uses their own, because Spotify limits a personal app to a few approved users.

## Use it

1. Sign in, then search for one of your playlists and open it.
2. Choose the new order and look at the preview.
3. Press **Apply** and keep the page open until it finishes.
4. Press **Undo** if you want the previous order back.

Undo is available while the playlist stays exactly as this app left it. If you add or move songs afterwards, it is turned off, so it never overwrites those changes.

## Privacy and safety

- There is no server. Your browser talks directly to Spotify.
- Login uses Authorization Code with PKCE. There is no client secret, and you should never paste one here.
- The login is forgotten when you close the tab. The Client ID and the order needed for Undo stay in your browser.
- It asks for three permissions: read your private playlists, change your public playlists and change your private playlists.

## How it works

Plain HTML, CSS and JavaScript modules. No framework, no build step, no dependencies.

| File | Job |
| --- | --- |
| `src/sort.js` | Decides the new order. Ties keep their current order. |
| `src/planner.js` | Turns the new order into a short list of block moves. |
| `src/organizer.js` | Applies the moves, checks them and handles interruptions. |
| `src/search.js` | Finds playlists by name. |
| `src/undo.js` | Remembers the previous order. |
| `src/spotify.js` | Talks to the Spotify Web API and waits when asked to. |
| `src/auth.js` | Handles the login. |
| `src/app.js`, `src/ages.js` | Draw the page. |

**Few moves.** Spotify can move a block of neighboring songs in one request. Finding the smallest possible number of block moves is an NP-hard problem, so the planner builds good plans and keeps the shortest. Reversing 120 songs takes 61 moves instead of the 119 needed when moving them one by one.

**Changes made elsewhere.** Spotify does not report an error when a playlist changes during the process, and in testing the version id returned after a move did not match the one read afterwards. The app compares the songs themselves instead: after every move in playlists of up to 200 songs, and every few moves in longer ones. If something is different, it stops and says what happened.

## Tests

```sh
npm test
```

The tests need Node.js 20 or newer and run against a small simulated Spotify, so they never touch a real account.

## License

[MIT](LICENSE). The Familjen Grotesk font is included under the [SIL Open Font License](fonts/OFL.txt).

This is an independent project, not affiliated with or endorsed by Spotify.
