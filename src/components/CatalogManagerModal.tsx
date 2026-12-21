import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, Lock, Plus, RefreshCw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import type { Product, ProductCategory, ReviewAnalysis } from '../types.ts';
import {
  addReviewApi,
  createProductApi,
  deleteProductApi,
  fetchAuthStatus,
  fetchPriceFeedStatus,
  getCatalogExportUrl,
  importCatalogApi,
  refreshLivePricesApi,
  updateProductApi,
  type AuthRoleStatus,
  type PriceFeedStatus,
} from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';

export type ManagerTab = 'product' | 'review' | 'json';

interface CatalogManagerModalProps {
  open: boolean;
  initialTab?: ManagerTab;
  initialProductId?: string | null;
  allProducts: Product[];
  onClose: () => void;
  onCatalogChanged: (message: string, updatedAnalysis?: { productId: string; analysis: ReviewAnalysis }) => void;
}

const DEFAULT_FORM = {
  id: '',
  name: '',
  brand: '',
  category: 'laptop' as ProductCategory,
  priceInr: '64990',
  originalPriceInr: '76990',
  warrantyMonths: '12',
  releaseYear: '2026',
  tagline: '',
  processor: '',
  processorTier: '7.5',
  ramGb: '16',
  storageGb: '512',
  storageType: 'NVMe SSD',
  displaySizeIn: '14',
  displaySpec: 'FHD+ IPS Anti-Glare',
  refreshRateHz: '120',
  batterySpec: '56 Wh Fast Charge',
  batteryHoursEst: '10',
  weightKg: '1.4',
  cameraOrGpu: 'Integrated Graphics',
  os: 'Windows 11 Home',
  buildMaterial: 'Aluminum lid chassis',
  connectivity: 'Wi-Fi 6, Bluetooth 5.3, USB-C, HDMI',
  useCaseTags: 'student, coding, office',
};

