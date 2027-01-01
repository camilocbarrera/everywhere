import { writeFile } from "node:fs/promises";

const SOURCE = "https://davidmegginson.github.io/ourairports-data/airports.csv";

/** Airports the source files under the town they stand in, by the city people fly to. */
const CITIES: Record<string, string> = {
  Athens: "ATH",
  Bali: "DPS",
  Basel: "BSL",
  Bogotá: "BOG",
  Bucharest: "OTP",
  Caracas: "CCS",
  Cologne: "CGN",
  Dallas: "DFW",
  Edinburgh: "EDI",
  Frankfurt: "FRA HHN",
  Istanbul: "SAW",
  Kraków: "KRK",
  "Kuala Lumpur": "KUL",
  London: "LTN",
  "Los Cabos": "SJD",
  Milan: "MXP LIN BGY",
  Montevideo: "MVD",
  Montreal: "YUL",
  Nagoya: "NGO",
  Naples: "NAP",
  "Panama City": "PTY",
  Paris: "BVA",
  "Rio de Janeiro": "GIG",
  Taipei: "TPE",
  Tokyo: "NRT",
  Venice: "VCE",
  Warsaw: "WMI",
  Washington: "IAD",
  Zagreb: "ZAG",
};
const cityOf = new Map(
  Object.entries(CITIES).flatMap(([city, codes]) => codes.split(" ").map((code) => [code, city])),
);

const row = (line: string) =>
  [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map(([, cell = ""]) =>
    cell.replace(/^"|"$/g, "").replaceAll('""', '"'),
  );

const [header = "", ...lines] = (await (await fetch(SOURCE)).text()).trim().split("\n");
const columns = row(header);

const airports = lines
  .map((line) => Object.fromEntries(row(line).map((cell, i) => [columns[i], cell])))
  .filter(
    (a) =>
      a.iata_code?.length === 3 && a.scheduled_service === "yes" && Math.abs(Number(a.latitude_deg)) < 85,
  )
  .map((a) => {
    const city = cityOf.get(a.iata_code!) ?? (a.municipality || a.name || "").replace(/\s*[(,/].*/, "");
    const at = [a.longitude_deg, a.latitude_deg].map((n) => Number(Number(n).toFixed(4)));
    return [a.iata_code, [city, a.iso_country?.toLowerCase(), ...at]] as const;
  })
  .sort(([a = ""], [b = ""]) => (a < b ? -1 : 1));

const body = airports.map(([code, airport]) => `${JSON.stringify(code)}:${JSON.stringify(airport)}`);
await writeFile(new URL("../data/airports.json", import.meta.url), `{\n${body.join(",\n")}\n}\n`);
console.log(`${airports.length} airports`);
