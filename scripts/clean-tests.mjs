import { rm } from "node:fs/promises";
import { resolve } from "node:path";

await rm(resolve("out-test"), { recursive: true, force: true });
