import { createRoot } from "react-dom/client";
import { appName } from "../shared/app.js";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <main className="grid min-h-screen place-items-center bg-zinc-950 text-zinc-100">
    <h1 className="text-2xl font-semibold">{appName}</h1>
  </main>,
);
