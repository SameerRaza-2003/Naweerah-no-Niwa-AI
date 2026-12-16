// All sounds in one plain JSON answer. Download managers (IDM and others) grab every request that
// looks like an audio file, which leaves the page silent and fills the screen with pop-ups.
import { readdir, readFile } from "node:fs/promises";
import { join, parse } from "node:path";

export const dynamic = "force-dynamic";              // the voice clips may be fetched after the build

export async function GET() {
  const sounds: Record<string, string> = {};
  for (const folder of ["voice", "fx", "own"]) {
    const path = join(process.cwd(), "sounds", folder);
    for (const file of await readdir(path).catch(() => [])) sounds[parse(file).name] = (await readFile(join(path, file))).toString("base64");
  }
  return Response.json(sounds);
}
