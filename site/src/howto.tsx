/** The rules, for people waiting in the lobby: three short sentences, and a small bag that shows the idea. Its question is the made-up one from questions.example.json. */
import type { Settings } from "../../shared/settings.ts";
import { plural } from "./bits.tsx";

export const HowTo = ({ settings }: { settings: Settings }) => (
  <section class="howto" aria-labelledby="howto">
    <div>
      <h2 id="howto">How it works</h2>
      <p>Name one thing that fits. The <b>rarer</b> your answer, the <b>deeper</b> it drops and the more it scores.</p>
      <p>Wrong guesses are free. {plural(settings.perRound, "question")}, {settings.seconds} seconds each.</p>
    </div>
    <figure aria-hidden="true">
      <figcaption>Name a colour</figcaption>
      <span class="thread"><b style={{ "--tier": "var(--t10)" }}>red<em>10</em></b></span>
      <span class="thread deep"><b style={{ "--tier": "var(--t85)" }}>indigo<em>85</em></b></span>
    </figure>
  </section>
);
