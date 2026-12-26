import assert from "node:assert/strict";
import { test } from "node:test";
import { isGameMenu, mediaSectionName } from "../src/steamModules.ts";

test("Steam's game menu is told by its methods, whatever its minified name", () => {
  class TU {
    GetTargetApps() {}
    BuildManageSubmenu() {}
  }
  class Other {
    BuildManageSubmenu() {}
  }
  assert.equal(isGameMenu(TU), true);
  for (const other of [Other, () => {}, {}, "TU", null, undefined]) assert.equal(isGameMenu(other), false);
});

test("the media section's name is read off the function that draws Your Stuff", () => {
  const yourStuff =
    "function U_r(e){return(0,Y.jsxs)(Y.Fragment,{children:[e.setSections.has(`workshop`)&&(0,Y.jsx)(Bfr," +
    "{details:e.details}),e.setSections.has(`screenshots`)&&(0,Y.jsx)(Rur,{overview:e.overview})]})}";
  assert.equal(mediaSectionName({ toString: () => yourStuff }), undefined);
  const drawn = Object.assign(() => {}, { toString: () => yourStuff });
  assert.equal(mediaSectionName(drawn), "Rur");
  assert.equal(
    mediaSectionName(() => "screenshots"),
    undefined,
  );
  assert.equal(mediaSectionName(undefined), undefined);
});
