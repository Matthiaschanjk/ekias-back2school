import "@fontsource/lilita-one/latin-400.css";
import "@fontsource-variable/nunito/wght.css";
import { render } from "preact";
import { lazy, Suspense } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import "./style.css";
import { Drawings } from "./art.tsx";
import { Play } from "./play.tsx";
import { followKeyboard } from "./theme.ts";

// Players only download the game itself.
const Screen = lazy(() => import("./screen.tsx").then((m) => m.Screen));
const Host = lazy(() => import("./host/host.tsx").then((m) => m.Host));

/** #/EKEA is a room, #/screen the projector and #/host the host page. The last two take a room as well: #/screen/TEST. */
function where() {
  const [first = "", second = ""] = location.hash.replace(/^#\/?/, "").split("/"), code = (s: string) => (/^[a-z0-9]{2,12}$/i.test(s) ? s.toUpperCase() : "EKEA");
  return first === "screen" || first === "host" ? { page: first, code: code(second) } : { page: "play" as const, code: code(first) };
}
function App() {
  const [at, go] = useState(where);
  useEffect(() => { const move = () => go(where()); addEventListener("hashchange", move); return () => removeEventListener("hashchange", move); }, []);
  return <><Drawings /><Suspense fallback={null}>{at.page === "screen" ? <Screen code={at.code} /> : at.page === "host" ? <Host code={at.code} /> : <Play key={at.code} code={at.code} />}</Suspense></>;
}
followKeyboard();
render(<App />, document.getElementById("app")!);
