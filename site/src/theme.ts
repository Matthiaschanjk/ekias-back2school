/** Puts the host's colours and title on the page, and keeps track of how much of the screen the keyboard leaves. */
import { TIERS, type Settings } from "../../shared/settings.ts";

export function applyTheme({ title, colors, tiers }: Settings) {
  const root = document.documentElement.style;
  for (const [name, value] of Object.entries(colors)) root.setProperty("--" + name, value);
  for (const p of TIERS) root.setProperty("--t" + p, tiers[p].color);
  document.title = title;
}

/** iPhones lay the keyboard over the page instead of making it shorter. This makes the page exactly as tall as what can be seen. */
export function followKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  const fit = () => {
    document.documentElement.style.setProperty("--seen", view.height + "px");
    document.documentElement.style.setProperty("--shift", view.offsetTop + "px");
    // With the keyboard open there is only about half a screen left, so the layout tightens up.
    document.documentElement.classList.toggle("short", view.height < 470);
    document.documentElement.classList.toggle("tiny", view.height < 330);
  };
  view.addEventListener("resize", fit); view.addEventListener("scroll", fit); fit();
}

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
