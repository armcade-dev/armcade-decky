import assert from "node:assert/strict";
import { test } from "node:test";
import type { CliError, RaAchievement, RaGame, RaItem, RaShow, Unrecognised } from "../src/cli.ts";
import {
  achievementGroups,
  achievementNotes,
  progressDiffers,
  progressPercent,
  raByPath,
  raMark,
  raSection,
} from "../src/raView.ts";

const game: RaGame = {
  id: 228,
  title: "Super Mario World",
  icon: "https://media.example/228.png",
  achievements: 89,
  points: 40,
};
const problem = (code: string, params?: CliError["params"]): CliError => ({ code, params, message: "" });
const base = { path: "/roms/Super Mario World (USA).sfc", system: "snes", console: 3, hash: "98be" };

function achievement(id: number, unlocked: boolean): RaAchievement {
  return {
    id,
    title: `A${id}`,
    description: "",
    points: 5,
    badge: "",
    badge_locked: "",
    rarity: 1,
    rarity_hardcore: 1,
    unlocked,
    unlocked_hardcore: unlocked,
  };
}

test("a mark counts unlocked of total when signed in", () => {
  const item: RaItem = { ...base, game, progress: { unlocked: 20, unlocked_hardcore: 5 }, problems: [] };
  assert.deepEqual(raMark(item), { unlocked: 20, total: 89 });
});

test("a mark has no unlocked count when signed out", () => {
  const item: RaItem = { ...base, game, problems: [] };
  assert.deepEqual(raMark(item), { total: 89 });
  assert.equal("unlocked" in raMark(item)!, false);
});

test("an unknown, unsupported or missing item has no mark", () => {
  assert.equal(raMark({ ...base, problems: [problem("ra_dump_unknown")] }), undefined);
  assert.equal(
    raMark({
      path: "/x.nsp",
      system: "switch",
      problems: [problem("ra_unsupported", { system: "switch", format: "" })],
    }),
    undefined,
  );
  assert.equal(raMark(undefined), undefined);
});

test("progress differs from the list's when a count changed, or the list had none", () => {
  const known: RaItem = { ...base, game, progress: { unlocked: 20, unlocked_hardcore: 5 }, problems: [] };
  assert.equal(progressDiffers(known, { unlocked: 20, unlocked_hardcore: 5, missable_locked: 1 }), false);
  assert.equal(progressDiffers(known, { unlocked: 21, unlocked_hardcore: 5 }), true);
  assert.equal(progressDiffers(known, { unlocked: 20, unlocked_hardcore: 6 }), true);
  assert.equal(progressDiffers({ ...known, progress: undefined }, { unlocked: 0, unlocked_hardcore: 0 }), true);
  assert.equal(progressDiffers(undefined, { unlocked: 0, unlocked_hardcore: 0 }), true);
  // No progress in the answer (signed out, offline): nothing new to read.
  assert.equal(progressDiffers(known, undefined), false);
});

const list = [achievement(341, true), achievement(343, false), achievement(344, false), achievement(342, true)];
const story = {
  total: 2,
  win_condition: true,
  unlocked: 1,
  unlocked_hardcore: 1,
  beaten: false,
  beaten_hardcore: false,
  next: 343,
};
const progress = { unlocked: 2, unlocked_hardcore: 1 };

test("signed in: the game, its progress and the next achievement", () => {
  const show: RaShow = { ...base, game, progress, story, achievements: list, problems: [] };
  assert.deepEqual(raSection(show), {
    kind: "game",
    game,
    progress,
    story,
    next: list[1],
    signedIn: true,
    notice: undefined,
  });
});

test("signed out: the game alone", () => {
  const section = raSection({ ...base, game, problems: [] });
  assert.equal(section.kind, "game");
  if (section.kind === "game") {
    assert.equal(section.signedIn, false);
    assert.equal(section.progress, undefined);
    assert.equal(section.next, undefined);
    assert.equal(section.notice, undefined);
  }
});

