import os from "node:os";
import type { Adapter } from "./types.js";
import { linux } from "./linux.js";
import { windows } from "./windows.js";

const generic: Adapter = { storageRoot: () => "/", battery: async () => null, gateway: async () => null };
export const adapter: Adapter = os.platform() === "win32" ? windows : os.platform() === "linux" ? linux : generic;

