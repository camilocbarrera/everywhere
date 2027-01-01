# everywhere

Making a film for someone? Follow [skills/everywhere/SKILL.md](skills/everywhere/SKILL.md).

Changing the code? Read on.

```
cli.ts            commands
src/trip.ts       trip.json: schema, airports, errors people can act on
src/timeline.ts   trip → what happens when, counted in ticks of the song
src/camera.ts     time → where the camera looks
src/view.ts       framing, and the closing shot
src/geo.ts        the planet, in unit vectors
src/arrange.ts    labels that don't touch
src/stage/        the browser: map, lens, plane, ink
src/render/       Node: server, tiles, workers, ffmpeg, beat detection
```

- A frame is a function of time and nothing else. No clocks, no randomness, no state carried between frames: workers draw them out of order.
- Everything in `src/` outside `stage` and `render` is pure. Keep it that way and test it there.
- Positions are vectors in earth radii, never pairs of degrees. That's why the date line is not a special case.
- Distances are metres of ground across the frame, never zoom levels.
- Node runs the TypeScript as it is: only erasable syntax, and imports keep their `.ts`.
- `npm run typecheck && npm test` before you finish. If it changes what is on screen, look at stills of both examples.
- Never commit anyone's trips, photos or songs. Examples are made up.
