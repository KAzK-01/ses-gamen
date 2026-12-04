// 画面の小さな道具のテスト。node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { put } from "../js/ui.js";

// replaceChildren と同じく、null をそのまま渡すと「null」という字になる偽の箱
const box = () => ({ kids: [], replaceChildren(...k) { this.kids = k.map((x) => (typeof x === "object" && x !== null ? x : String(x))); } });

test("put：null・false は飛ばし、配列は平らにして入れる", () => {
  const b = box();
  const a = { tag: "a" }, c = { tag: "c" };
  assert.equal(put(b, a, null, [c, false], undefined), b);
  assert.deepEqual(b.kids, [a, c]);
});

test("put：0 や空文字はそのまま入れる（消さない）", () => {
  const b = box();
  put(b, 0, "");
  assert.deepEqual(b.kids, ["0", ""]);
});
