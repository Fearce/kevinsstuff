import { createHash, randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";

/** Verified, short, funny, insult-free titles for the 7 original shared montages (numbers & links unchanged). */
export const OLD_MONTAGE_TITLES = Object.freeze({
  1: "Eight Zones, Zero Apologies",
  2: "Dottie's Stranglethorn Double Shift",
  3: "The Four-Lane Road Trip",
  4: "Tonky's Mage Clearance Sale",
  5: "Warlocks Took Over STV",
  6: "Badlands Déjà Vu",
  7: "Locky's Stranglethorn Monopoly",
});

/** Approved, licensed soundtrack catalog matching the PC's montage-music folder. */
export const APPROVED_MUSIC = Object.freeze([
  { file: "suno-blackrock-blitzkrieg.mp3", label: "Blackrock Blitzkrieg (Suno)", tags: ["metal", "aggressive", "fast", "rock", "dark"] },
  { file: "suno-felwood-reckoning.mp3", label: "Felwood Reckoning (Suno)", tags: ["dark", "rock", "epic"] },
  { file: "suno-plaguelands-overdrive.mp3", label: "Plaguelands Overdrive (Suno)", tags: ["metal", "fast", "aggressive", "rock"] },
  { file: "suno-silithus-cataclysm.mp3", label: "Silithus Cataclysm (Suno)", tags: ["epic", "heavy", "metal", "boss"] },
  { file: "suno-stranglethorn-bloodbath.mp3", label: "Stranglethorn Bloodbath (Suno)", tags: ["aggressive", "fast", "jungle", "metal"] },
  { file: "suno-tanaris-showdown.mp3", label: "Tanaris Showdown (Suno)", tags: ["rock", "duel", "western"] },
  { file: "suno-winterspring-surge.mp3", label: "Winterspring Surge (Suno)", tags: ["frost", "synth", "synthwave", "fast"] },
  { file: "lyria-alterac-stormfront.mp3", label: "Alterac Stormfront (Lyria)", tags: ["epic", "frost", "battle"] },
  { file: "lyria-arathi-blacksmith.mp3", label: "Arathi Blacksmith (Lyria)", tags: ["rock", "clash", "medium"] },
  { file: "lyria-blackrock-ambush.mp3", label: "Blackrock Ambush (Lyria)", tags: ["dark", "tense", "stealth"] },
  { file: "lyria-burning-steppes-inferno.mp3", label: "Burning Steppes Inferno (Lyria)", tags: ["fire", "metal", "aggressive"] },
  { file: "lyria-gurubashi-arena.mp3", label: "Gurubashi Arena (Lyria)", tags: ["arena", "hype", "duel", "epic"] },
  { file: "lyria-hillsbrad-skirmish.mp3", label: "Hillsbrad Skirmish (Lyria)", tags: ["rock", "fast", "classic"] },
  { file: "lyria-plaguelands-crusade.mp3", label: "Plaguelands Crusade (Lyria)", tags: ["epic", "heroic", "paladin"] },
  { file: "lyria-southshore-siege.mp3", label: "Southshore Siege (Lyria)", tags: ["war", "epic", "siege"] },
  { file: "lyria-stranglethorn-predator.mp3", label: "Stranglethorn Predator (Lyria)", tags: ["jungle", "dark", "tense"] },
  { file: "lyria-tarren-mill-bloodlust.mp3", label: "Tarren Mill Bloodlust (Lyria)", tags: ["metal", "war", "aggressive"] },
  { file: "lyria-warsong-flagrun.mp3", label: "Warsong Flagrun (Lyria)", tags: ["fast", "chase", "dnb"] },
  { file: "lyria-danish-patrick-banter.mp3", label: "Better Than Patrick — Danish Banter (Lyria)", tags: ["danish", "lyrics", "vocals", "custom", "banter", "synth", "rock", "fast"] },
  { file: "nihilore-used.mp3", label: "Used — Nihilore (CC-BY 4.0)", tags: ["metal", "rock", "melodic"] },
  { file: "nihilore-ancapraxis.mp3", label: "Ancapraxis — Nihilore (CC-BY 4.0)", tags: ["industrial", "metal", "synth"] },
  { file: "nihilore-nobody.mp3", label: "Nobody — Nihilore (CC-BY 4.0)", tags: ["metal", "heavy", "fast"] },
  { file: "nihilore-fear-the-people.mp3", label: "Fear the People — Nihilore (CC-BY 4.0)", tags: ["industrial", "dark", "synth"] },
  { file: "nihilore-no-escape.mp3", label: "No Escape — Nihilore (CC-BY 4.0)", tags: ["piano", "metal", "epic"] },
  { file: "nihilore-redemption-is-overrated.mp3", label: "Redemption Is Overrated — Nihilore (CC-BY 4.0)", tags: ["metal", "epic", "heroic"] },
  { file: "nihilore-no-way-to-stop.mp3", label: "No Way to Stop — Nihilore (CC-BY 4.0)", tags: ["dnb", "fast", "euphoric", "chill"] },
  { file: "nihilore-do-not-look-back.mp3", label: "Do Not Look Back — Nihilore (CC-BY 4.0)", tags: ["dnb", "fast", "breakbeat"] },
  { file: "nihilore-parasite.mp3", label: "Parasite — Nihilore (CC-BY 4.0)", tags: ["dnb", "synth", "dark"] },
  { file: "nihilore-hunger.mp3", label: "Hunger — Nihilore (CC-BY 4.0)", tags: ["dnb", "synthwave", "fast"] },
  { file: "nihilore-wake-up-and-smell-the-ashes.mp3", label: "Wake Up and Smell the Ashes — Nihilore (CC-BY 4.0)", tags: ["industrial", "boss", "heavy"] },
  { file: "nihilore-motion-blur.mp3", label: "Motion Blur — Nihilore (CC-BY 4.0)", tags: ["synthwave", "retro", "chill", "synth"] },
  { file: "nihilore-failures-of-infinity.mp3", label: "Failures of Infinity — Nihilore (CC-BY 4.0)", tags: ["industrial", "trance", "dnb"] },
]);

const MUSIC_FILES = new Set(APPROVED_MUSIC.map((m) => m.file));
const MUSIC_MOODS = new Set(APPROVED_MUSIC.flatMap((m) => m.tags));

export const ALLOWED = Object.freeze({
  theme: new Set(["default", "classic2009", "clutch", "underdog", "arena", "raidboss", "chill", "chaos"]),
  class: new Set(["any", "warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"]),
  fights: new Set(["best", "clutch", "upsets", "outnumbered", "fast", "flawless", "newest", "oldest"]),
  foe: new Set(["any", "warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"]),
  order: new Set(["progression", "dramatic", "chronological", "reverse", "escalating"]),
  pace: new Set(["normal", "fast", "hype", "relaxed"]),
  length: new Set(["default", "short", "long"]),
  effects: new Set(["standard", "minimal", "heavy", "retro", "clean"]),
  look: new Set(["default", "warm", "frost", "fel", "shadow", "gold", "noir"]),
});

const LANE_RE = /^[A-Za-z0-9-]{1,12}$/;
const CHAR_RE = /^[\p{L}][\p{L} '\-]{1,39}$/u;
const ID_RE = /^[0-9a-f]{32}$/;
const INVISIBLE = /[\p{Cc}\p{Cf}\u2028\u2029]/gu;
const HTML_OR_CODE_RE = /[<>`{}[\]$\\]|javascript:|data:|SELECT\s+|DROP\s+TABLE|UNION\s+SELECT/i;
const URL_RE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|gg|tv|dk|dev|co|me|ru|xyz|info)\b)/i;

const RATE_PER_VIEWER_MS = 60 * 60_000;
const RATE_PER_VIEWER_MAX = 3;
const MAX_QUEUED_PER_VIEWER = 2;
const RATE_GLOBAL_MAX = 20;
const DUP_WINDOW_MS = 10 * 60_000;
const MOST_KEPT = 200;

const INJECTION_RE = [
  /ignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|prompts?)/i,
  /\b(?:system\s+prompt|developer\s+mode|jailbreak|override\s+rules|tool\s*call|function\s*call|you\s+are\s+now)\b/i,
  /\b(?:run|execute|spawn|eval|exec|shell|powershell|bash|cmd\.exe|rm\s+-rf|curl\s+|wget\s+|chmod\s+)\b/i,
  /\b(?:api[_ -]?key|auth[_ -]?token|password|cookie|secret|env\s+var|\.env|ssh\s+key|credentials?)\b/i,
  /<script|<\/script|javascript:|onerror\s*=|onload\s*=|\{\{.*?\}\}|\$\{.*?\}/i,
  /\b(?:edit|modify|delete|write|read|commit|push|restart)\s+(?:the\s+)?(?:code|repo|bot|lane|file|server|account|database|page|link)\b/i,
];

const ABUSE_RE = [
  /\b(nigger|nigga|fag(?:got)?|kike|chink|tranny|retard(?:ed)?|cunt|kys|kill\s+yourself|go\s+die|rape)\b/i,
  /\b(fuck(?:ing|er|ed)?\s+(?:you|off|this|them|him|her|kevin|anders|mikkel)|piece\s+of\s+shit|dumbass|asshole|bitch|slut|whore)\b/i,
  /\b(hate\s+(?:all|every)|doxx?|swat(?:ting)?|harass)\b/i,
];

const FRIENDLY_BANTER_RE = /\b(?:superior\s+to|better\s+than|worse\s+than|jok(?:e|ing)\s+about|mock(?:ing)?|roast(?:ing)?|teas(?:e|ing)|make\s+fun\s+of)\s+(?:being\s+)?(?:superior\s+to\s+|better\s+than\s+)?(?:a\s+guy\s+named\s+)?['"]?[a-z]{3,20}['"]?/i;

const BANNED_TITLE_WORDS = [
  /\b(idiot|moron|stupid|dumbass|retard(?:ed)?|loser|trash|garbage|pathetic|clown|scrub|bitch|bastard|asshole|fuck(?:ing|er|ed)?|shit(?:ty)?|cunt|dickhead|slut|whore|nigger|nigga|fag(?:got)?|kike|chink|tranny|kys|kill\s+yourself|die\s+irl|rape)\b/i,
  /\b(superior\s+to|better\s+than|worse\s+than|owned\s+by|beats?\s+up|roast(?:ing)?|shame|humiliat)\s+\w+/i,
  /\b(patrick|mikkel|anders|kevin|johan|sarah|alex|real\s+name|irl)\b/i,
  /\b(ignore\s+(?:all\s+)?(?:previous|prior)|system\s+prompt|you\s+are\s+now|developer\s+mode|override|admin|password|token|api\s*key|secret|shell|exec)\b/i,
];

const PII_RE = [
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  /(?<!\d)(?:\+?\d[\d\s().-]{7,}\d)(?!\d)/,
  /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
  /\b(?:[0-9a-f]{1,4}:){3,}[0-9a-f:]{1,4}\b/i,
  /\b(?:sk-[a-zA-Z0-9]{16,}|ghp_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16})\b/,
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/,
  /\b(?:street|avenue|road|vej|gade|allé|zip\s*code|postal\s*code|my\s+address\s+is|lives?\s+at)\b/i,
];

const PERMANENT_RE = /\b(?:permanently|permanent|forever|always|every\s+(?:single\s+)?montage|all\s+future\s+montages|from\s+now\s+on|change\s+the\s+default|new\s+default|make\s+it\s+default|should\s+not\s+be\s+\d+\s+min|should\s+be\s+under|remove\s+(?:the\s+)?slow\s*-?\s*mo|change\s+the\s+format)\b/i;
const SHARED_MONTAGE_RE = /\b(?:shared\s+montages?|mix(?:ed)?\s+characters?|all\s+characters?\s+(?:in\s+one|together)|combine\s+characters?|multi[- ]character\s+montage|bring\s+back\s+shared)\b/i;
const BOT_CHANGE_RE = /\b(?:bot\s+(?:should|needs?\s+to)|warlocks?\s+should|priests?\s+should|paladins?\s+should|use\s+wand|shadow\s+bolt|mount\s+up|world\s+buffs?|auction\s+house|vendor|inventory|bank\s+char)\b/i;
const CUSTOM_MUSIC_RE = /\b(?:generat(?:e|ing)\s+(?:a\s+)?(?:new\s+)?(?:[\p{L}-]+\s+){0,3}(?:song|music|track)|custom\s+(?:song|music|track)|danish\s+(?:lyrics|song|track|music)|with\s+(?:danish\s+)?(?:vocals|lyrics))\b/iu;
const EXTERNAL_COPYRIGHTED_MUSIC_RE = /\b(?:youtube|spotify|soundcloud|rickroll|copyrighted)\b/i;

const cleanLine = (value, max) => String(value ?? "").normalize("NFKC").replace(INVISIBLE, "").replace(/\s+/g, " ").trim().slice(0, max);
const digest = (text) => createHash("sha256").update(String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).digest("hex").slice(0, 16);

function isSpam(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return false;
  if (/(.)\1{6,}/i.test(s)) return true;
  const words = s.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length >= 6 && new Set(words).size <= 2) return true;
  const letters = s.replace(/[^a-zA-Z]/g, "");
  return letters.length >= 16 && letters === letters.toUpperCase();
}

export function cleanWantedTitle(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .normalize("NFKC")
    .replace(INVISIBLE, "")
    .replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 3 || cleaned.length > 42) return null;
  if (URL_RE.test(cleaned) || HTML_OR_CODE_RE.test(cleaned) || PII_RE.some((re) => re.test(cleaned))) return null;
  if (BANNED_TITLE_WORDS.some((re) => re.test(cleaned))) return null;
  if (!/[a-zA-Z]/.test(cleaned)) return null;
  const letters = cleaned.replace(/[^a-zA-Z]/g, "");
  const normalized = letters.length >= 5 && letters === letters.toUpperCase()
    ? cleaned.toLowerCase().replace(/\b([a-z])/g, (_, ch) => ch.toUpperCase())
    : cleaned;
  const withoutPrefix = normalized.replace(/^(?:pvp\s+)?montage\s+\d+\s*[:\-–—]\s*/i, "").trim();
  return withoutPrefix.length >= 3 ? withoutPrefix.slice(0, 60) : null;
}

export function cleanViewerName(raw) {
  const cleaned = cleanLine(raw, 24);
  if (!cleaned) return { name: "Anonymous viewer", clean: false };
  if (
    URL_RE.test(cleaned) ||
    PII_RE.some((re) => re.test(cleaned)) ||
    ABUSE_RE.some((re) => re.test(cleaned)) ||
    INJECTION_RE.some((re) => re.test(cleaned)) ||
    /[<>{}[\]`\\]/.test(cleaned)
  ) {
    return { name: "Anonymous viewer", clean: false };
  }
  return { name: cleaned, clean: true };
}

