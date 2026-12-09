import { useEffect, useState, type FormEvent } from "react";
import { Check, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { translateTemplate } from "@/lib/locale";

type BusinessProduct = {
  id: number;
  name: string;
  category: string;
  spec: string;
  material: string;
  price: string;
  notes: string;
  vectorReady: boolean;
  createdAt: string;
  updatedAt: string;
};

type ProductFormState = Pick<
  BusinessProduct,
  "name" | "category" | "spec" | "material" | "price" | "notes"
>;

const blankProduct: ProductFormState = {
  name: "",
  category: "",
  spec: "",
  material: "",
  price: "",
  notes: "",
};

function errorMessage(payload: unknown) {
  return payload && typeof payload === "object" &&
    "error" in payload && typeof payload.error === "string"
    ? payload.error
    : "The product could not be saved.";
}

export default function BusinessProductsPanel() {
  const [products, setProducts] = useState<BusinessProduct[]>([]);
  const [form, setForm] = useState<ProductFormState>(blankProduct);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmIndex, setConfirmIndex] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadProducts(signal?: AbortSignal) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/business/products", {
        credentials: "same-origin",
        signal,
      });
      const payload = await response.json() as BusinessProduct[] | Record<string, unknown>;
      if (!response.ok) throw new Error(errorMessage(payload));
      if (Array.isArray(payload)) setProducts(payload);
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") return;
      setError(cause instanceof Error ? cause.message : "The product library could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadProducts(controller.signal);
    return () => controller.abort();
  }, []);

  function resetForm() {
    setForm(blankProduct);
    setEditingId(null);
    setConfirmIndex(false);
  }

  function editProduct(product: BusinessProduct) {
    setForm({
      name: product.name,
      category: product.category,
      spec: product.spec,
      material: product.material,
      price: product.price,
      notes: product.notes,
    });
    setEditingId(product.id);
    setConfirmIndex(false);
    setMessage("");
    setError("");
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/business/products", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          ...(editingId ? { productId: editingId } : {}),
          ...(confirmIndex ? { confirmSIEIndex: true } : {}),
        }),
      });
      const payload = await response.json() as {
        product?: BusinessProduct;
        indexMessage?: string;
        error?: string;
      };
      if (!response.ok || !payload.product) {
        throw new Error(errorMessage(payload));
      }
      setProducts((current) => [
        payload.product!,
        ...current.filter((product) => product.id !== payload.product!.id),
      ].slice(0, 1_000));
      setMessage(payload.indexMessage ?? "Product saved.");
      resetForm();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The product could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function removeProduct(product: BusinessProduct) {
    if (!window.confirm(translateTemplate(
      'Remove {name} and its saved vector from this account?',
      { name: product.name },
    ))) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/business/products/${product.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const payload = await response.json() as Record<string, unknown>;
        throw new Error(errorMessage(payload));
      }
      setProducts((current) => current.filter((item) => item.id !== product.id));
      if (editingId === product.id) resetForm();
      setMessage("Product and its saved vector were removed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The product could not be removed.");
    } finally {
      setSaving(false);
    }
  }

  function update(field: keyof ProductFormState, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  return (
    <section
      className="rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-4 shadow-sm sm:p-5"
      aria-label="Owner product library"
      data-testid="business-products-panel"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-mono-ui text-[10px] uppercase tracking-[.16em] text-[#d07156]">Private owner catalog</p>
          <h2 className="mt-1 font-display text-lg font-extrabold text-[#294a40]">Products and printed tape</h2>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[#718076]">
            Add owner-approved product details. Only the signed-in owner can see them. Saving does not use SIE.
            You can separately approve one SIE Encode request to index a product; its vector stays in this
            owner&apos;s PostgreSQL record. Product text is sent to SIE only when you choose indexing or approve
            an answer that uses an already indexed product.
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-[#d8dfd6] bg-white px-2.5 py-1 text-[10px] font-bold text-[#617469]">
          {products.length}/1,000 products
        </span>
      </div>

      <form onSubmit={(event) => void saveProduct(event)} className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="text-xs font-bold text-[#526b5e]">
          Product name
          <input
            required
            maxLength={180}
            value={form.name}
            onChange={(event) => update("name", event.target.value)}
            placeholder="Printed BOPP tape"
            className="mt-1.5 h-10 w-full rounded-xl border border-[#ded9cd] bg-white px-3 text-sm font-normal"
            data-testid="input-product-name"
          />
        </label>
        <label className="text-xs font-bold text-[#526b5e]">
          Category
          <input
            maxLength={120}
            value={form.category}
            onChange={(event) => update("category", event.target.value)}
            placeholder="Packaging tape"
            className="mt-1.5 h-10 w-full rounded-xl border border-[#ded9cd] bg-white px-3 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-bold text-[#526b5e]">
          Size or specification
          <input
            maxLength={300}
            value={form.spec}
            onChange={(event) => update("spec", event.target.value)}
            placeholder="Width, length, print or adhesive spec"
            className="mt-1.5 h-10 w-full rounded-xl border border-[#ded9cd] bg-white px-3 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-bold text-[#526b5e]">
          Material
          <input
            maxLength={200}
            value={form.material}
            onChange={(event) => update("material", event.target.value)}
            placeholder="Film, adhesive, liner"
            className="mt-1.5 h-10 w-full rounded-xl border border-[#ded9cd] bg-white px-3 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-bold text-[#526b5e]">
          Price or MOQ
          <input
            maxLength={120}
            value={form.price}
            onChange={(event) => update("price", event.target.value)}
            placeholder="Optional owner-entered value"
            className="mt-1.5 h-10 w-full rounded-xl border border-[#ded9cd] bg-white px-3 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-bold text-[#526b5e]">
          Notes
          <input
            maxLength={1_000}
            value={form.notes}
            onChange={(event) => update("notes", event.target.value)}
            placeholder="Approved details only"
            className="mt-1.5 h-10 w-full rounded-xl border border-[#ded9cd] bg-white px-3 text-sm font-normal"
          />
        </label>

        <label className="flex items-start gap-2 rounded-xl border border-[#e5e0d5] bg-white p-3 text-[11px] leading-4 text-[#68776d] md:col-span-2">
          <input
            type="checkbox"
            checked={confirmIndex}
            onChange={(event) => setConfirmIndex(event.target.checked)}
            className="mt-0.5 accent-[#286252]"
            data-testid="checkbox-index-product"
          />
          <span>
            I approve one SIE Encode request to index this product&apos;s details. This can use one SIE allowance
            slot. If the product text has not changed and its vector already exists, no request is made.
          </span>
        </label>

        <div className="flex flex-wrap gap-2 md:col-span-2">
          <button
            type="submit"
            disabled={saving || products.length >= 1_000 && !editingId}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#286252] px-4 text-xs font-bold text-[#fbf7ec] disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="button-save-product"
          >
            {editingId ? <Save size={14} /> : <Plus size={14} />}
            {saving ? "Saving…" : editingId ? "Save product" : "Add product"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              disabled={saving}
              className="min-h-10 rounded-xl border border-[#ded9cd] bg-white px-4 text-xs font-bold text-[#526b5e]"
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>

      {error && <p role="alert" className="mt-3 rounded-xl bg-[#fff0ef] p-3 text-xs text-[#a04c3b]">{error}</p>}
      {message && <p role="status" className="mt-3 rounded-xl bg-[#edf6ed] p-3 text-xs text-[#356a49]">{message}</p>}

      <div className="mt-4 space-y-2">
        {loading && <p className="text-xs text-[#718076]">Loading your products…</p>}
        {!loading && products.length === 0 && (
          <p className="rounded-xl border border-dashed border-[#d9d5ca] bg-white p-3 text-xs text-[#718076]">
            No products saved yet. Product details are not inferred from public web pages.
          </p>
        )}
        {products.map((product) => (
          <article key={product.id} className="rounded-xl border border-[#e5e0d5] bg-white p-3" data-testid={`product-row-${product.id}`}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 data-user-content="true" className="text-sm font-extrabold text-[#355d4d]">{product.name}</h3>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold ${product.vectorReady ? "bg-[#edf6ed] text-[#356a49]" : "bg-[#f5f1e9] text-[#7d6e5d]"}`}>
                    {product.vectorReady && <Check size={10} />}
                    {product.vectorReady ? "Indexed" : "Not indexed"}
                  </span>
                </div>
                <p data-user-content="true" className="mt-1 text-[11px] leading-5 text-[#718076]">
                  {[product.category, product.spec, product.material, product.price].filter(Boolean).join(" · ") || "No optional details"}
                </p>
                {product.notes && <p data-user-content="true" className="mt-1 text-[11px] text-[#718076]">{product.notes}</p>}
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => editProduct(product)}
                  disabled={saving}
                  aria-label={translateTemplate('Edit {name}', { name: product.name })}
                  className="rounded-lg p-2 text-[#526b5e] hover:bg-[#f4f2ec] disabled:opacity-50"
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => void removeProduct(product)}
                  disabled={saving}
                  aria-label={translateTemplate('Remove {name}', { name: product.name })}
                  className="rounded-lg p-2 text-[#a04c3b] hover:bg-[#fff0ef] disabled:opacity-50"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
