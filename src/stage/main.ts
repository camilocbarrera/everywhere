import "@fontsource/inter/600.css";
import "@fontsource/sofia-sans-condensed/700.css";
import { createFilm, type Reel } from "./film.ts";
import { createPlayer } from "./player.ts";

declare global {
  interface Window {
    film?: { grab(t: number, quality: number): Promise<string> };
  }
}

const screen = document.querySelector<HTMLCanvasElement>("#screen")!;
const controls = document.querySelector<HTMLElement>("#controls")!;

const response = await fetch("/reel.json");
if (!response.ok) {
  const message = await response.text();
  controls.textContent = message;
  throw new Error(message);
}
const reel: Reel = await response.json();
const film = await createFilm(reel, screen, document.querySelector<HTMLElement>("#backdrop")!);

window.film = {
  async grab(t, quality) {
    await film.show(t);
    return screen.toDataURL("image/jpeg", quality).split(",")[1]!;
  },
};

if (!new URLSearchParams(location.search).has("render")) createPlayer(film, reel.trip.song, controls);
