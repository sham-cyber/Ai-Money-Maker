import assert from "node:assert/strict";
import test from "node:test";
import { BusinessProductInput } from "@workspace/api-zod";
import {
  buildBusinessProductChunk,
  hashBusinessProductChunk,
  retrieveOwnerProducts,
} from "./business-products";

test("product chunks use stable normalized fields with safe missing values", () => {
  const text = buildBusinessProductChunk({
    id: 1,
    name: "  Printed   BOPP Tape ",
    category: "",
    spec: "",
    material: "BOPP / Acrylic",
    price: "₹120 / roll",
    notes: "  Owner reviewed  ",
  });
  assert.equal(
    text,
    "Product: Printed BOPP Tape | Category: General | Spec: N/A | Material: BOPP / Acrylic | Price / MOQ: ₹120 / roll | Notes: Owner reviewed",
  );
  assert.equal(hashBusinessProductChunk(text).length, 64);
  assert.equal(hashBusinessProductChunk(text), hashBusinessProductChunk(text));
});

test("local product search returns only matching records and indexing status", () => {
  const matches = retrieveOwnerProducts(
    "BOPP tape 48mm",
    [
      { id: 1, name: "Printed BOPP Tape", category: "Packaging", spec: "48mm x 65m", material: "BOPP", price: "", notes: "" },
      { id: 2, name: "Paper label", category: "Stationery", spec: "A4", material: "Paper", price: "", notes: "" },
    ],
    new Set([1]),
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0]?.id, 1);
  assert.equal(matches[0]?.vectorReady, true);
});

test("a repeated query token does not inflate a product match", () => {
  const products = [
    { id: 1, name: "BOPP tape", category: "", spec: "", material: "", price: "", notes: "" },
    { id: 2, name: "BOPP", category: "", spec: "", material: "", price: "", notes: "" },
  ];
  const one = retrieveOwnerProducts("BOPP tape", products, new Set());
  const repeated = retrieveOwnerProducts("BOPP BOPP tape tape", products, new Set());
  assert.deepEqual(repeated.map((product) => product.id), one.map((product) => product.id));
});

test("product input rejects a browser-supplied owner ID", () => {
  const parsed = BusinessProductInput.safeParse({
    ownerId: "another-tenant",
    name: "Printed BOPP tape",
  });
  assert.equal(parsed.success, false);
});