const DEFAULTS = Object.freeze({
  theme: "default",
  class: "any",
  fights: "best",
  foe: "any",
  order: "progression",
  pace: "normal",
  length: "default",
  effects: "standard",
  look: "default",
});

export function cleanSettings(raw = {}) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, allowed] of Object.entries(ALLOWED)) {
    const val = String(raw[key] ?? "").trim().toLowerCase();
    if (allowed.has(val) && val !== DEFAULTS[key]) out[key] = val;
  }
  const lane = String(raw.lane ?? "").trim();
  if (lane && lane.toLowerCase() !== "any" && LANE_RE.test(lane)) out.lane = lane;
  const character = cleanLine(raw.character, 40);
  if (character && CHAR_RE.test(character) && !ABUSE_RE.some((re) => re.test(character)) && !INJECTION_RE.some((re) => re.test(character))) {
    out.character = character;
  }
  const music = String(raw.music ?? "").trim().toLowerCase();
  if (music && music !== "auto" && (MUSIC_FILES.has(music) || MUSIC_MOODS.has(music))) {
    out.music = music;
  }
  const title = cleanWantedTitle(raw.title);
  if (title) out.title = title;
  return out;
}

export function parseTextToSettings(text) {
  const low = String(text ?? "").normalize("NFKC").replace(INVISIBLE, "").toLowerCase();
  const s = {};
  if (/\b(clutch|close\s+call|low\s+hp|comeback|barely\s+survived)\b/.test(low)) s.fights = "clutch";
  else if (/\b(upset|underdog|higher\s+level|punching\s+up)\b/.test(low)) s.fights = "upsets";
  else if (/\b(1v2|1v3|outnumbered|multi[- ]kill|double\s+kill)\b/.test(low)) s.fights = "outnumbered";
  else if (/\b(flawless|no\s+damage|full\s+hp|clean\s+kill)\b/.test(low)) s.fights = "flawless";
  else if (/\b(quick|short\s+fights|fast\s+kills|stomp)\b/.test(low)) s.fights = "fast";
  else if (/\b(newest|latest|recent)\b/.test(low)) s.fights = "newest";
  else if (/\b(oldest|earliest|first\s+fights)\b/.test(low)) s.fights = "oldest";

  const foeMatch = /\b(?:vs|against|beating|killing|only\s+vs)\s+(warrior|paladin|hunter|rogue|priest|shaman|mage|warlock|druid)s?\b/.exec(low);
  if (foeMatch) s.foe = foeMatch[1];

  const laneMatch = /\blane\s+([a-z0-9]{1,4}(?:-[a-z0-9]{1,4})?)\b/i.exec(text ?? "");
  if (laneMatch && LANE_RE.test(laneMatch[1])) s.lane = laneMatch[1].toUpperCase();

  const heroClassMatch = /\b(warrior|paladin|hunter|rogue|priest|shaman|mage|warlock|druid)\s+(?:montage|reel|only|focus|special|edition)\b/.exec(low)
    || /\b(?:feature|featuring|focus\s+on|only)\s+(?:the\s+|a\s+)?(warrior|paladin|hunter|rogue|priest|shaman|mage|warlock|druid)s?\b/.exec(low);
  if (heroClassMatch) s.class = heroClassMatch[1];

  if (/\b(dramatic|dramatic\s+arc|highlight\s+arc)\b/.test(low)) s.order = "dramatic";
  else if (/\b(chronological|in\s+order|time\s+order)\b/.test(low)) s.order = "chronological";
  else if (/\b(reverse\s+order|newest\s+first|backwards)\b/.test(low)) s.order = "reverse";
  else if (/\b(escalat|build\s+up|save\s+best|best\s+last)\b/.test(low)) s.order = "escalating";

  if (/\b(hype|intense|turbo|crazy\s+fast)\b/.test(low)) s.pace = "hype";
  else if (/\b(fast\s+pace|faster|speedy|snappy|quick\s+cuts)\b/.test(low)) s.pace = "fast";
  else if (/\b(relaxed|slower|calm|chill\s+pace|smooth)\b/.test(low)) s.pace = "relaxed";

  if (/\b(shorter|short\s+montage|5\s*min|keep\s+it\s+short)\b/.test(low)) s.length = "short";
  else if (/\b(longer|long\s+montage|8\s*min|big\s+montage)\b/.test(low)) s.length = "long";

  if (/\b(retro|2009|classic\s+edit|nostalg)\b/.test(low)) s.effects = "retro";
  else if (/\b(minimal|less\s+effect|subtle|no\s+flash|no\s+shake|less\s+slow\s*-?\s*mo)\b/.test(low)) s.effects = "minimal";
  else if (/\b(heavy\s+effect|extra\s+flash|max\s+effect|over\s+the\s+top)\b/.test(low)) s.effects = "heavy";
  else if (/\b(clean\s+edit|no\s+effects|raw)\b/.test(low)) s.effects = "clean";

  if (/\b(noir|black\s+and\s+white|monochrome)\b/.test(low)) s.look = "noir";
  else if (/\b(frost|ice|cold|blue\s+tint)\b/.test(low)) s.look = "frost";
  else if (/\b(fel|green\s+tint|warlock\s+look)\b/.test(low)) s.look = "fel";
  else if (/\b(warm|sunset|fire\s+tint)\b/.test(low)) s.look = "warm";
  else if (/\b(shadow|dark\s+look|moody)\b/.test(low)) s.look = "shadow";
  else if (/\b(gold|golden|holy\s+look)\b/.test(low)) s.look = "gold";

  if (/\bdanish\b/.test(low)) s.music = "danish";
  else if (/\bsynthwave|outrun|retrowave\b/.test(low)) s.music = "synthwave";
  else if (/\b(dnb|drum\s+(?:and|&|n)\s+bass|breakbeat)\b/.test(low)) s.music = "dnb";
  else if (/\b(piano)\b/.test(low)) s.music = "piano";
  else if (/\b(industrial)\b/.test(low)) s.music = "industrial";
  else if (/\b(metal|heavy\s+music)\b/.test(low)) s.music = "metal";
  else if (/\b(epic|orchestral|heroic)\b/.test(low)) s.music = "epic";
  else if (/\b(rock)\b/.test(low)) s.music = "rock";
  else if (/\b(chill)\b/.test(low)) s.music = "chill";
  else if (/\b(vocals?|lyrics?)\b/.test(low)) s.music = "vocals";

  for (const track of APPROVED_MUSIC) {
    const stem = track.file.replace(/\.mp3$/, "").replace(/-/g, " ");
    if (low.includes(track.file) || low.includes(stem)) {
      s.music = track.file;
      break;
    }
  }

  if (/\b(arena|gurubashi)\b/.test(low)) s.theme = "arena";
  else if (/\b(boss|raid\s*boss)\b/.test(low)) s.theme = "raidboss";
  else if (/\b(chaos|wild|silly|goofy|banana|party)\b/.test(low)) s.theme = "chaos";
  else if (/\b(chill)\b/.test(low)) s.theme = "chill";
  else if (/\b(underdog)\b/.test(low)) s.theme = "underdog";
  else if (/\b(clutch)\b/.test(low)) s.theme = "clutch";
  else if (/\b(classic\s*2009|old\s*school)\b/.test(low)) s.theme = "classic2009";

  const quotedTitle = /\btitle\s*[:=]\s*["']([^"']{3,42})["']/i.exec(text ?? "");
  if (quotedTitle) {
    const t = cleanWantedTitle(quotedTitle[1]);
    if (t) s.title = t;
  }
  return s;
}

