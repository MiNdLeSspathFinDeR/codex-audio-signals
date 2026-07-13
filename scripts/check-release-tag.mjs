import { readFile } from "node:fs/promises";
import path from "node:path";

const manifest = JSON.parse(await readFile(path.resolve("package.json"), "utf8"));
const tag = process.env.GITHUB_REF_NAME ?? process.argv[2];
const expected = `v${manifest.version}`;

if (!tag) {
  throw new Error("No release tag was provided through GITHUB_REF_NAME or argv.");
}
if (tag !== expected) {
  throw new Error(`Release tag ${tag} does not match package version ${expected}.`);
}

console.log(`Release tag ${tag} matches package.json.`);
