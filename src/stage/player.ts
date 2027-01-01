import type { Trip } from "../trip.ts";
import type { createFilm } from "./film.ts";

type Film = Awaited<ReturnType<typeof createFilm>>;

export function createPlayer(film: Film, song: Trip["song"], controls: HTMLElement) {
  const button = document.createElement("button");
  const clock = document.createElement("output");
  const seek = Object.assign(document.createElement("input"), {
    id: "seek",
    type: "range",
    min: "0",
    step: "0.01",
  });
  seek.max = String(film.length - 0.01);
  controls.replaceChildren(button, seek, clock);

  const audio = song.file ? new Audio("/song") : undefined;
  const lead = song.drop - film.drop;
  let playing = false;
  let origin = 0;
  let drawing = false;
  let wanted: number | undefined = Number(sessionStorage.getItem("t") ?? 0);

  async function draw() {
    if (drawing) return;
    drawing = true;
    while (wanted !== undefined) {
      const t = wanted;
      wanted = undefined;
      await film.show(t);
      seek.value = String(t);
      clock.value = t.toFixed(2);
      sessionStorage.setItem("t", String(t));
    }
    drawing = false;
  }

  function play(on: boolean) {
    playing = on;
    button.textContent = on ? "pause" : "play";
    origin = performance.now() - Number(seek.value) * 1000;
    if (!audio) return;
    if (!on) return audio.pause();
    audio.currentTime = Math.max(0, Number(seek.value) + lead);
    void audio.play();
  }

  function tick() {
    if (playing) {
      const t = (performance.now() - origin) / 1000;
      if (t >= film.length) {
        seek.value = "0";
        play(true);
      } else wanted = t;
      void draw();
    }
    requestAnimationFrame(tick);
  }

  button.onclick = () => play(!playing);
  seek.oninput = () => {
    play(false);
    wanted = Number(seek.value);
    void draw();
  };
  addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.target === button) return;
    event.preventDefault();
    play(!playing);
  });
  play(false);
  void draw();
  tick();
}
