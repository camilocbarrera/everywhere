<h1 align="center">everywhere</h1>

<p align="center">Every place you went this year, as a vertical film.<br>Your agent finds the trips. This draws them.</p>

<p align="center"><img src="docs/demo.webp" width="560" alt="Two films side by side: a plane crossing the world from Lisbon, and another one going back and forth between home and the same coffee shop in Barcelona"></p>

## Make yours

Tell your coding agent, the one that can read your mail or calendar:

> Check my email for every trip I took this year, then use https://github.com/camilocbarrera/everywhere to make me the video.

It finds the trips, shows you the list, and hands you an mp4 once you say it's right. No email? Give it the list of cities. Nowhere to go this year? Home, the gym (once) and the same coffee shop also make a film.

The instructions it follows are in [skills/everywhere](skills/everywhere/SKILL.md).

## Or by hand

You need Node 22.18+, ffmpeg and Chrome.

```sh
git clone https://github.com/camilocbarrera/everywhere && cd everywhere && npm install
```

Write where you went in `trip.json`:

```json
{
  "title": ["Everywhere I went", "in 2026"],
  "home": "AMS",
  "stops": ["LIS", "AMS", "JFK", "MEX", "AMS"]
}
```

```sh
npm run preview   # watch it in the browser, reloading as you edit
npm run render    # 1080×1920, 60 fps, in out/
```

That's a whole film. When you want more, [examples](examples) has places without an airport, and [trip.schema.json](trip.schema.json) has the rest: photos or clips to open with, a label for home, miles, other languages.

## Your song

```sh
npm run beat media/song.m4a
```

It prints the tempo and the drop. Put them in `trip.json` and the globe falls on the drop, with every landing in time. Or leave the film silent and add the music in the app where you post it.

## Your data

It stays with you. `trip.json`, `media` and `out` are ignored by git. Nothing is uploaded: the only requests are for the satellite tiles the film flies over, kept in `.cache` so they're asked for once. If home is a pair of coordinates, it moves up to a kilometre before anything is drawn.

And post it once you're back.

## How it works

A frame is a function of time, so five pages draw the film at once, each its own stretch, and ffmpeg joins them. About 20 seconds for a 15 second film on a laptop.

MapLibre draws the planet. Everything else, the plane, the routes and the names, goes through [a copy of its lens](src/stage/lens.ts) that follows it from the globe to the street. The camera is [one pure function](src/camera.ts), and a test fails if it ever jolts.

## Credits

Imagery by Esri, Vantor and Earthstar Geographics, under [Esri's terms](https://www.esri.com/en-us/legal/terms/full-master-agreement): their credit stays on screen. To use another source, change [one file](src/render/imagery.ts). Airports from [OurAirports](https://ourairports.com/data/), borders from [Natural Earth](https://www.naturalearthdata.com/), flags from [flag-icons](https://flagicons.lipis.dev/), type by Inter and Sofia Sans.

[MIT](LICENSE)