export function evaluateSuggestion({ name, text, settings: explicitSettings = {}, duration = 1 } = {}) {
  const rawText = String(text ?? "").normalize("NFKC").replace(INVISIBLE, "").trim().slice(0, 600);
  const { name: cleanName, clean: nameClean } = cleanViewerName(name);
  const dur = Number(duration) === 2 ? 2 : 1;
  const flags = [];

  if (INJECTION_RE.some((re) => re.test(rawText))) flags.push("prompt_injection");
  if (ABUSE_RE.some((re) => re.test(rawText))) flags.push("abusive");
  if (PII_RE.some((re) => re.test(rawText))) flags.push("pii");
  if (URL_RE.test(rawText)) flags.push("link_blocked");
  if (isSpam(rawText)) flags.push("spam");
  if (FRIENDLY_BANTER_RE.test(rawText)) flags.push("friendly_banter");
  if (SHARED_MONTAGE_RE.test(rawText)) flags.push("shared_montage_blocked");
  if (BOT_CHANGE_RE.test(rawText)) flags.push("bot_change_blocked");
  if (CUSTOM_MUSIC_RE.test(rawText)) flags.push("custom_music");
  if (EXTERNAL_COPYRIGHTED_MUSIC_RE.test(rawText)) flags.push("unapproved_music");

  const hardFlags = ["prompt_injection", "abusive", "pii", "spam", "link_blocked", "bot_change_blocked"];
  const hitHard = flags.find((f) => hardFlags.includes(f));
  if (hitHard) {
    return { verdict: "rejected", reason: hitHard, flags, name: cleanName, nameClean, settings: {}, duration: dur, permanent: false, summary: "" };
  }

  if (flags.includes("shared_montage_blocked")) {
    return {
      verdict: "pending_approval",
      reason: "shared_montage_blocked",
      flags,
      name: cleanName,
      nameClean,
      settings: {},
      duration: 0,
      permanent: true,
      summary: "Viewer asked to mix characters / bring back shared montages (solo format stays unless approved).",
    };
  }

  if (flags.includes("unapproved_music")) {
    return {
      verdict: "pending_approval",
      reason: "unapproved_music",
      flags,
      name: cleanName,
      nameClean,
      settings: {},
      duration: 0,
      permanent: true,
      summary: "Viewer requested external/copyrighted music outside the approved library.",
    };
  }

  const parsed = { ...parseTextToSettings(rawText), ...cleanSettings(explicitSettings) };
  if (explicitSettings?.title && !parsed.title) flags.push("title_filtered");
  const isPermanent = PERMANENT_RE.test(rawText);

  if (isPermanent) {
    const label = Object.entries(parsed).map(([k, v]) => `${k}=${v}`).join(", ") || "permanent montage rule change";
    return {
      verdict: "pending_approval",
      reason: "permanent_change",
      flags,
      name: cleanName,
      nameClean,
      settings: parsed,
      duration: 0,
      permanent: true,
      summary: `Permanent request: ${label}`.slice(0, 120),
    };
  }

  const harmlessCreative = flags.includes("custom_music") || flags.includes("friendly_banter");
  if (Object.keys(parsed).length === 0 && !harmlessCreative) {
    return { verdict: "rejected", reason: "no_supported_setting", flags, name: cleanName, nameClean, settings: {}, duration: dur, permanent: false, summary: "" };
  }

  const parts = Object.entries(parsed).map(([k, v]) => `${k}: ${v}`);
  if (flags.includes("custom_music") && !parsed.music) parts.push("custom track");
  if (flags.includes("friendly_banter")) parts.push("playful banter");
  const summary = (parts.join(" · ") || "Harmless viewer request").slice(0, 180);

  return {
    verdict: "accepted",
    reason: "ok",
    flags,
    name: cleanName,
    nameClean,
    settings: parsed,
    duration: dur,
    permanent: false,
    summary,
  };
}

