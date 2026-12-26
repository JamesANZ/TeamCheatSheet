// Prints the codebase split into review areas as JSON, for a workflow matrix.
import { execFileSync } from "node:child_process";
import { splitIntoAreas } from "../../src/lib/security/areas.ts";

const output = execFileSync("git", ["ls-files"], { encoding: "utf8" });
const files = output.split("\n").filter(Boolean);

process.stdout.write(`${JSON.stringify(splitIntoAreas(files))}\n`);
