import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, string>());
const calls = vi.hoisted(() => ({ failSave: false, clock: 1 }));

vi.mock("@/lib/api", () => {
  const doc = (id: string) => ({
    id,
    title: id.replace(/\.md$/, ""),
    content: disk.get(id) ?? "",
    modified: calls.clock,
    cursor: 0,
  });
  const put = (title: string, content: string) => {
    const id = `${title || "Sans titre"}.md`;
    disk.set(id, content);
    return doc(id);
  };
  return {
    api: {
      listDocs: async () => [...disk.keys()].map(doc),
      openDoc: async (id: string) => {
        if (!disk.has(id)) throw new Error("absent");
        return doc(id);
      },
      readDoc: async (id: string) => doc(id),
      createDoc: async (title: string, content: string) => put(title, content),
      saveDoc: async (id: string, content: string) => {
        if (calls.failSave) throw new Error("disque plein");
        disk.set(id, content);
        return { modified: ++calls.clock, external: false };
      },
      renameDoc: async (id: string, title: string) => {
        const content = disk.get(id) ?? "";
        disk.delete(id);
        return put(title, content);
      },
      deleteDoc: async (id: string) => void disk.delete(id),
      discardIfEmpty: async (id: string) => disk.delete(id),
    },
  };
});

import { DocumentController } from "./controller";
import { deriveTitle } from "./title";

const notify = vi.fn();
let controller: DocumentController;
let unmount: () => void;

const type = (insert: string) =>
  controller.getView()?.dispatch({ changes: { from: 0, insert } });

beforeEach(() => {
  disk.clear();
  calls.failSave = false;
  notify.mockClear();
  controller = new DocumentController({
    notify,
    onDocsChanged: () => undefined,
    hooks: {
      onLink: () => undefined,
      onOpenUrl: () => undefined,
      onError: () => undefined,
      copyOnSelect: () => false,
      onCopied: () => undefined,
    },
  });
  unmount = controller.mount(document.body);
});
afterEach(() => unmount());

describe("document controller", () => {
  it("saves pending edits before opening another note", async () => {
    disk.set("a.md", "A").set("b.md", "B");
    await controller.start("a.md", "");
    type("x");
    await controller.open("b.md");
    expect(disk.get("a.md")).toBe("xA");
    expect(controller.getView()?.state.doc.toString()).toBe("B");
  });

  it("keeps the note open and dirty when the disk refuses", async () => {
    disk.set("a.md", "A").set("b.md", "B");
    await controller.start("a.md", "");
    type("x");
    calls.failSave = true;
    await expect(controller.open("b.md")).rejects.toThrow();
    expect(controller.getSnapshot()).toMatchObject({
      doc: { id: "a.md" },
      status: "error",
    });
    calls.failSave = false;
    expect(await controller.flush()).toBe(true);
    expect(disk.get("a.md")).toBe("xA");
  });

  it("names an untitled note from its first line, drops it if empty", async () => {
    disk.set("a.md", "A");
    await controller.start("a.md", "");
    await controller.create();
    await controller.open("a.md");
    expect([...disk.keys()]).toEqual(["a.md"]);
    await controller.create();
    type("# Mon **plan**\n\ntexte");
    await controller.settle();
    expect(disk.has("Mon plan.md")).toBe(true);
  });

  it("keeps Windows line endings", async () => {
    disk.set("a.md", "un\r\ndeux");
    await controller.start("a.md", "");
    type("x");
    await controller.flush();
    expect(disk.get("a.md")).toBe("xun\r\ndeux");
  });

  it("loads edits made by another app without marking them unsaved", async () => {
    disk.set("a.md", "un deux");
    await controller.start("a.md", "");
    disk.set("a.md", "un trois");
    calls.clock++;
    await controller.sync();
    expect(controller.getView()?.state.doc.toString()).toBe("un trois");
    expect(controller.getSnapshot().status).toBe("saved");
  });

  it("writes the welcome note only in an empty folder", async () => {
    await controller.start(null, "bonjour");
    expect(disk.get("Bienvenue.md")).toBe("bonjour");
  });
});

describe("deriveTitle", () => {
  it("skips markup and empty lines", () => {
    expect(deriveTitle("\n---\n- [ ] [Lien](http://a) *b*")).toBe("Lien b");
    expect(deriveTitle("  \n")).toBe("");
  });
});
