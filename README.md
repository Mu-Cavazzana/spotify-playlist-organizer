<div align="center">

<img src="icon.svg" alt="" width="72">

# Playlist Organizer

**Reorder your Spotify playlists for everyone, not just for you.**

[![Tests](https://github.com/Mu-Cavazzana/spotify-playlist-organizer/actions/workflows/test.yml/badge.svg)](https://github.com/Mu-Cavazzana/spotify-playlist-organizer/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-ffc857)](LICENSE)
[![No dependencies](https://img.shields.io/badge/dependencies-none-7a70c8)](package.json)

[Features](#features) &nbsp;&nbsp; [Get started](#get-started) &nbsp;&nbsp; [Questions](#questions) &nbsp;&nbsp; [How it works](#how-it-works)

<img src="docs/demo.gif" alt="A playlist with the oldest songs first. After pressing Apply, the newest songs are at the top." width="100%">

</div>

## Why

I have a playlist with more than 130 songs, and I add new ones all the time. But Spotify puts every new song at the end. People open the playlist, see the same old songs at the top and think it is never updated. Then they stop listening.

Sorting by "Recently added" does not solve it, because that only changes what I see on my own device. So I built Playlist Organizer. It changes the playlist's real order, which Spotify calls **Custom order**, so everyone finds the new songs first. The link, the followers and the date each song was added stay the same.

## Features

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/by-hand.png" alt="Two pinned songs at the top and another song being dragged"><br>
<b>Pin and drag</b><br>
Keep favorites at the top and place any song by hand before applying.
</td>
<td width="50%" valign="top">
<img src="docs/several.png" alt="Four playlists ready to receive the same order"><br>
<b>Several playlists at once</b><br>
Pick an order and use it on as many playlists as you want.
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/repeated.png" alt="A list of repeated songs with their positions"><br>
<b>Repeated songs</b><br>
See what appears twice and where. Nothing is removed.
</td>
<td valign="top">
<img src="docs/portuguese.png" alt="The same page in Portuguese"><br>
<b>English and Portuguese</b><br>
Switch the language in the menu.
</td>
</tr>
</table>

- **Eight orders:** newest, oldest, title, artist, album, release date, shortest and shuffle.
- **Preview:** compare the playlist now and after, song by song.
- **Undo:** go back to the previous order, even after closing the page.
- **Backup:** download the song list as a CSV file.
- **Desktop shortcut:** open it like an app, even with the local server off.

## Get started

You need a **Spotify Premium** account, which Spotify requires for creating an app, and [Node.js](https://nodejs.org).

**1. Download and start it**

```sh
git clone https://github.com/Mu-Cavazzana/spotify-playlist-organizer.git
cd spotify-playlist-organizer
npm start
```

<details>
<summary>I have Python instead of Node.js</summary>

Replace `npm start` with:

```sh
python -m http.server 5500 --bind 127.0.0.1
```

</details>

**2. Open <http://127.0.0.1:5500/>**

Use this exact address. Spotify does not accept `localhost`.

**3. Connect your Spotify**

The page shows how to create a free app in the [Spotify dashboard](https://developer.spotify.com/dashboard) and where to paste its Client ID. You only do this once.

**4. Organize**

Open a playlist, choose an order, check the preview and press **Apply**.

## Questions

<details>
<summary><b>I pressed Apply, but Spotify still shows the old order. Why?</b></summary>
<br>

Your Spotify app is probably sorting that playlist by something else, such as "Recently added". Change the sorting to **Custom order** to see the real one. That setting only affects your own device.

</details>

<details>
<summary><b>Can it delete or add songs?</b></summary>
<br>

No. It only sends requests that move songs. At the end, it reads the playlist again to check the order and that every song is still there.

</details>

<details>
<summary><b>What happens if something fails halfway?</b></summary>
<br>

It stops, reads the playlist again and tells you what happened. You can apply again to finish or undo what was already moved.

</details>

<details>
<summary><b>Why do I have to create my own Spotify app?</b></summary>
<br>

Spotify limits a personal app to a few approved users, so one shared app would not work for everyone.

</details>

<details>
<summary><b>Where does my data go?</b></summary>
<br>

Your browser talks directly to Spotify, with no server in between. The login is forgotten when you close the tab. The Client ID, pinned songs, language and undo history stay in your browser. The app asks for permission to read your private playlists and to change your public and private ones.

</details>

<details>
<summary><b>When is Undo not available?</b></summary>
<br>

When the playlist changed after the last time you organized it here. Undoing would mix up those changes, so the button disappears.

</details>

## How it works

Plain HTML, CSS and JavaScript modules, with no framework and no build step.

```mermaid
flowchart LR
    A[Preview] -->|Apply| B[Move a block]
    B --> C{Check}
    C -->|more moves| B
    C -->|all done| D[Final check]
    C -->|something changed| E[Stop and explain]
```

**Fewer moves.** Spotify can move a block of neighboring songs in one request. Finding the smallest number of block moves is an NP-hard problem, so [`planner.js`](src/planner.js) builds good plans and keeps the shortest. Reversing 120 songs takes 61 moves, instead of 119 when moving them one by one.

**Changes made elsewhere.** Spotify does not report an error if the playlist changes along the way. [`organizer.js`](src/organizer.js) compares the songs themselves after every move, or every few moves in playlists with more than 200 songs, and stops if something is different.

**Safe login.** [`auth.js`](src/auth.js) uses Authorization Code with PKCE, so there is no client secret.

<details>
<summary>What each file does</summary>
<br>

| File | Job |
| --- | --- |
| `src/app.js` | Starts the page and handles navigation. |
| `src/playlist-view.js`, `src/batch-view.js` | Show one playlist, or several at once. |
| `src/sort.js`, `src/arrange.js`, `src/drag.js` | Decide the new order: sorting, pins and changes by hand. |
| `src/planner.js` | Turns the new order into a short list of block moves. |
| `src/organizer.js`, `src/undo.js` | Apply the moves, check them and remember the previous order. |
| `src/spotify.js`, `src/auth.js` | Talk to the Spotify Web API and handle the login. |
| `src/search.js`, `src/duplicates.js`, `src/csv.js` | Find playlists, find repeated songs and write the CSV file. |
| `src/dom.js`, `src/ages.js`, `src/tint.js` | Help draw the page. |
| `src/i18n.js`, `src/pt.js` | Handle the languages. |
| `src/shortcut.js`, `sw.js` | Create the desktop shortcut and keep the files for it. |

</details>

## Tests

```sh
npm test
```

The tests need Node.js 20 or newer. They run against a small simulated Spotify, so they never touch a real account.

## License

[MIT](LICENSE). The Figtree font uses the [SIL Open Font License](fonts/OFL.txt).

The images use made-up playlists. This is an independent project, not affiliated with or endorsed by Spotify.
