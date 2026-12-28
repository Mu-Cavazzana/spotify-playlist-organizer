# Playlist Organizer

Reorder your Spotify playlists from the browser, without adding or removing a single song.

![Preview of a playlist before and after sorting by newest first](docs/preview.png)

*Screenshots use made-up playlists.*

## Why

Spotify adds new songs to the end of a playlist. Sorting by "Recently added" only changes the view on your own device, so people who follow your playlist still find the oldest songs first.

Playlist Organizer changes the real order (Spotify calls it "Custom order"). Everyone who opens the playlist sees it, and the link and followers stay the same.

## What it does

- Finds a playlist by name, which helps when you have many.
- Sorts by date added, title, artist, album, release date or duration, or shuffles.
- Shows a preview first, where you can drag songs to other places.
- Pins songs to the top, so new ones come right below them.
- Organizes several playlists at once with the same order.
- Lists repeated songs, without removing them.
- Downloads the song list as a CSV file, to keep a copy.
- Changes nothing until you press **Apply**.
- Undoes the last change, even after you close the page, in the same browser.
- Works with repeated songs, unavailable songs, podcasts and local files.
- Reads the playlist again at the end, to check the order and that no song is missing.
- Speaks English and Portuguese.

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
2. Choose the new order and look at the preview. Use the pin to keep a song at the top, or drag a song by its handle. With the keyboard, select the handle and press the arrow keys.
3. Press **Apply** and keep the page open until it finishes.
   To see the result in the Spotify app, sort the playlist by **Custom order**. Other views, such as "Recently added", hide it.
4. Press **Undo** if you want the previous order back.

To organize several playlists, press **Select several**, tick them and open the preview.

Undo is available while the playlist stays exactly as this app left it. If you add or move songs afterwards, it is turned off, so it never overwrites those changes.

### Desktop shortcut

In Chrome or Edge, **Menu > Create desktop shortcut** installs the page as an app with its own icon. The app keeps a copy of the files in the browser, so it also opens with the local server off. After you update the repository, open it once with the server running to get the new version.

## Privacy and safety

- There is no server. Your browser talks directly to Spotify.
- Login uses Authorization Code with PKCE. There is no client secret, and you should never paste one here.
- The login is forgotten when you close the tab. The Client ID, the pinned songs, the language and the order needed for Undo stay in your browser.
- It asks for three permissions: read your private playlists, change your public playlists and change your private playlists.

## How it works

Plain HTML, CSS and JavaScript modules. No framework, no build step, no dependencies.

| File | Job |
| --- | --- |
| `src/sort.js` | Decides the new order. Ties keep their current order. |
| `src/arrange.js`, `src/drag.js` | Pin, shuffle and move songs by hand. |
| `src/planner.js` | Turns the new order into a short list of block moves. |
| `src/organizer.js` | Applies the moves, checks them and handles interruptions. |
| `src/search.js` | Finds playlists by name. |
| `src/duplicates.js`, `src/csv.js` | Find repeated songs and write the CSV file. |
| `src/undo.js` | Remembers the previous order. |
| `src/spotify.js` | Talks to the Spotify Web API and waits when asked to. |
| `src/auth.js` | Handles the login. |
| `src/app.js` | Starts the page and handles navigation. |
| `src/playlist-view.js`, `src/batch-view.js` | Show one playlist, or several at once. |
| `src/dom.js`, `src/ages.js`, `src/tint.js` | Help draw the page. |
| `src/i18n.js`, `src/pt.js` | Handle the languages. |
| `src/shortcut.js`, `sw.js` | Create the shortcut and keep the files for it. |

**Few moves.** Spotify can move a block of neighboring songs in one request. Finding the smallest possible number of block moves is an NP-hard problem, so the planner builds good plans and keeps the shortest. Reversing 120 songs takes 61 moves instead of the 119 needed when moving them one by one.

**Changes made elsewhere.** Spotify does not report an error when a playlist changes during the process, and in testing the version id returned after a move did not match the one read afterwards. The app compares the songs themselves instead: after every move in playlists of up to 200 songs, and every few moves in longer ones. If something is different, it stops and says what happened.

## Tests

```sh
npm test
```

The tests need Node.js 20 or newer and run against a small simulated Spotify, so they never touch a real account.

## License

[MIT](LICENSE). The Figtree font is included under the [SIL Open Font License](fonts/OFL.txt).

This is an independent project, not affiliated with or endorsed by Spotify.
