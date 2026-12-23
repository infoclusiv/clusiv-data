import assert from "node:assert/strict";

import { buildCategoryRecord, getCategoryOptions, normalizeLink, normalizeLinks, replaceCategoryLink } from "$lib/utils/categoryUtils";

function runTest(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

runTest("moving a category link preserves its map note without changing other links", () => {
  const link = normalizeLink({ title: "Example", url: "https://example.org", map_note_id: "note-1" }, 1);
  const a = buildCategoryRecord("a", "A", null, "Carpeta", [link]);
  const b = buildCategoryRecord("b", "B", null);
  replaceCategoryLink({ __SYSTEM_CATEGORIES__: { a, b } }, "a", 0, "b", { title: "Edited" });
  assert.equal(a.links.length, 0);
  assert.equal(normalizeLinks(b.links)[0].map_note_id, "note-1");
});

runTest("normalizeLink defaults missing comments to an empty string", () => {
  const link = normalizeLink(
    {
      title: "Example",
      url: "https://example.com",
      images: [],
    },
    1,
  );

  assert.ok(link);
  assert.equal(link.comments, "");
});

runTest("normalizeLink preserves existing comments", () => {
  const link = normalizeLink(
    {
      title: "Example",
      url: "https://example.com",
      images: [],
      comments: "Contexto importante",
    },
    1,
  );

  assert.ok(link);
  assert.equal(link.comments, "Contexto importante");
});

runTest("normalizeLinks keeps legacy links without comments", () => {
  const links = normalizeLinks([
    {
      title: "Legacy",
      url: "https://example.com",
      images: [],
    },
  ]);

  assert.equal(links.length, 1);
  assert.equal(links[0].title, "Legacy");
  assert.equal(links[0].url, "https://example.com");
  assert.deepEqual(links[0].images, []);
  assert.equal(links[0].comments, "");
});

runTest("moves two edited links into a subcategory and keeps other links in order", () => {
  const tools = buildCategoryRecord("tools", "Tools", null);
  const ai = buildCategoryRecord("ai", "AI", null);
  const dev = buildCategoryRecord("dev", "Development", "ai");
  const data = { __SYSTEM_CATEGORIES__: { tools, ai, dev } };
  assert.match(new Map(getCategoryOptions(data)).get("dev"), /AI.*Development/);
  const link = title => ({ title, url: "https://example.com/" + title, comments: title, images: [] });
  tools.links = [link("a"), link("b"), link("c")];
  dev.links = [link("old")];
  const edited = { ...link("b"), comments: "changed", images: [{ id: "photo" }] };
  replaceCategoryLink(data, "tools", 1, "dev", edited);
  replaceCategoryLink(data, "tools", 0, "dev", link("a"));
  assert.deepEqual(tools.links, [link("c")]);
  assert.deepEqual(dev.links, [link("old"), edited, link("a")]);
  replaceCategoryLink(data, "dev", 0, "dev", link("new"));
  assert.throws(() => replaceCategoryLink(data, "dev", 1, "missing", edited));
  assert.throws(() => replaceCategoryLink(data, "dev", 5, "tools", edited));
  assert.deepEqual(dev.links, [link("new"), edited, link("a")]);
});
