import assert from "node:assert/strict";
import test from "node:test";
import { demoThreads } from "./catalog.ts";
import { gmailThreads } from "./gmail-catalog.ts";
import { studioThreads } from "./studio-catalog.ts";
import {
  demoGmailCollections,
  demoGmailThreadFolders,
  demoStudioCollections,
  demoStudioThreadFolders,
  demoWorkspaceCollections,
  demoWorkspaceThreadFolders,
} from "./workspace-fixture.ts";

test("ships a varied demo mailbox instead of a mostly empty workspace", () => {
  assert.ok(demoThreads.length >= 130);
  assert.ok(demoThreads.filter((thread) => thread.messageCount >= 4).length >= 3);
  assert.ok(
    demoThreads.filter((thread) =>
      thread.messages.some((message) => message.html?.includes("<table")),
    ).length >= 15,
    "rich HTML mail should be part of the sample",
  );
  assert.ok(demoThreads.filter((thread) => thread.unread).length >= 30);
  assert.ok(demoThreads.filter((thread) => thread.favorite).length >= 5);
  assert.ok(demoThreads.filter((thread) => thread.hasAttachment).length >= 15);
  assert.ok(demoThreads.filter((thread) => thread.messageCount > 1).length >= 10);

  for (const folder of ["sent", "drafts", "spam", "trash", "archived"]) {
    assert.ok(
      demoThreads.some((thread) => thread.folder === folder),
      `${folder} should contain a sample thread`,
    );
  }
});

test("seeds distinct, populated folders with valid thread assignments", () => {
  assert.equal(demoWorkspaceCollections.length, 7);
  assert.equal(
    new Set(demoWorkspaceCollections.map((collection) => collection.icon)).size,
    demoWorkspaceCollections.length,
  );
  assert.equal(
    new Set(demoWorkspaceCollections.map((collection) => collection.color)).size,
    demoWorkspaceCollections.length,
  );

  const threadIds = new Set(demoThreads.map((thread) => thread.id));
  const collectionIds = new Set(
    demoWorkspaceCollections.map((collection) => collection.id),
  );
  const counts = new Map();
  for (const [threadId, folder] of Object.entries(demoWorkspaceThreadFolders)) {
    assert.ok(threadIds.has(threadId), `unknown seeded thread: ${threadId}`);
    const collectionId = folder.replace("collection:", "");
    assert.ok(collectionIds.has(collectionId), `unknown seeded folder: ${folder}`);
    counts.set(collectionId, (counts.get(collectionId) ?? 0) + 1);
  }

  for (const collection of demoWorkspaceCollections) {
    assert.ok(
      (counts.get(collection.id) ?? 0) >= 7,
      `${collection.name} should contain at least seven threads`,
    );
  }
});

test("every thread id is unique across the sample mailboxes", () => {
  const ids = [...demoThreads, ...gmailThreads, ...studioThreads].map(
    (thread) => thread.id,
  );
  assert.equal(new Set(ids).size, ids.length);
});

test("the Gmail accounts ship populated labels with valid assignments", () => {
  for (const [name, threads, collections, folders, minimum] of [
    ["gmail", gmailThreads, demoGmailCollections, demoGmailThreadFolders, 4],
    ["studio", studioThreads, demoStudioCollections, demoStudioThreadFolders, 2],
  ]) {
    assert.ok(threads.length >= 15, `${name} should be a real mailbox`);
    assert.ok(
      threads.some((thread) => thread.unread),
      `${name} should have unread mail`,
    );
    for (const folder of ["sent", "drafts", "spam", "trash", "archived"]) {
      assert.ok(
        threads.some((thread) => thread.folder === folder),
        `${name}: ${folder} should contain a sample thread`,
      );
    }
    assert.ok(collections.every((collection) => collection.kind === "label"));
    const threadIds = new Set(threads.map((thread) => thread.id));
    const collectionIds = new Set(collections.map((collection) => collection.id));
    const counts = new Map();
    for (const [threadId, view] of Object.entries(folders)) {
      assert.ok(threadIds.has(threadId), `${name}: unknown thread ${threadId}`);
      const collectionId = view.replace("collection:", "");
      assert.ok(collectionIds.has(collectionId), `${name}: unknown label ${view}`);
      counts.set(collectionId, (counts.get(collectionId) ?? 0) + 1);
    }
    for (const collection of collections) {
      assert.ok(
        (counts.get(collection.id) ?? 0) >= minimum,
        `${name}: ${collection.name} should have at least ${minimum} threads`,
      );
    }
  }
});
