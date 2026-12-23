const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;
/** Joins the parts of an emoji such as a family, and picks its colourful form. Not invisible in there. */
const JOINER = /(?<=\p{Extended_Pictographic}\p{Emoji_Modifier}?\ufe0f?)\u200d(?=\p{Extended_Pictographic})/gu;
const KEPT = "\ue000";

const visible = (text) => text.replaceAll(KEPT, "").replace(JOINER, KEPT).replace(INVISIBLE, "").replaceAll(KEPT, "\u200d");

/** Cuts between characters, never through one: half an emoji is a broken sign. */
function cut(text, most) {
  if (text.length <= most) return text;
  let kept = "";
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    if (kept.length + segment.length > most) break;
    kept += segment;
  }
  return kept.trim();
}

/** What somebody typed, as one line. */
export const line = (value, most) => cut(visible(String(value ?? "").replace(/\s+/g, " ")).trim(), most);

/** The same with its line breaks, at most one empty line between two. */
export function lines(value, most) {
  const clean = String(value ?? "").split(/\r\n|\r|\n/).map((part) => visible(part.replace(/\t/g, " ")).trimEnd());
  return cut(clean.join("\n").replace(/\n{3,}/g, "\n\n").trim(), most);
}
