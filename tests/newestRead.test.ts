import assert from "node:assert/strict";
import { test } from "node:test";
import { newestRead } from "../src/newestRead.ts";

// A read that answers when told to.
function answer() {
  let resolve!: () => void;
  const answered = new Promise<void>((r) => (resolve = r));
  return { answered, resolve };
}

test("only the newest read is taken, and reading ends with it, whatever the order they answer in", async () => {
  const reading: boolean[] = [];
  const taken: string[] = [];
  const read = newestRead((on) => reading.push(on));
  const [first, second] = [answer(), answer()];
  const start = (name: string, answered: Promise<void>) =>
    read(async (take) => {
      await answered;
      take(() => taken.push(name));
    });
  const [a, b] = [start("first", first.answered), start("second", second.answered)];
  first.resolve();
  await a;
  assert.deepEqual([taken, reading.at(-1)], [[], true]);
  second.resolve();
  await b;
  assert.deepEqual([taken, reading.at(-1)], [["second"], false]);
});

test("a late answer to an older read changes nothing", async () => {
  const reading: boolean[] = [];
  const taken: string[] = [];
  const read = newestRead((on) => reading.push(on));
  const late = answer();
  const a = read(async (take) => {
    await late.answered;
    take(() => taken.push("old"));
  });
  await read(async (take) => take(() => taken.push("new")));
  late.resolve();
  await a;
  assert.deepEqual([taken, reading], [["new"], [true, true, false]]);
});

test("a read can be taken in parts, and one that throws ends the reading", async () => {
  const reading: boolean[] = [];
  const taken: string[] = [];
  const read = newestRead((on) => reading.push(on));
  const failing = read(async (take) => {
    take(() => taken.push("one"));
    take(() => taken.push("two"));
    throw new Error("no backend");
  });
  await assert.rejects(failing, /no backend/);
  assert.deepEqual(
    [taken, reading],
    [
      ["one", "two"],
      [true, false],
    ],
  );
});

test("a job that ends during a read has the page read again, busy until then", async () => {
  const reading: boolean[] = [];
  const taken: number[] = [];
  let finished = 0;
  const read = newestRead(
    (on) => reading.push(on),
    () => finished,
  );
  await read(async (take) => {
    const seen = finished;
    if (seen === 0) finished++; // ends once this read has looked
    take(() => taken.push(seen));
  });
  assert.deepEqual(
    [taken, reading],
    [
      [0, 1],
      [true, false],
    ],
  );
});

test("a read that is no longer the newest is not done again: the newer one saw the job's end", async () => {
  const taken: string[] = [];
  let finished = 0;
  const read = newestRead(
    () => {},
    () => finished,
  );
  const late = answer();
  let reads = 0;
  const a = read(async () => {
    reads++;
    await late.answered;
  });
  finished++;
  await read(async (take) => take(() => taken.push("new")));
  late.resolve();
  await a;
  assert.deepEqual([reads, taken], [1, ["new"]]);
});