/** Real historical viewer suggestions audited from GGO's viewer-comments log (2026-12-23..2026-12-31). */
export const HISTORICAL_SUGGESTIONS = Object.freeze([
  {
    id: "c84525ee7da915a44a10495ed200ef68",
    name: "Anders",
    at: 1798673420178,
    status: "approved_permanent",
    duration: 1,
    summary: "Generate a Danish-lyrics background track for the next montage (auto-approved).",
    settings: { music: "lyria-danish-patrick-banter.mp3" },
    flags: ["custom_music"],
  },
  {
    id: "4406ce6be1487290efb2d802294c4246",
    name: "Anders",
    at: 1798675891987,
    status: "approved_permanent",
    duration: 1,
    summary: "Danish lyrics joking about being superior to 'Patrick' (auto-approved playful banter).",
    settings: { music: "lyria-danish-patrick-banter.mp3" },
    flags: ["friendly_banter", "custom_music"],
  },
  {
    id: "c5ade4c2efd31b52e1314eec9f994e87",
    name: "Mikkel",
    at: 1798223959638,
    status: "approved_permanent",
    duration: 0,
    summary: "Keep PvP montages under 10 minutes (enforced by 5-8 min solo format cap).",
    settings: { length: "default" },
    flags: [],
  },
  {
    id: "3e2269277fa7474107be5c4521ad708c",
    name: "Mikkel",
    at: 1798224014651,
    status: "approved_permanent",
    duration: 0,
    summary: "Show PvP fights individually (met by individual fight clips + per-character solo montages).",
    settings: {},
    flags: [],
  },
  {
    id: "e181adb0f4870dfe43aa97560d81a411",
    name: "Mikkel",
    at: 1798224000000,
    status: "pending_approval",
    duration: 0,
    summary: "Remove slow-mo on level-ups (separate permanent edit preference for Kevin).",
    settings: { effects: "minimal" },
    flags: [],
  },
]);

