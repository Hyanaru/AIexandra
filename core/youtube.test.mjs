import assert from "node:assert/strict";
import test from "node:test";
import { braveExecutable, chooseVideo, isYoutubeWindowTitle, parseYoutubeResults } from "./youtube.mjs";

const html = [
  '"videoRenderer":{"videoId":"kXYiU_JCYtU","thumbnail":{},"title":{"runs":[{"text":"Linkin Park - Papercut"}]},"longBylineText":{}}',
  '"videoRenderer":{"videoId":"abcdefghijk","title":{"simpleText":"Altro video"}}',
].join("");

test("la pagina di ricerca restituisce id e titolo", () => {
  const videos = parseYoutubeResults(html);
  assert.equal(videos.length, 2);
  assert.deepEqual(videos[0], { id: "kXYiU_JCYtU", title: "Linkin Park - Papercut" });
  assert.equal(videos[1].title, "Altro video");
});

test("papercut parte subito, un titolo che non c'entra chiede", () => {
  const ready = chooseVideo("papercut", [
    { id: "kXYiU_JCYtU", title: "Linkin Park - Papercut" },
    { id: "abcdefghijk", title: "Altro video" },
  ]);
  assert.equal(ready.action, "play");
  assert.equal(ready.video.id, "kXYiU_JCYtU");

  const unsure = chooseVideo("papercut", [
    { id: "abcdefghijk", title: "Altro video" },
    { id: "bbbbbbbbbbb", title: "Ancora altro" },
  ]);
  assert.equal(unsure.action, "ask");
  assert.equal(unsure.options.length, 2);
});

test("una finestra già su YouTube si riusa", () => {
  assert.equal(isYoutubeWindowTitle("Papercut - YouTube - Brave"), true);
  assert.equal(isYoutubeWindowTitle("Nuova scheda - Brave"), false);
  assert.equal(isYoutubeWindowTitle(""), false);
});

test("YouTube si apre con Brave, non con il browser predefinito", () => {
  const found = braveExecutable({ BRAVE_PATH: "D:\\Brave\\brave.exe", LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local" }, (candidate) =>
    candidate.startsWith("D:\\"),
  );
  assert.equal(found, "D:\\Brave\\brave.exe");
  assert.equal(braveExecutable({}, () => false), null);
});

test("una parola generica con due risultati equivalenti chiede", () => {
  const choice = chooseVideo("love", [
    { id: "aaaaaaaaaaa", title: "Love" },
    { id: "bbbbbbbbbbb", title: "Love Song" },
  ]);
  assert.equal(choice.action, "ask");
  assert.equal(chooseVideo("papercut", []).action, "none");
});
