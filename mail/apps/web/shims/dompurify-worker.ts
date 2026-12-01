// Mynd adaptation: Workers have no DOM, so DOMPurify runs on a linkedom window.
// linkedom is missing several pieces DOMPurify 3.x needs, so we patch them in:
//  - document.implementation (without it DOMPurify marks itself unsupported and
//    silently returns the UNSANITIZED input)
//  - NodeFilter constants used by the sanitizer's tree walk
//  - createNodeIterator/createTreeWalker factories (linkedom's implementations
//    only exist on Document and DOMPurify may invoke them on elements)
import createDOMPurify from "dompurify";
import { parseHTML } from "linkedom";

function makeWindow() {
  return parseHTML("<!doctype html><html><head></head><body></body></html>").window;
}

function makeIterator(root: Node) {
  const nodes: Node[] = [];
  const walk = (n: Node) => {
    for (const c of Array.from(n.childNodes || [])) {
      nodes.push(c);
      walk(c);
    }
  };
  walk(root);
  let i = -1;
  return {
    nextNode() {
      return nodes[++i] ?? null;
    },
    previousNode() {
      return nodes[--i] ?? null;
    },
    detach() {},
  };
}

const window = makeWindow();
const doc = window.document;

Object.defineProperty(doc, "implementation", {
  value: {
    createHTMLDocument: () => makeWindow().document,
    hasFeature: () => true,
  },
});

(window as any).NodeFilter = (window as any).NodeFilter || {
  SHOW_ELEMENT: 1,
  SHOW_ATTRIBUTE: 2,
  SHOW_TEXT: 4,
  SHOW_CDATA_SECTION: 8,
  SHOW_ENTITY_REFERENCE: 16,
  SHOW_ENTITY: 32,
  SHOW_PROCESSING_INSTRUCTION: 64,
  SHOW_COMMENT: 128,
  SHOW_DOCUMENT: 256,
  SHOW_DOCUMENT_TYPE: 512,
  SHOW_DOCUMENT_FRAGMENT: 1024,
  SHOW_NOTATION: 2048,
  SHOW_ALL: 0xffffffff,
};

// DOMPurify captures these factories at init and may invoke them with an
// element as `this`; linkedom only provides them on Document and its
// createNodeIterator relies on `this.createTreeWalker`.
Object.defineProperty(doc, "createNodeIterator", {
  value: (root: Node) => makeIterator(root),
});
Object.defineProperty(doc, "createTreeWalker", {
  value: (root: Node) => makeIterator(root),
});

const purify = createDOMPurify(window as unknown as Window & typeof globalThis);
export default purify;
