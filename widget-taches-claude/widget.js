const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const daysUntil = (when, now, zone) => dayOf(when, zone) - dayOf(now, zone);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

const P = (light, dark) => ({ light, dark });
const GROUND = P("#2046B4", "#132D77"), WELL = P("#173796", "#0B1F5B"), INK = "#FFFFFF", GRAY = P("#FFFFFFC7", "#FFFFFFB8"), SUN = "#F6DA6F", NIGHT = "#0B1F5B";
const LEFT = { textAlign: "leading", maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 15, o = {}) => t(s, font, "regular", { color: GRAY, ...o });
const ROOT = { containerBackground: { linear: [GROUND, GROUND] }, tint: SUN, color: INK, lineGap: 3, ...FULL, spacing: 0, align: "leading" };

// One run a day: data is old after two missed runs.
const OLD = 2 * DAY + 3600000;
const STATES = {
  run: { word: "En marche", short: "Marche", icon: "play" },
  wait: { word: "À répondre", short: "Répondre", icon: "chat" },
  fail: { word: "En erreur", short: "Erreur", icon: "warning" },
  review: { word: "À relire", short: "Relire", icon: "eye" },
};
const ORDER = ["wait", "fail", "run", "review"];
const text = v => (typeof v === "string" ? v.trim() : "");
const isOld = ctx => ctx.state.at > 0 && ctx.now - ctx.state.at >= OLD;
const number = (ctx, state) => ctx.state.tasks.filter(x => x.state === state).length;
const plural = n => (n === 1 ? "tâche en cours" : "tâches en cours");
const age = (ctx, x) => { const n = -daysUntil(x.date, ctx.now, ctx.timeZone); return isNaN(n) ? "" : n <= 0 ? "auj." : n === 1 ? "hier" : n + " j"; };

// The speech bubble: one path with its tail, which holds the count.
const bubble = (h, value, font) => {
  const w = Math.round(h * 1.25), b = 0.82, x = 0.2, y = x * w / h;
  return ZStack({ align: "top", width: w, height: h },
    Path({ width: w, height: h, fill: SUN, d: [["M", x, 0], ["L", 1 - x, 0], ["Q", 1, 0, 1, y], ["L", 1, b - y], ["Q", 1, b, 1 - x, b], ["L", 0.46, b], ["L", 0.2, 1], ["L", 0.22, b], ["L", x, b], ["Q", 0, b, 0, b - y], ["L", 0, y], ["Q", 0, 0, x, 0], ["Z"]] }),
    typeof value === "number" ? t(value, font, "bold", { color: NIGHT, height: h * b, accentable: true })
      : Icon(value, { font, style: "bold", color: NIGHT, height: h * b }));
};
const stale = (ctx, font) => HStack({ spacing: 4, height: font * 1.2, maxWidth: "infinity" }, second("Vu", font), Text({ date: ctx.state.at, style: "relative", font, color: GRAY, lineLimit: 1, ...LEFT }));

const row = (ctx, x, h, font) => {
  const s = STATES[x.state], when = age(ctx, x), mine = x.state === "wait" || x.state === "fail";
  const line = x.need || s.word;
  const body = HStack({ spacing: 12, height: h, ...LEFT },
    Icon(s.icon, { font: 20, style: "fill", color: mine ? NIGHT : INK, background: mine ? SUN : WELL, width: 36, height: 36, cornerRadius: 12, margin: { leading: -4 }, label: s.word }),
    VStack({ align: "leading", spacing: font > 13 ? 6 : 4, ...LEFT },
      t(x.title, font, "semibold", { ...LEFT, privacy: true }),
      HStack({ spacing: 8, maxWidth: "infinity" }, second(line, font, { ...LEFT, privacy: !!x.need }), when ? second(when, font, { fixedSize: true }) : null)));
  return x.url ? Link(x.url, body) : body;
};
const page = (ctx, x, h) => {
  const s = STATES[x.state], when = age(ctx, x);
  const title = t(x.title, 15, "semibold", { lineLimit: 2, ...LEFT, minHeight: 36, frameAlign: "topLeading", privacy: true });
  return VStack({ align: "leading", spacing: 4, height: h, ...LEFT }, x.url ? Link(x.url, title) : title, Spacer({ minLength: 0 }),
    HStack({ spacing: 8, maxWidth: "infinity" }, bubble(28, s.icon, 17),
      isOld(ctx) ? Text({ date: ctx.state.at, style: "relative", font: 13, color: GRAY, lineLimit: 2, minScale: 0.8, ...LEFT })
        : VStack({ align: "leading", spacing: 4, ...LEFT }, t(s.word, 13, "semibold", LEFT), second(when || "En cours", 13, LEFT))));
};
const head = (title, font, before) => Header({ spacing: 10, height: 32 }, before, t(title, font, "semibold", { minScale: 0.85, ...LEFT }));
const list = (ctx, header, h, font, o = {}) => List({ id: "tasks", spacing: 0, ...o }, header, ctx.state.tasks.map(x => row(ctx, x, h, font)));

// The breakdown by state, for the two largest sizes.
const shares = (ctx, h, side) => HStack({ spacing: 8, height: h, margin: { horizontal: side }, maxWidth: "infinity" }, ORDER.map(k =>
  VStack({ align: "center", spacing: 8, height: h, maxWidth: "infinity", background: WELL, cornerRadius: 10 },
    t(number(ctx, k), 15, "bold", { color: number(ctx, k) ? INK : GRAY }), second(STATES[k].short, 13))));