export function CatalogManagerModal({
  open,
  initialTab = 'product',
  initialProductId = null,
  allProducts,
  onClose,
  onCatalogChanged,
}: CatalogManagerModalProps) {
  const [tab, setTab] = useState<ManagerTab>(initialTab);
  const [editingId, setEditingId] = useState<string>('');
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Add Review state
  const [reviewProductId, setReviewProductId] = useState<string>(initialProductId || allProducts[0]?.id || '');
  const [reviewerName, setReviewerName] = useState('');
  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [verifiedPurchase, setVerifiedPurchase] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthRoleStatus>({
    authenticated: false,
    email: null,
    isAdmin: false,
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [priceFeed, setPriceFeed] = useState<PriceFeedStatus | null>(null);
  const [syncingPrices, setSyncingPrices] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError(null);
    setSuccess(null);
    setTab(initialTab);
    setAuthLoading(true);

    void fetchAuthStatus()
      .then((res) => {
        if (active) setAuthStatus(res);
      })
      .catch(() => {
        if (active) setAuthStatus({ authenticated: false, email: null, isAdmin: false });
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    void fetchPriceFeedStatus()
      .then((res) => {
        if (active) setPriceFeed(res);
      })
      .catch(() => {
        if (active) setPriceFeed(null);
      });

    if (initialProductId) {
      setReviewProductId(initialProductId);
      const found = allProducts.find((p) => p.id === initialProductId);
      if (found && initialTab === 'product') {
        loadProductIntoForm(found);
      }
    } else if (initialTab === 'product') {
      setEditingId('');
      setForm(DEFAULT_FORM);
    }

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialProductId]);

  const loadProductIntoForm = (p: Product) => {
    setEditingId(p.id);
    setForm({
      id: p.id,
      name: p.name,
      brand: p.brand,
      category: p.category,
      priceInr: String(p.priceInr),
      originalPriceInr: String(p.originalPriceInr),
      warrantyMonths: String(p.warrantyMonths),
      releaseYear: String(p.releaseYear),
      tagline: p.tagline,
      processor: p.specs.processor,
      processorTier: String(p.specs.processorTier),
      ramGb: String(p.specs.ramGb),
      storageGb: String(p.specs.storageGb),
      storageType: p.specs.storageType,
      displaySizeIn: String(p.specs.displaySizeIn),
      displaySpec: p.specs.displaySpec,
      refreshRateHz: String(p.specs.refreshRateHz),
      batterySpec: p.specs.batterySpec,
      batteryHoursEst: String(p.specs.batteryHoursEst),
      weightKg: String(p.specs.weightKg),
      cameraOrGpu: p.specs.cameraOrGpu,
      os: p.specs.os,
      buildMaterial: p.specs.buildMaterial,
      connectivity: p.specs.connectivity,
      useCaseTags: p.specs.useCaseTags.join(', '),
    });
    setError(null);
    setSuccess(null);
  };

  if (!open) return null;

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        name: form.name.trim(),
        brand: form.brand.trim(),
        category: form.category,
        priceInr: Number(form.priceInr),
        originalPriceInr: Number(form.originalPriceInr) || Number(form.priceInr),
        warrantyMonths: Number(form.warrantyMonths) || 12,
        releaseYear: Number(form.releaseYear) || 2026,
        tagline: form.tagline.trim(),
        imageKey: (form.category === 'laptop' ? 'ultrabook' : 'flagship_phone') as Product['imageKey'],
        dataSource: 'Catalog Manager Entry',
        specs: {
          processor: form.processor.trim(),
          processorTier: Math.max(1, Math.min(10, Number(form.processorTier) || 7)),
          ramGb: Number(form.ramGb) || 8,
          storageGb: Number(form.storageGb) || 256,
          storageType: form.storageType.trim() || 'NVMe SSD',
          displaySizeIn: Number(form.displaySizeIn) || 14,
          displaySpec: form.displaySpec.trim(),
          refreshRateHz: Number(form.refreshRateHz) || 60,
          batterySpec: form.batterySpec.trim(),
          batteryHoursEst: Number(form.batteryHoursEst) || 9,
          weightKg: Number(form.weightKg) || 1.4,
          cameraOrGpu: form.cameraOrGpu.trim(),
          os: form.os.trim(),
          buildMaterial: form.buildMaterial.trim(),
          connectivity: form.connectivity.trim(),
          useCaseTags: form.useCaseTags.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
        },
      };

      if (editingId) {
        const res = await updateProductApi(editingId, payload);
        setSuccess(`Updated "${res.product.name}" and recalculated Value Score (${res.product.valueScore}/100).`);
        onCatalogChanged(`Updated ${res.product.name}`);
      } else {
        const res = await createProductApi(payload);
        setSuccess(`Added "${res.product.name}" to catalog (Value Score ${res.product.valueScore}/100).`);
        setEditingId('');
        setForm(DEFAULT_FORM);
        onCatalogChanged(`Added ${res.product.name} to catalog`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!editingId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const target = allProducts.find((p) => p.id === editingId)?.name || editingId;
      await deleteProductApi(editingId);
      setEditingId('');
      setForm(DEFAULT_FORM);
      setSuccess(`Deleted "${target}" from catalog.`);
      onCatalogChanged(`Deleted ${target}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete product.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewProductId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await addReviewApi(reviewProductId, {
        reviewerName: reviewerName.trim(),
        rating,
        title: reviewTitle.trim(),
        body: reviewBody.trim(),
        verifiedPurchase,
      });
      setReviewerName('');
      setReviewTitle('');
      setReviewBody('');
      setRating(5);
      setSuccess(
        `Review saved and re-analyzed! Integrity is now ${res.analysis.integrityScore}/100 (${res.analysis.flaggedCount} flagged indicator${res.analysis.flaggedCount === 1 ? '' : 's'}).`
      );
      onCatalogChanged(`Added review for ${res.product.name}`, {
        productId: res.product.id,
        analysis: res.analysis,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add review.');
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const res = await importCatalogApi({
        products: parsed.products,
        reviewsByProduct: parsed.reviewsByProduct || {},
      });
      setSuccess(`Imported ${res.importedProducts} products and ${res.totalReviews} reviews.`);
      onCatalogChanged(`Imported ${res.importedProducts} catalog products`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON catalog file.');
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  };

  const handleSyncPrices = async () => {
    setSyncingPrices(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await refreshLivePricesApi();
      setPriceFeed(res.status);
      setSuccess(`Synced ${res.syncedCount} product price record${res.syncedCount === 1 ? '' : 's'} from ${res.status.providerHost || 'external feed'}.`);
      onCatalogChanged(`Synced ${res.syncedCount} external price records`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync external prices.');
    } finally {
      setSyncingPrices(false);
    }
  };

  const canMutate = authStatus.isAdmin;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Catalog Manager"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">Catalog Manager</h2>
            <p className="text-xs text-[#64748B]">
              Persists directly to editable JSON files (data/products.json &amp; data/reviews.json) and recomputes scores live.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
            aria-label="Close catalog manager"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-6 pt-4 border-b border-[#E2E8F0] flex gap-1">
          {([
            ['product', 'Add / Edit Product'],
            ['review', 'Add Review'],
            ['json', 'Import / Export JSON'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => {
                setTab(id);
                setError(null);
                setSuccess(null);
              }}
              className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === id
                  ? 'border-[#0F766E] text-[#0F766E]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {!authLoading && !authStatus.authenticated && (
            <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-start gap-2.5">
              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
              <div>
                <p className="font-semibold">Read-only access</p>
                <p className="mt-0.5">
                  Sign in with your admin Google account using the header button to save product, review, or catalog import changes. JSON export remains available to everyone.
                </p>
              </div>
            </div>
          )}
          {!authLoading && authStatus.authenticated && !authStatus.isAdmin && (
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] text-xs text-[#334155] flex items-start gap-2.5">
              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#64748B]" />
              <div>
                <p className="font-semibold">Read-only catalog access</p>
                <p className="mt-0.5">
                  Signed in as <span className="font-medium">{authStatus.email}</span>. Only authorized admin accounts can modify catalog records. You can still download the JSON export.
                </p>
              </div>
            </div>
          )}
          {!authLoading && authStatus.isAdmin && (
            <div className="p-3 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] text-xs text-[#0F766E] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                Admin access verified for <span className="font-medium">{authStatus.email}</span>.
              </span>
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] text-xs text-[#0F766E]">
              {success}
            </div>
          )}

          {tab === 'product' && (
            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1F5F9]">
                <select
                  value={editingId}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (!id) {
                      setEditingId('');
                      setForm(DEFAULT_FORM);
                      return;
                    }
                    const found = allProducts.find((p) => p.id === id);
                    if (found) loadProductIntoForm(found);
                  }}
                  className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-1.5 text-xs text-[#0F172A] max-w-sm"
                >
                  <option value="">+ Create new product</option>
                  {allProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      Edit: {p.name} ({formatINR(p.priceInr)})
                    </option>
                  ))}
                </select>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteProduct()}
                    disabled={saving || !canMutate}
                    className="px-3 py-1.5 text-xs font-medium text-[#B91C1C] border border-[#FECACA] hover:bg-[#FEF2F2] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Product
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[#475569]">Product Name *</span>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g., Lenovo ThinkBook 14 (Ultra 5)"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Brand *</span>
                  <input
                    required
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    placeholder="e.g., Lenovo"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Category</span>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ProductCategory })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg bg-white"
                  >
                    <option value="laptop">Laptop</option>
                    <option value="smartphone">Smartphone</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Current Price (INR) *</span>
                  <input
                    required
                    type="number"
                    value={form.priceInr}
                    onChange={(e) => setForm({ ...form, priceInr: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Original MRP (INR)</span>
                  <input
                    type="number"
                    value={form.originalPriceInr}
                    onChange={(e) => setForm({ ...form, originalPriceInr: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1 sm:col-span-3">
                  <span className="text-[#475569]">Short Tagline *</span>
                  <input
                    required
                    value={form.tagline}
                    onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                    placeholder="Concise one-line positioning statement"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[#475569]">Processor *</span>
                  <input
                    required
                    value={form.processor}
                    onChange={(e) => setForm({ ...form, processor: e.target.value })}
                    placeholder="Intel Core Ultra 5 125H / Snapdragon 8s Gen 3"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Performance Tier (1–10)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    max="10"
                    value={form.processorTier}
                    onChange={(e) => setForm({ ...form, processorTier: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">RAM (GB)</span>
                  <input
                    type="number"
                    value={form.ramGb}
                    onChange={(e) => setForm({ ...form, ramGb: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Storage (GB)</span>
                  <input
                    type="number"
                    value={form.storageGb}
                    onChange={(e) => setForm({ ...form, storageGb: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Warranty (Months)</span>
                  <input
                    type="number"
                    value={form.warrantyMonths}
                    onChange={(e) => setForm({ ...form, warrantyMonths: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[#475569]">Display Spec *</span>
                  <input
                    required
                    value={form.displaySpec}
                    onChange={(e) => setForm({ ...form, displaySpec: e.target.value })}
                    placeholder="2.8K OLED / 1.5K AMOLED 120Hz"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Refresh Rate (Hz)</span>
                  <input
                    type="number"
                    value={form.refreshRateHz}
                    onChange={(e) => setForm({ ...form, refreshRateHz: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Battery Spec *</span>
                  <input
                    required
                    value={form.batterySpec}
                    onChange={(e) => setForm({ ...form, batterySpec: e.target.value })}
                    placeholder="60 Wh / 5500 mAh"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Est. Battery Hours</span>
                  <input
                    type="number"
                    step="0.5"
                    value={form.batteryHoursEst}
                    onChange={(e) => setForm({ ...form, batteryHoursEst: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Weight (kg)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={form.weightKg}
                    onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[#475569]">{form.category === 'laptop' ? 'GPU / Graphics *' : 'Camera System *'}</span>
                  <input
                    required
                    value={form.cameraOrGpu}
                    onChange={(e) => setForm({ ...form, cameraOrGpu: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">OS</span>
                  <input
                    value={form.os}
                    onChange={(e) => setForm({ ...form, os: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="space-y-1 sm:col-span-3">
                  <span className="text-[#475569]">Use-Case Tags (comma separated)</span>
                  <input
                    value={form.useCaseTags}
                    onChange={(e) => setForm({ ...form, useCaseTags: e.target.value })}
                    placeholder="coding, student, battery, portability"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-[#475569] border border-[#E2E8F0] rounded-lg cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving || !canMutate}
                  className="px-5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Product'}
                </button>
              </div>
            </form>
          )}

          {tab === 'review' && (
            <form onSubmit={handleAddReview} className="space-y-4 text-xs">
              <p className="text-[#475569] leading-relaxed">
                Add a customer review to any product to immediately re-run aspect-level sentiment, extractive summarization, and suspicious-review indicator scoring.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[#475569]">Target Product *</span>
                  <select
                    value={reviewProductId}
                    onChange={(e) => setReviewProductId(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg bg-white"
                  >
                    {allProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatINR(p.priceInr)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Reviewer Name *</span>
                  <input
                    required
                    value={reviewerName}
                    onChange={(e) => setReviewerName(e.target.value)}
                    placeholder="e.g., Rohan Kulkarni"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569]">Star Rating</span>
                  <select
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg bg-white font-mono"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} / 5 stars</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[#475569]">Review Title *</span>
                  <input
                    required
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="e.g., Crisp OLED display but warms up slightly on gaming"
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[#475569]">Review Text *</span>
                  <textarea
                    required
                    rows={4}
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    placeholder="Describe display, battery, thermals, camera/GPU, or warranty experience..."
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg resize-none"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={verifiedPurchase}
                  onChange={(e) => setVerifiedPurchase(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                <span>Verified purchase</span>
              </label>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-[#475569] border border-[#E2E8F0] rounded-lg cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving || !canMutate}
                  className="px-5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg cursor-pointer"
                >
                  {saving ? 'Analyzing & Saving...' : 'Add Review & Re-analyze'}
                </button>
              </div>
            </form>
          )}

          {tab === 'json' && (
            <div className="space-y-5 text-sm">
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#0F172A]">Export Current Catalog JSON</h3>
                <p className="text-xs text-[#475569]">
                  Download all {allProducts.length} products and their review records as a single structured JSON snapshot for editing or backup.
                </p>
                <a
                  href={getCatalogExportUrl()}
                  download
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg mt-1"
                >
                  <Download className="w-4 h-4" />
                  Download JSON Snapshot
                </a>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#0F172A]">Import Catalog JSON</h3>
                <p className="text-xs text-[#475569]">
                  Upload a validated SmartBuy catalog JSON file to replace the active catalog and automatically recompute all Value Scores and review analyses.
                </p>
                <label
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] rounded-lg mt-1 ${
                    canMutate && !saving ? 'hover:border-[#0F766E] cursor-pointer' : 'opacity-50 cursor-not-allowed'
                  }`}
                >
                  <Upload className="w-4 h-4 text-[#0F766E]" />
                  <span>{saving ? 'Importing...' : 'Choose JSON File'}</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    disabled={saving || !canMutate}
                    onChange={(e) => void handleImportFile(e)}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-[#0F172A]">External Price Feed Status</h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      priceFeed?.liveConfigured
                        ? 'bg-[#CCFBF1] text-[#0F766E]'
                        : 'bg-[#E2E8F0] text-[#475569]'
                    }`}
                  >
                    {priceFeed?.activeStatus === 'live' ? 'Live Feed Connected' : 'Curated Snapshot'}
                  </span>
                </div>
                <p className="text-xs text-[#475569]">
                  {priceFeed?.message || 'Using curated local price snapshots. Configure PRICE_API_BASE_URL and PRICE_API_KEY on the server to enable optional live retail sync.'}
                </p>
                {priceFeed?.providerHost && (
                  <p className="text-[11px] text-[#64748B]">
                    Provider host: <span className="font-mono text-[#0F172A]">{priceFeed.providerHost}</span>
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void handleSyncPrices()}
                  disabled={!priceFeed?.liveConfigured || !canMutate || syncingPrices}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:border-[#0F766E] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg mt-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#0F766E] ${syncingPrices ? 'animate-spin' : ''}`} />
                  <span>{syncingPrices ? 'Syncing Prices...' : 'Sync Live Prices'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
