import assert from "node:assert/strict";
import { test } from "node:test";
import type { CliError, RaAchievement, RaGame, RaItem, RaShow, Unrecognised } from "../src/cli.ts";
import {
  achievementNotes,
  achievementTabs,
  earnedPoints,
  inTab,
  progressDiffers,
  progressPercent,
  raByPath,
  raMark,
  raSection,
  rarityText,
  shownPercent,
  standing,
  storySegments,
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

test("earned points add up the unlocked achievements' points", () => {
  assert.equal(
    earnedPoints([{ ...achievement(1, true), points: 10 }, achievement(2, false), achievement(3, true)]),
    15,
  );
  assert.equal(earnedPoints([]), 0);
});

test("story segments: the unlocked ones first, the win condition last", () => {
  assert.deepEqual(storySegments(story), ["earned", "win"]);
  assert.deepEqual(storySegments({ ...story, unlocked: 2, beaten: true }), ["earned", "win_earned"]);
  assert.deepEqual(storySegments({ ...story, total: 3, unlocked: 0 }), ["locked", "locked", "win"]);
  // Not beaten: the win condition is not counted earned, whatever the count.
  assert.deepEqual(storySegments({ ...story, total: 3, unlocked: 3 }), ["earned", "earned", "win"]);
});

test("story segments without a win condition are all progression", () => {
  assert.deepEqual(storySegments({ ...story, win_condition: false, total: 3, unlocked: 1 }), [
    "earned",
    "locked",
    "locked",
  ]);
});

test("with the list, the story's segments are its progression achievements in order, then one win", () => {
  const steps = [
    { ...achievement(1, true), type: "progression" },
    { ...achievement(2, false), type: "progression" },
    { ...achievement(3, true), type: "progression" },
    { ...achievement(4, false), type: "win_condition" },
    { ...achievement(5, true), type: "win_condition" },
    achievement(6, true),
  ];
  // The story's counts are not used: the list says which steps are earned.
  assert.deepEqual(storySegments({ ...story, total: 9, unlocked: 0 }, steps), [
    "earned",
    "locked",
    "earned",
    "win_earned",
  ]);
  assert.deepEqual(storySegments(story, steps.slice(0, 4)), ["earned", "locked", "earned", "win"]);
  assert.deepEqual(storySegments({ ...story, win_condition: false }, steps.slice(0, 3)), [
    "earned",
    "locked",
    "earned",
  ]);
});

const typed = [
  { ...achievement(1, true), type: "progression" },
  { ...achievement(2, false), type: "win_condition" },
  { ...achievement(3, false), type: "missable" },
  achievement(4, false),
  { ...achievement(5, true), type: "event" },
];

test("tabs: all always, the others only with achievements in them", () => {
  assert.deepEqual(achievementTabs(typed), [
    { id: "all", count: 5 },
    { id: "pending", count: 3 },
    { id: "earned", count: 2 },
    { id: "story", count: 2 },
    { id: "missable", count: 1 },
  ]);
  assert.deepEqual(achievementTabs([achievement(1, false)]), [
    { id: "all", count: 1 },
    { id: "pending", count: 1 },
  ]);
  assert.deepEqual(achievementTabs([]), [{ id: "all", count: 0 }]);
});

test("the card's percent: never 100 while some are left, at least 1 once one is unlocked", () => {
  const of = (unlocked: number) => shownPercent(game, { unlocked, unlocked_hardcore: 0 });
  assert.equal(of(20), 22);
  assert.equal(of(88), 98);
  assert.equal(of(89), 100);
  assert.equal(shownPercent({ ...game, achievements: 1000 }, { unlocked: 1, unlocked_hardcore: 0 }), 1);
  assert.equal(of(0), 0);
});

test("rarity: rounded, and under half a percent less than one", () => {
  assert.equal(rarityText(94.4), "94");
  assert.equal(rarityText(0.5), "1");
  assert.equal(rarityText(0.4), "<1");
  assert.equal(rarityText(0), "<1");
});

test("a tab keeps RetroAchievements' order", () => {
  const ids = (id: Parameters<typeof inTab>[1]) => inTab(typed, id).map((a) => a.id);
  assert.deepEqual(ids("all"), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids("pending"), [2, 3, 4]);
  assert.deepEqual(ids("earned"), [1, 5]);
  assert.deepEqual(ids("story"), [1, 2]);
  assert.deepEqual(ids("missable"), [3]);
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

test("a player stands at the story's next achievement, and after it at all the unlocked ones", () => {
  const achievements = [achievement(1, true), achievement(2, false)];
  const progress = { unlocked: 20, unlocked_hardcore: 5 };
  const story = {
    total: 12,
    win_condition: true,
    unlocked: 5,
    unlocked_hardcore: 5,
    beaten: false,
    beaten_hardcore: false,
  };
  const show: RaShow = { ...base, game, progress, achievements, story: { ...story, next: 2 }, problems: [] };
  assert.deepEqual(standing(show), { next: achievements[1], unlocked: 5, total: 12 });
  assert.deepEqual(standing({ ...show, story }), { unlocked: 20, total: 89 });
  assert.deepEqual(standing({ ...show, story: undefined }), { unlocked: 20, total: 89 });
});

test("signed out, or with no achievements, there is nowhere to stand", () => {
  assert.equal(standing({ ...base, game, problems: [] }), undefined);
  assert.equal(standing({ ...base, problems: [problem("ra_dump_unknown")] }), undefined);
});