const empty = ctx => {
  const f = ctx.family, small = f === "small", tall = f !== "small" && f !== "medium", none = ctx.state.at > 0;
  return VStack({ ...ROOT, padding: 4 },
    bubble(f === "extraLarge" ? 236 : tall ? 180 : small ? 44 : 52, none ? "check" : "hourglass", tall ? 48 : 20), Spacer(),
    t(none ? "Rien en cours" : "Pas encore de liste", tall ? 28 : small ? 17 : 20, "bold", { lineLimit: small ? 2 : 1, minScale: 0.8, ...LEFT }),
    isOld(ctx) ? stale(ctx, 15) : second(none ? "Tâches à jour" : "Tâches Claude", 15, { ...LEFT, padding: { top: 4 } }));
};
const words = (ctx, title, line) => VStack({ align: "leading", spacing: 6, ...LEFT }, t(title, 28, "bold", { minScale: 0.7, ...LEFT }), isOld(ctx) ? stale(ctx, 15) : second(line, 15, { minScale: 0.85, ...LEFT }));
const summary = ctx => ORDER.slice(1).filter(k => number(ctx, k)).map(k => number(ctx, k) + " " + STATES[k].word.toLowerCase()).join(" · ") || "Rien d'autre";

widget = {
  layout: 2,
  initialState: { at: 0, tasks: [] },
  refreshMinutes: 60,
  async load(ctx) {
    const d = storage.get("data", null), at = d && typeof d.at === "string" ? Date.parse(d.at) : NaN;
    ctx.state.at = isNaN(at) ? 0 : at;
    const found = (d && Array.isArray(d.tasks) ? d.tasks : []).filter(x => x && text(x.title) && STATES[x.state]).slice(0, 12)
      .map(x => ({ title: text(x.title), state: x.state, need: text(x.need), date: text(x.date), url: /^https:\/\/claude\.ai\//.test(text(x.url)) ? text(x.url) : "" }));
    ctx.state.tasks = ORDER.flatMap(k => found.filter(x => x.state === k));
  },
  timeline(ctx) {
    const days = midnights(ctx.now), old = ctx.state.at + OLD;
    return ctx.state.at && old > ctx.now ? [...days, { at: old, state: {} }].sort((a, b) => a.at - b.at) : days;
  },
  render(ctx) {
    const { family: f, height: H, state: s } = ctx, total = s.tasks.length, wait = number(ctx, "wait");
    if (!total) return empty(ctx);
    if (f === "small") {
      return VStack({ ...ROOT, padding: { horizontal: 4, bottom: 4 } },
        List({ id: "tasks", spacing: 0 }, Header({ height: 32 }, t(total + (total === 1 ? " tâche" : " tâches"), 13, "semibold", { ...LEFT, accentable: true })), s.tasks.map(x => page(ctx, x, H - 68))));
    }
    if (f === "medium") {
      const old = isOld(ctx);
      return VStack({ ...ROOT, padding: { horizontal: 4, bottom: 4, top: old ? 4 : 0 } }, old ? stale(ctx, 13) : null,
        list(ctx, head(plural(total), 15, bubble(30, total, 15)), old ? H - 88 : (H - 68) / 2, 13));
    }
    if (f === "extraWide") {
      return HStack({ ...ROOT, align: "top", spacing: 32, padding: { horizontal: 4, bottom: 4 } },
        VStack({ align: "leading", spacing: 0, padding: { top: 4 }, ...FULL }, bubble(148, total, 48), Spacer(),
          words(ctx, plural(total), wait ? wait + " à répondre" : "Rien à répondre"), Spacer(), shares(ctx, 60, 0)),
        VStack({ align: "leading", spacing: 0, ...FULL }, list(ctx, head("À traiter d'abord", 17), (H - 68) / 5, 15)));
    }
    if (f === "extraLarge") {
      return VStack({ ...ROOT, padding: { horizontal: 4, top: 4 } },
        HStack({ spacing: 16 }, bubble(100, total, 48), words(ctx, plural(total), wait ? wait + " à répondre" : "Rien à répondre")),
        VStack({ padding: { top: 16, bottom: 8 } }, shares(ctx, 60, -4)),
        list(ctx, head("À traiter d'abord", 17), (H - 252) / 5, 15));
    }
    const h = 54, top = H - 76 - 4 * h;
    return VStack({ ...ROOT, padding: { horizontal: 4, top: 4 } },
      HStack({ spacing: 16 }, bubble(top, total, 34), words(ctx, wait ? wait + " à répondre" : "Rien à répondre", summary(ctx))),
      list(ctx, head(plural(total)[0].toUpperCase() + plural(total).slice(1), 17), h, 15, { padding: { top: 8 } }));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => VStack({ spacing: 0 }, Icon(ctx.state.tasks.length ? "chat" : "check", { font: 17, style: ctx.state.tasks.length ? "fill" : "bold", label: "Tâches à répondre" }), t(ctx.state.at ? number(ctx, "wait") : "–", 20, "bold", { color: "primary", minScale: 0.6 })),
    rectangular: ctx => {
      const n = ctx.state.tasks.length, L = (s, o = {}) => Text(s, { font: 15, lineLimit: 1, ...LEFT, ...o });
      if (!n) return VStack({ align: "leading", spacing: 0, ...LEFT }, L("Tâches Claude", { weight: "semibold" }), L(ctx.state.at ? "Rien en cours" : "Pas encore de liste", { minScale: 0.8 }));
      return VStack({ align: "leading", spacing: 0, ...LEFT }, L(n + " " + plural(n), { weight: "semibold", minScale: 0.8 }), L(number(ctx, "wait") + " à répondre"), L(number(ctx, "review") + " à relire", { color: "secondary" }));
    },
    inline: ctx => Text(!ctx.state.at ? "Tâches : pas de liste" : !ctx.state.tasks.length ? "Rien en cours" : "Tâches : " + number(ctx, "wait") + " à répondre", { lineLimit: 1 }),
  },
};
