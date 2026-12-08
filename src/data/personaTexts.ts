import { activePackId } from "../assets/pack";
import { personaText } from "./personas";
import { TEXTS } from "./tables";

/**
 * Puts the names of Fantastic Islands' people into the texts of the old game that the tables hold (the campaign's quest list says "Skull Miser" where this version has the Collector): called once at
 * start-up, after the version is chosen, like `applyMonsterNames`; a change of version reloads the page. Classic's texts stay as they are. Returns how many texts changed.
 */
export function applyPersonaTexts(texts: string[] = TEXTS as string[]): number {
  const pack = activePackId();
  if (pack !== "fantastic") return 0;
  let changed = 0;
  texts.forEach((text, i) => {
    const renamed = personaText(text, pack);
    if (renamed === text) return;
    texts[i] = renamed;
    changed++;
  });
  return changed;
}
