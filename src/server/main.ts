import { launch } from "./launch.js";

launch().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