test("a refused account still has the game, and a notice", () => {
  const refused = problem("auth_failed", { service: "retroachievements" });
  const section = raSection({ ...base, game, problems: [refused] });
  assert.equal(section.kind, "game");
  if (section.kind === "game") {
    assert.equal(section.signedIn, true);
    assert.equal(section.notice, refused);
  }
});

test("offline with data: the game with a download_failed notice", () => {
  const offline = problem("download_failed", { url: "https://x" });
  const section = raSection({ ...base, game, progress, story, achievements: list, problems: [offline] });
  assert.equal(section.kind, "game");
  if (section.kind === "game") {
    assert.equal(section.signedIn, true);
    assert.equal(section.next, list[1]);
    assert.equal(section.notice, offline);
  }
});

test("offline without progress is not signed out", () => {
  const section = raSection({ ...base, game, problems: [problem("download_failed")] });
  assert.equal(section.kind === "game" && section.signedIn, true);
});

test("download_failed without a game is a note", () => {
  const offline = problem("download_failed");
  assert.deepEqual(raSection({ ...base, problems: [offline] }), { kind: "note", error: offline });
});

test("an unknown dump is a note", () => {
  const unknown = problem("ra_dump_unknown", { hash: "f816" });
  assert.deepEqual(raSection({ ...base, problems: [unknown] }), { kind: "note", error: unknown });
});

test("an unhashable dump is a note", () => {
  const unhashable = problem("ra_unhashable");
  assert.deepEqual(raSection({ ...base, problems: [unhashable] }), { kind: "note", error: unhashable });
});

test("an unsupported format is a note; an unsupported system has no section", () => {
  const format = problem("ra_unsupported", { system: "psp", format: "cso" });
  const psp = { path: "/roms/a.cso", system: "psp" };
  assert.deepEqual(raSection({ ...psp, problems: [format] }), { kind: "note", error: format });
  const system = problem("ra_unsupported", { system: "switch", format: "" });
  const nsp = { path: "/roms/a.nsp", system: "switch" };
  assert.deepEqual(raSection({ ...nsp, problems: [system] }), { kind: "none" });
});

test("achievement groups keep the order inside each group", () => {
  const groups = achievementGroups(list);
  assert.deepEqual(
    groups.unlocked.map((a) => a.id),
    [341, 342],
  );
  assert.deepEqual(
    groups.locked.map((a) => a.id),
    [343, 344],
  );
});

test("the items by path, without the files the CLI did not recognise", () => {
  const known: RaItem = { ...base, game, problems: [] };
  const gone: Unrecognised = { path: "/roms/gone.sfc", reason: "missing" };
  const byPath = raByPath([known, gone]);
  assert.deepEqual([...byPath.keys()], [known.path]);
  assert.equal(byPath.get(known.path), known);
});

test("an achievement's notes: rarity, hardcore and its type's label", () => {
  const a = { ...achievement(1, true), rarity: 41.2, type: "progression" };
  assert.deepEqual(achievementNotes(a), { rarity: 41.2, hardcore: true, type: "ra.type_progression" });
  assert.equal(achievementNotes({ ...a, type: "win_condition" }).type, "ra.type_win_condition");
  assert.equal(achievementNotes({ ...a, type: "missable" }).type, "ra.type_missable");
});

test("an achievement without a type, or of a type with no label, has no type note", () => {
  const a = achievement(1, false);
  assert.deepEqual(achievementNotes(a), { rarity: 1, hardcore: false });
  assert.deepEqual(achievementNotes({ ...a, type: "event" }), { rarity: 1, hardcore: false });
  assert.deepEqual(achievementNotes({ ...a, type: "toString" }), { rarity: 1, hardcore: false });
});

test("progress in percent; a set without achievements is at none", () => {
  assert.equal(progressPercent(game, { unlocked: 89, unlocked_hardcore: 0 }), 100);
  assert.equal(progressPercent({ ...game, achievements: 0 }, { unlocked: 0, unlocked_hardcore: 0 }), 0);
});