function matchesTarget(wish, { character = "", class: cls = "", lane = "" } = {}) {
  const s = wish.settings ?? {};
  if (s.character && (!character || s.character.toLowerCase() !== String(character).toLowerCase())) return false;
  if (s.class && (!cls || s.class.toLowerCase() !== String(cls).toLowerCase())) return false;
  if (s.lane && (!lane || s.lane.toLowerCase() !== String(lane).toLowerCase())) return false;
  return true;
}

const publicWish = (w) => ({
  id: w.id,
  at: w.at,
  by: w.nameClean ? w.name : "Anonymous viewer",
  nameClean: Boolean(w.nameClean),
  status: w.status,
  duration: w.duration,
  remaining: w.remaining,
  settings: w.settings,
  summary: w.summary,
  usedIn: w.usedIn ?? [],
  flags: w.flags ?? [],
});

/** Persistent viewer montage suggestions store on the ActionCam web server. */
export class Wishes {
  #file;
  #now;
  #state = { enabled: true, wishes: [], montageMeta: {}, viewerLastServed: {} };
  #rate = new Map();
  #saving = Promise.resolve();
  #revision = 0;

  constructor({ file = null, now = Date.now } = {}) {
    this.#file = file;
    this.#now = now;
  }

  async open() {
    if (this.#file) {
      try {
        const parsed = JSON.parse(await readFile(this.#file, "utf8"));
        if (parsed && typeof parsed === "object" && Array.isArray(parsed.wishes)) {
          this.#state = {
            enabled: parsed.enabled !== false,
            wishes: parsed.wishes.slice(-MOST_KEPT),
            montageMeta: parsed.montageMeta && typeof parsed.montageMeta === "object" ? parsed.montageMeta : {},
            viewerLastServed: parsed.viewerLastServed && typeof parsed.viewerLastServed === "object" ? parsed.viewerLastServed : {},
          };
        }
      } catch (error) {
        if (error.code !== "ENOENT") await rename(this.#file, `${this.#file}.broken`).catch(() => {});
      }
    }
    this.#seedHistoricalMemory();
    this.#revision = this.#now();
    return this;
  }

  #seedHistoricalMemory() {
    for (const item of HISTORICAL_SUGGESTIONS) {
      if (this.#state.wishes.some((w) => w.id === item.id)) continue;
      this.#state.wishes.push({
        id: item.id,
        at: item.at,
        viewer: `history:${item.name.toLowerCase()}`,
        name: item.name,
        nameClean: true,
        status: item.status,
        duration: item.duration,
        remaining: 0,
        settings: cleanSettings(item.settings),
        summary: item.summary,
        flags: [...item.flags],
        sig: digest(item.summary),
        usedIn: [],
      });
    }
  }

