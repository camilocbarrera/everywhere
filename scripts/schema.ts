import { writeFile } from "node:fs/promises";
import { z } from "zod";
import { tripSchema } from "../src/trip.ts";

const schema = z.toJSONSchema(tripSchema, { io: "input" });
await writeFile(new URL("../trip.schema.json", import.meta.url), `${JSON.stringify(schema, null, 2)}\n`);
