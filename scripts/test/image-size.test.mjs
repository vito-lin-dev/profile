import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { imageSize } from "../lib/image-size.mjs";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

test("reads 37×23 from every format the site uses", () => {
  // png, jpg, gif, and the three WebP chunk types: lossy, lossless, extended (alpha)
  for (const file of readdirSync(fixtures)) {
    assert.deepEqual(imageSize(readFileSync(fixtures + file)), { width: 37, height: 23 }, file);
  }
});

test("reads an SVG's size from width and height, or from its viewBox", () => {
  assert.deepEqual(imageSize(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 330" width="760" height="330"></svg>')), { width: 760, height: 330 });
  assert.deepEqual(imageSize(Buffer.from('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect/></svg>')), { width: 320, height: 180 });
});

test("returns null for anything that is not an image", () => {
  assert.equal(imageSize(Buffer.from("not an image at all, just some text")), null);
  assert.equal(imageSize(Buffer.alloc(4)), null);
  assert.equal(imageSize(undefined), null);
});