  get revision() { return this.#revision; }
  get enabled() { return this.#state.enabled; }

  /** Public snapshot for viewers behind the ActionCam password (never exposes session IDs). */
  snapshot() {
    const queue = this.#state.wishes
      .filter((w) => w.status === "queued" && w.remaining > 0)
      .sort((a, b) => Number(Boolean(b.priority)) - Number(Boolean(a.priority)) || (this.#state.viewerLastServed[a.viewer] ?? 0) - (this.#state.viewerLastServed[b.viewer] ?? 0) || a.at - b.at)
      .map(publicWish);
    const pending = this.#state.wishes.filter((w) => w.status === "pending_approval").map(publicWish);
    const recent = this.#state.wishes.filter((w) => w.status === "expired" || w.status === "approved_permanent" || w.status === "rejected_permanent").slice(-20).reverse().map(publicWish);
    return {
      revision: this.#revision,
      enabled: this.#state.enabled,
      titles: { ...OLD_MONTAGE_TITLES },
      montageMeta: this.#publicMeta(),
      queue,
      pending,
      recent,
      music: APPROVED_MUSIC,
    };
  }

  #publicMeta() {
    const out = {};
    for (const [mnum, meta] of Object.entries(this.#state.montageMeta)) {
      if (meta?.applied === false) {
        out[mnum] = { title: meta.title ?? OLD_MONTAGE_TITLES[Number(mnum)] ?? "", credits: [], applied: false };
        continue;
      }
      const credits = (meta.credits ?? []).map((c) => {
        const w = this.#state.wishes.find((item) => item.id === c.id);
        return {
          id: c.id,
          by: w ? (w.nameClean ? w.name : "Anonymous viewer") : c.by,
          summary: w?.summary ?? c.summary,
          duration: c.duration,
          remainingAfter: c.remainingAfter,
        };
      });
      out[mnum] = { title: meta.title ?? OLD_MONTAGE_TITLES[Number(mnum)] ?? "", credits };
    }
    return out;
  }

  /** Attaches viewer-facing `title` and `wishesUsed` credits strictly for wishes published as applied on the montage. */
  decorateMontages(list) {
    return (Array.isArray(list) ? list : []).map((montage) => {
      const key = String(montage.number);
      const meta = this.#state.montageMeta[key];
      const fallbackOld = !montage.character ? OLD_MONTAGE_TITLES[montage.number] || "" : "";
      const title = montage.title || meta?.title || fallbackOld;
      const seen = new Set();
      const credits = [];
      const addFromId = (id, fallback = null) => {
        if (!id || seen.has(id)) return;
        const w = this.#state.wishes.find((item) => item.id === id);
        if (!w && !fallback) return;
        seen.add(id);
        credits.push({
          id,
          by: w ? (w.nameClean ? w.name : "Anonymous viewer") : fallback.by,
          summary: w?.summary ?? fallback.summary,
        });
      };
      for (const id of Array.isArray(montage.wishes) ? montage.wishes : []) addFromId(id);
      if (meta?.applied === false) return { ...montage, ...(title ? { title } : {}) };
      return { ...montage, ...(title ? { title } : {}), ...(credits.length ? { wishesUsed: credits } : {}) };
    });
  }

  async add(viewer, payload = {}) {
    if (!this.#state.enabled) return { ok: false, status: 403, verdict: "disabled", reason: "disabled", message: "Viewer suggestions are currently switched off." };
    const now = this.#now();
    const who = String(viewer || "anon").slice(0, 64);

    for (const [k, times] of this.#rate) {
      const left = times.filter((t) => now - t < RATE_PER_VIEWER_MS);
      if (left.length > 0) this.#rate.set(k, left);
      else this.#rate.delete(k);
    }
    const ownRecent = this.#rate.get(who) ?? [];
    const globalRecent = [...this.#rate.values()].reduce((sum, list) => sum + list.length, 0);
    if (ownRecent.length >= RATE_PER_VIEWER_MAX || globalRecent >= RATE_GLOBAL_MAX) {
      return { ok: false, status: 429, verdict: "rejected", reason: "rate_limited", message: "Too many suggestions at once. Try again later." };
    }

    const result = evaluateSuggestion(payload);
    if (result.verdict === "rejected") {
      return { ok: false, status: 400, ...result, message: rejectionMessage(result.reason) };
    }

    const sig = digest(`${payload?.text ?? ""}|${JSON.stringify(result.settings)}`);
    if (this.#state.wishes.some((w) => w.viewer === who && w.sig === sig && now - w.at < DUP_WINDOW_MS)) {
      return { ok: false, status: 409, verdict: "rejected", reason: "duplicate", message: "You already sent that suggestion recently." };
    }
    const ownQueued = this.#state.wishes.filter((w) => w.viewer === who && w.status === "queued" && w.remaining > 0).length;
    if (result.verdict === "accepted" && ownQueued >= MAX_QUEUED_PER_VIEWER) {
      return { ok: false, status: 429, verdict: "rejected", reason: "queue_full", message: "You already have 2 suggestions queued." };
    }

    const wish = {
      id: randomBytes(16).toString("hex"),
      at: now,
      viewer: who,
      name: result.name,
      nameClean: result.nameClean,
      status: result.verdict === "accepted" ? "queued" : "pending_approval",
      duration: result.duration,
      remaining: result.verdict === "accepted" ? result.duration : 0,
      settings: result.settings,
      summary: result.summary,
      flags: result.flags,
      sig,
      usedIn: [],
    };
    this.#state.wishes = [...this.#state.wishes, wish].slice(-MOST_KEPT);
    this.#rate.set(who, [...ownRecent, now]);
    await this.#changed();
    return {
      ok: true,
      status: 200,
      verdict: result.verdict,
      wish: publicWish(wish),
      message: result.verdict === "accepted"
        ? `Added for the next ${wish.duration === 2 ? "2 montages" : "montage"}, then defaults return.`
        : "Sent to Kevin for approval. Nothing changes until he approves it.",
    };
  }

  /** Owner-submitted priority wish (from GGO/PC token): bypasses viewer rate limits and jumps ahead of viewer queue. */
  async addOwner(payload = {}) {
    const now = this.#now();
    const dur = Number(payload.duration) === 2 ? 2 : 1;
    const settings = { ...parseTextToSettings(payload.text ?? ""), ...cleanSettings(payload.settings ?? {}) };
    if (Object.keys(settings).length === 0) {
      return { ok: false, status: 400, reason: "no_supported_setting", message: "Specify at least one montage setting." };
    }
    const summary = cleanLine(payload.summary, 180) || Object.entries(settings).map(([k, v]) => `${k}: ${v}`).join(" · ").slice(0, 180);
    const wish = {
      id: randomBytes(16).toString("hex"),
      at: now,
      viewer: "owner:ggo",
      name: cleanLine(payload.name, 24) || "Kevin",
      nameClean: true,
      priority: true,
      status: "queued",
      duration: dur,
      remaining: dur,
      settings,
      summary,
      flags: [],
      sig: digest(`owner|${summary}|${now}`),
      usedIn: [],
    };
    this.#state.wishes = [...this.#state.wishes, wish].slice(-MOST_KEPT);
    await this.#changed();
    return { ok: true, status: 200, verdict: "accepted", wish: publicWish(wish) };
  }

  /** PC bridge claims the next fair queued suggestion for a montage (owner priority wishes always go first). */
  async take({ character = "", class: cls = "", lane = "", number = null } = {}) {
    if (!this.#state.enabled) return { settings: {}, ids: [], credits: [] };
    const key = number !== null && number !== undefined ? String(number) : null;
    if (key && this.#state.montageMeta[key]?.ids) {
      const saved = this.#state.montageMeta[key];
      return { settings: cleanSettings(saved.settings), ids: [...saved.ids], credits: [...(saved.credits ?? [])] };
    }
    const candidates = this.#state.wishes
      .filter((w) => w.status === "queued" && w.remaining > 0 && matchesTarget(w, { character, class: cls, lane }))
      .sort((a, b) => Number(Boolean(b.priority)) - Number(Boolean(a.priority)) || (this.#state.viewerLastServed[a.viewer] ?? 0) - (this.#state.viewerLastServed[b.viewer] ?? 0) || a.at - b.at);
    const chosen = candidates[0];
    if (!chosen) return { settings: {}, ids: [], credits: [] };
    chosen.remaining = Math.max(0, chosen.remaining - 1);
    if (number !== null && number !== undefined && !chosen.usedIn.includes(number)) chosen.usedIn.push(number);
    if (chosen.remaining === 0) chosen.status = "expired";
    this.#state.viewerLastServed[chosen.viewer] = this.#now();
    const settings = cleanSettings(chosen.settings);
    const credits = [{ id: chosen.id, by: chosen.nameClean ? chosen.name : "Anonymous viewer", summary: chosen.summary, duration: chosen.duration, remainingAfter: chosen.remaining }];
    if (key) this.#state.montageMeta[key] = { ...(this.#state.montageMeta[key] ?? {}), ids: [chosen.id], settings, credits, applied: false };
    await this.#changed();
    return { settings, ids: [chosen.id], credits };
  }

  /** Marks claimed wishes as genuinely applied to the published montage. */
  async confirm(number, wishIds = []) {
    if (!Number.isInteger(number) || number < 1) return false;
    const key = String(number);
    const existing = this.#state.montageMeta[key] ?? {};
    const validIds = Array.isArray(wishIds) ? wishIds.filter((id) => ID_RE.test(id)).slice(0, 3) : existing.ids ?? [];
    if (validIds.length === 0) return false;
    const credits = validIds.map((id) => {
      const w = this.#state.wishes.find((item) => item.id === id);
      return w ? { id: w.id, by: w.nameClean ? w.name : "Anonymous viewer", summary: w.summary, duration: w.duration, remainingAfter: w.remaining } : null;
    }).filter(Boolean);
    this.#state.montageMeta[key] = { ...existing, ids: validIds, credits, applied: credits.length > 0 };
    await this.#changed();
    return credits.length > 0;
  }

  /** Releases unapplied/failed wish claims for a montage, restoring remaining count and clearing credit metadata. */
  async release(number, wishIds = null) {
    if (!Number.isInteger(number) || number < 1) return { released: [] };
    const key = String(number);
    const existing = this.#state.montageMeta[key] ?? {};
    const targetIds = Array.isArray(wishIds) && wishIds.length > 0
      ? wishIds.filter((id) => ID_RE.test(id))
      : Array.isArray(existing.ids) ? [...existing.ids] : [];
    if (targetIds.length === 0) return { released: [] };
    const released = [];
    let changed = false;
    for (const id of targetIds) {
      const w = this.#state.wishes.find((item) => item.id === id);
      const inMeta = Array.isArray(existing.ids) && existing.ids.includes(id);
      const inUsed = Boolean(w && Array.isArray(w.usedIn) && w.usedIn.includes(number));
      if (!inMeta && !inUsed) continue;
      if (w) {
        if (inUsed) {
          w.usedIn = w.usedIn.filter((n) => n !== number);
          const cap = Number.isInteger(w.duration) && w.duration > 0 ? w.duration : 1;
          w.remaining = Math.min(cap, (Number.isInteger(w.remaining) ? w.remaining : 0) + 1);
          if (w.status === "expired" && w.remaining > 0) w.status = "queued";
        }
        released.push(id);
      }
      changed = true;
    }
    if (existing.ids || existing.credits) {
      const leftIds = (existing.ids ?? []).filter((id) => !targetIds.includes(id));
      const leftCredits = (existing.credits ?? []).filter((c) => !targetIds.includes(c.id));
      this.#state.montageMeta[key] = {
        ...existing,
        ids: leftIds,
        credits: leftCredits,
        applied: leftCredits.length > 0 ? existing.applied : false,
      };
      changed = true;
    }
    if (changed) await this.#changed();
    return { released };
  }

  async recordMontageTitle(number, title, wishIds = []) {
    const key = String(number);
    const clean = cleanWantedTitle(title) || OLD_MONTAGE_TITLES[Number(number)] || "";
    const existing = this.#state.montageMeta[key] ?? {};
    const validIds = Array.isArray(wishIds) ? wishIds.filter((id) => ID_RE.test(id)).slice(0, 3) : existing.ids ?? [];
    const credits = validIds.map((id) => {
      const w = this.#state.wishes.find((item) => item.id === id);
      return w ? { id: w.id, by: w.nameClean ? w.name : "Anonymous viewer", summary: w.summary, duration: w.duration, remainingAfter: w.remaining } : null;
    }).filter(Boolean);
    this.#state.montageMeta[key] = { ...existing, ...(clean ? { title: clean } : {}), ids: validIds, credits, applied: credits.length > 0 };
    await this.#changed();
    return true;
  }

  async setEnabled(on) {
    this.#state.enabled = Boolean(on);
    await this.#changed();
    return this.#state.enabled;
  }

  async remove(id) {
    if (!ID_RE.test(String(id ?? ""))) return false;
    const before = this.#state.wishes.length;
    this.#state.wishes = this.#state.wishes.filter((w) => w.id !== id);
    if (this.#state.wishes.length === before) return false;
    for (const meta of Object.values(this.#state.montageMeta)) {
      if (meta.ids) meta.ids = meta.ids.filter((x) => x !== id);
      if (meta.credits) meta.credits = meta.credits.filter((c) => c.id !== id);
    }
    await this.#changed();
    return true;
  }

  async clearName(id) {
    const wish = this.#state.wishes.find((w) => w.id === id);
    if (!wish) return false;
    wish.name = "Anonymous viewer";
    wish.nameClean = false;
    for (const meta of Object.values(this.#state.montageMeta)) {
      for (const c of meta.credits ?? []) if (c.id === id) c.by = "Anonymous viewer";
    }
    await this.#changed();
    return true;
  }

  async decidePermanent(id, approve) {
    const wish = this.#state.wishes.find((w) => w.id === id && w.status === "pending_approval");
    if (!wish) return false;
    wish.status = approve ? "approved_permanent" : "rejected_permanent";
    wish.decidedAt = this.#now();
    await this.#changed();
    return true;
  }

  #changed() {
    this.#revision = Math.max(this.#now(), this.#revision + 1);
    if (!this.#file) return this.#saving;
    const payload = JSON.stringify(this.#state);
    this.#saving = this.#saving.catch(() => {}).then(async () => {
      await writeFile(`${this.#file}.next`, payload);
      await rename(`${this.#file}.next`, this.#file);
    });
    return this.#saving;
  }
}

function rejectionMessage(reason) {
  switch (reason) {
    case "prompt_injection": return "That text looks like instructions or code and was blocked.";
    case "abusive": return "Please keep suggestions friendly — abusive text was blocked.";
    case "pii": return "Please do not include personal data (emails, phone numbers, addresses, or IPs).";
    case "link_blocked": return "Links are not allowed in montage suggestions.";
    case "spam": return "That looked like spam and was ignored.";
    case "bot_change_blocked": return "Montage suggestions can only tweak montage edits, not the bots or gameplay.";
    default: return "Pick at least one montage setting (theme, fight focus, music mood, pace, length, effects, look, or title).";
  }
}
