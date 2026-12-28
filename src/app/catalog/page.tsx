'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useInventory } from '@/lib/mockStore';
import { Role, Store, Variant } from '@/lib/types';
import {
  fetchSharedPhotoMap,
  isValidSharedPhotoUrl,
  normalizePhotoKey,
  uploadSharedVariantPhoto,
} from '@/lib/photoStorage';

interface InventoryRow {
  rowKey: string;
  variant: Variant;
  storeId: string;
  storeName: string;
  qty: number;
  inTransitQty: number;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function findStoreIdByKeyword(
  stores: Store[],
  keywords: string[],
  fallbackId: string
): string {
  const match = stores.find((s) => {
    const hay = `${s.id} ${s.name} ${s.city ?? ''}`.toLowerCase();
    return keywords.some((kw) => hay.includes(kw));
  });
  return match?.id ?? fallbackId;
}

export default function CatalogPage() {
  const {
    currentRole,
    setCurrentRole,
    activeStoreId,
    setActiveStoreId,
    stores,
    variants,
    balances,
    refreshFromBackend,
    updateVariantAndStock,
    deleteVariant,
  } = useInventory();

  const [role, setRole] = useState<Role>(currentRole);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});

  const syncSharedPhotos = useCallback(async () => {
    const latest = await fetchSharedPhotoMap();
    setPhotoMap(latest);
    return latest;
  }, []);

  useEffect(() => {
    setRole(currentRole);
  }, [currentRole]);

  useEffect(() => {
    void syncSharedPhotos();
  }, [syncSharedPhotos]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/me', { cache: 'no-store', signal: controller.signal })
      .then((res) => res.text())
      .then((raw) => {
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data?.profile?.role) {
          setRole(data.profile.role);
          setCurrentRole(data.profile.role);
        }
        if (data?.profile?.storeId) {
          setActiveStoreId(data.profile.storeId);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [setCurrentRole, setActiveStoreId]);

  const isOwner = role === 'OWNER_ADMIN';
  const assignedStore =
    stores.find((s) => s.id === activeStoreId) ?? stores[0];

  const [selectedStoreId, setSelectedStoreId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const vadodaraStoreId = useMemo(
    () => findStoreIdByKeyword(stores, ['vad', 'baroda'], 'store-vad'),
    [stores]
  );
  const mumbaiStoreId = useMemo(
    () => findStoreIdByKeyword(stores, ['mum', 'bombay'], 'store-mum'),
    [stores]
  );
  const delhiStoreId = useMemo(
    () => findStoreIdByKeyword(stores, ['del', 'noida'], 'store-del'),
    [stores]
  );

  // Add Stock bar state
  const [newTitleOrSku, setNewTitleOrSku] = useState('');
  const [newCategory, setNewCategory] = useState('COUTURE');
  const [newMrp, setNewMrp] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newStoreId, setNewStoreId] = useState<string>(
    activeStoreId || vadodaraStoreId
  );
  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [formNotice, setFormNotice] = useState('');

  useEffect(() => {
    if (!isOwner && activeStoreId) {
      setNewStoreId(activeStoreId);
    } else if (!newStoreId && stores[0]?.id) {
      setNewStoreId(stores[0].id);
    }
  }, [isOwner, activeStoreId, newStoreId, stores]);

  // Edit modal state
  const [editingRow, setEditingRow] = useState<InventoryRow | null>(null);
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState<string | undefined>(
    undefined
  );
  const [editForm, setEditForm] = useState<{
    sku: string;
    styleName: string;
    category: string;
    mrp: number;
    qty: number;
    photoUrl?: string;
  } | null>(null);
  const [editError, setEditError] = useState('');

  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (editPhotoPreview?.startsWith('blob:')) {
        URL.revokeObjectURL(editPhotoPreview);
      }
    };
  }, [editPhotoPreview]);

  const canManageStoreRow = (rowStoreId: string) =>
    isOwner || rowStoreId === activeStoreId;

  const getSharedPhoto = useCallback(
    (variant: Variant): string | undefined => {
      const key = normalizePhotoKey(variant.sku);
      const fromServerMap = photoMap[key];
      if (isValidSharedPhotoUrl(fromServerMap)) return fromServerMap;
      if (isValidSharedPhotoUrl(variant.photoUrl)) return variant.photoUrl;
      return undefined;
    },
    [photoMap]
  );

  const lowStockThreshold = 4;
  const totalLowStockItems = useMemo(
    () =>
      balances.filter((b) => (Number(b.availableQty) || 0) <= lowStockThreshold)
        .length,
    [balances]
  );

  const allRows: InventoryRow[] = useMemo(() => {
    const skuPhotoLookup = new Map<string, string>();
    for (const v of variants) {
      const key = normalizePhotoKey(v.sku);
      const candidate = getSharedPhoto(v);
      if (candidate && !skuPhotoLookup.has(key)) {
        skuPhotoLookup.set(key, candidate);
      }
    }

    const list: InventoryRow[] = [];
    for (const store of stores) {
      for (const variant of variants) {
        const bal = balances.find(
          (b) => b.storeId === store.id && b.variantId === variant.id
        );
        const qty = Number(bal?.availableQty) || 0;
        const inTransitQty = Number(bal?.inTransitQty) || 0;
        const sharedPhoto = skuPhotoLookup.get(normalizePhotoKey(variant.sku));

        list.push({
          rowKey: `${store.id}::${variant.id}`,
          variant: { ...variant, photoUrl: sharedPhoto },
          storeId: store.id,
          storeName: store.name,
          qty,
          inTransitQty,
        });
      }
    }
    return list;
  }, [stores, variants, balances, getSharedPhoto]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (selectedStoreId !== 'ALL' && row.storeId !== selectedStoreId) {
        return false;
      }
      if (lowStockOnly && row.qty > lowStockThreshold) return false;
      if (q) {
        const matches = [
          row.variant.sku,
          row.variant.styleName,
          row.variant.category,
          row.variant.color,
          row.storeName,
        ]
          .filter(Boolean)
          .some((val) => val.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [allRows, selectedStoreId, lowStockOnly, search]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([refreshFromBackend(), syncSharedPhotos()]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSelectStoreFilter = (storeId: string) => {
    setSelectedStoreId(storeId);
    if (isOwner && storeId !== 'ALL') {
      setNewStoreId(storeId);
    }
  };

  const handleAddStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormNotice('');

    const targetStoreId = isOwner ? newStoreId || stores[0]?.id : activeStoreId;
    if (!targetStoreId) {
      setFormNotice('Select a store first.');
      return;
    }

    if (!isOwner && targetStoreId !== activeStoreId) {
      setFormNotice('Store Managers can only add stock to their assigned store.');
      return;
    }

    const rawInput = newTitleOrSku.trim();
    if (!rawInput) {
      setFormNotice('Enter a Product Title or SKU.');
      return;
    }

    const parsedQty = Math.max(1, Math.floor(Number(newQty) || 1));
    const parsedMrp = Math.max(0, Number(newMrp) || 0);

    const existingVariant = variants.find(
      (v) =>
        v.sku.toLowerCase() === rawInput.toLowerCase() ||
        v.styleName.toLowerCase() === rawInput.toLowerCase()
    );

    const sku =
      existingVariant?.sku ??
      rawInput
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 24);

    const normSku = normalizePhotoKey(sku);
    const styleName = existingVariant?.styleName ?? rawInput;
    const category = newCategory.trim() || existingVariant?.category || 'COUTURE';
    const mrp = newMrp.trim() ? parsedMrp : existingVariant?.mrp ?? 0;

    setIsSaving(true);
    try {
      let savedPhotoUrl =
        photoMap[normSku] ||
        (isValidSharedPhotoUrl(existingVariant?.photoUrl)
          ? existingVariant.photoUrl
          : undefined);

      if (newPhotoFile) {
        savedPhotoUrl = await uploadSharedVariantPhoto({
          file: newPhotoFile,
          sku: normSku,
          variantId: existingVariant?.id,
        });
      }

      const res = await fetch('/api/catalog/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorRole: role,
          rows: [
            {
              sku: normSku,
              styleName,
              category,
              color: existingVariant?.color || 'Standard',
              size: existingVariant?.size || 'OS',
              mrp,
              hsnCode: existingVariant?.hsnCode || '6204',
              gstPercent: existingVariant?.gstPercent || 12,
              photoUrl: savedPhotoUrl ?? null,
              storeId: targetStoreId,
              qty: parsedQty,
              actorRole: role,
            },
          ],
        }),
      });

      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Failed to save stock.');
      }

      if (savedPhotoUrl) {
        setPhotoMap((prev) => ({ ...prev, [normSku]: savedPhotoUrl! }));
      }

      await Promise.all([refreshFromBackend(), syncSharedPhotos()]);

      setNewTitleOrSku('');
      setNewMrp('');
      setNewQty('1');
      setNewPhotoFile(null);
      setFormNotice(
        savedPhotoUrl
          ? 'Stock added and photo synced across all stores.'
          : 'Stock added.'
      );
    } catch (err) {
      setFormNotice(
        err instanceof Error ? err.message : 'Could not add stock.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const openEdit = (row: InventoryRow) => {
    if (!canManageStoreRow(row.storeId)) return;
    setEditError('');
    setEditPhotoFile(null);
    setEditPhotoPreview(undefined);
    setEditingRow(row);
    setEditForm({
      sku: row.variant.sku,
      styleName: row.variant.styleName,
      category: row.variant.category,
      mrp: row.variant.mrp,
      qty: row.qty,
      photoUrl: getSharedPhoto(row.variant),
    });
  };

  const closeEdit = () => {
    setEditingRow(null);
    setEditForm(null);
    setEditPhotoFile(null);
    setEditPhotoPreview(undefined);
    setEditError('');
  };

  const handleSaveEdit = async () => {
    if (!editingRow || !editForm) return;
    if (!canManageStoreRow(editingRow.storeId)) return;

    const finalSku = normalizePhotoKey(editForm.sku || editingRow.variant.sku);
    setIsSaving(true);
    setEditError('');

    try {
      let finalPhotoUrl = editForm.photoUrl;

      if (editPhotoFile) {
        finalPhotoUrl = await uploadSharedVariantPhoto({
          file: editPhotoFile,
          sku: finalSku,
          variantId: editingRow.variant.id,
        });
      }

      if (finalPhotoUrl && isValidSharedPhotoUrl(finalPhotoUrl)) {
        setPhotoMap((prev) => ({ ...prev, [finalSku]: finalPhotoUrl! }));
      }

      const storeQtys: Record<string, number> = {};
      for (const s of stores) {
        const existingBal = balances.find(
          (b) => b.storeId === s.id && b.variantId === editingRow.variant.id
        );
        storeQtys[s.id] =
          s.id === editingRow.storeId
            ? Math.max(0, Math.floor(Number(editForm.qty) || 0))
            : Number(existingBal?.availableQty) || 0;
      }

      updateVariantAndStock(
        editingRow.variant.id,
        {
          sku: finalSku,
          styleName: editForm.styleName.trim() || editingRow.variant.styleName,
          category: editForm.category.trim() || editingRow.variant.category,
          mrp: Math.max(0, Number(editForm.mrp) || 0),
          photoUrl: finalPhotoUrl,
        },
        storeQtys
      );

      await Promise.all([refreshFromBackend(), syncSharedPhotos()]);
      closeEdit();
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Failed to save changes.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRow = (row: InventoryRow) => {
    if (!canManageStoreRow(row.storeId)) return;

    if (isOwner) {
      deleteVariant(row.variant.id);
    } else {
      const storeQtys: Record<string, number> = {};
      for (const s of stores) {
        const existingBal = balances.find(
          (b) => b.storeId === s.id && b.variantId === row.variant.id
        );
        storeQtys[s.id] =
          s.id === row.storeId ? 0 : Number(existingBal?.availableQty) || 0;
      }
      updateVariantAndStock(row.variant.id, {}, storeQtys);
    }
    setConfirmDeleteKey(null);
  };

  const quickStoreButtons: { id: string; label: string }[] = [
    { id: 'ALL', label: 'All' },
    { id: vadodaraStoreId, label: 'Vadodara Boutique' },
    { id: mumbaiStoreId, label: 'Mumbai Studio' },
    { id: delhiStoreId, label: 'Delhi Studio' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Store Inventory</h1>
          <p className="text-sm text-stone-600">
            Track stock across Mumbai Studio, Delhi Studio, and Vadodara Boutique.
            {!isOwner && assignedStore
              ? ` Managing ${assignedStore.name} (other stores read-only).`
              : ''}
          </p>
        </div>

        <div className="px-3.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-900">
          Low Stock Items: {totalLowStockItems}
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-stone-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {quickStoreButtons.map((btn) => {
            const active = selectedStoreId === btn.id;
            return (
              <button
                key={btn.label}
                type="button"
                onClick={() => handleSelectStoreFilter(btn.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#1C1B1A] text-white border-[#1C1B1A]'
                    : 'bg-white text-stone-800 border-stone-200 hover:bg-stone-50'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-60 sm:w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by SKU, name, or category..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-400"
            />
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
              className="rounded border-stone-300"
            />
            Low stock only
          </label>

          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Inline Add Stock Form */}
      <form
        onSubmit={(e) => void handleAddStockSubmit(e)}
        className="bg-white border border-stone-200 rounded-xl p-4 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={newTitleOrSku}
            onChange={(e) => setNewTitleOrSku(e.target.value)}
            placeholder="Product Title / SKU (e.g. NAKSH - JAMUNI EMBROIDERED LEHENGA SET)"
            className="md:col-span-6 px-3.5 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-400"
          />
          <input
            type="text"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="COUTURE"
            className="md:col-span-3 px-3.5 py-2 rounded-lg border border-stone-200 text-xs uppercase text-stone-900 focus:outline-none focus:border-stone-400"
          />
          <input
            type="number"
            min={0}
            value={newMrp}
            onChange={(e) => setNewMrp(e.target.value)}
            placeholder="MRP Price (INR)"
            className="md:col-span-3 px-3.5 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-400"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <input
            type="number"
            min={1}
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            className="md:col-span-3 px-3.5 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-400"
          />

          <select
            value={isOwner ? newStoreId : activeStoreId}
            disabled={!isOwner}
            onChange={(e) => setNewStoreId(e.target.value)}
            className="md:col-span-3 px-3.5 py-2 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 disabled:bg-stone-100 disabled:text-stone-600 focus:outline-none"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <label className="md:col-span-3 cursor-pointer flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-dashed border-stone-300 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50">
            <Camera className="w-4 h-4 text-stone-600 shrink-0" />
            <span className="truncate">
              {newPhotoFile ? `${newPhotoFile.name} ✓` : 'Upload Product Photo *'}
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                setNewPhotoFile(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="submit"
            disabled={isSaving}
            className="md:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1C1B1A] text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {isSaving ? 'Saving...' : 'Add Stock'}
          </button>
        </div>

        {formNotice && (
          <p className="text-xs font-medium text-stone-700">{formNotice}</p>
        )}
      </form>

      {/* Inventory Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 bg-white text-xs font-semibold text-stone-700">
                <th className="py-3.5 px-4">Photo</th>
                <th className="py-3.5 px-4">SKU / Product Title</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Store</th>
                <th className="py-3.5 px-4">Price</th>
                <th className="py-3.5 px-4">Qty</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-stone-500">
                    No inventory items match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const canEditDelete = canManageStoreRow(row.storeId);
                  const isLow = row.qty <= lowStockThreshold;

                  return (
                    <tr key={row.rowKey} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4">
                        {row.variant.photoUrl ? (
                          <img
                            src={row.variant.photoUrl}
                            alt={row.variant.styleName}
                            className="w-11 h-12 rounded object-cover border border-stone-200"
                          />
                        ) : (
                          <div className="w-11 h-12 rounded bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400">
                            <Camera className="w-4 h-4" />
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <p className="font-semibold text-stone-900 text-[13px]">
                          {row.variant.styleName}
                        </p>
                        <p className="font-mono text-[11px] text-stone-500 mt-0.5">
                          {row.variant.sku}
                        </p>
                      </td>

                      <td className="py-3 px-4 font-medium uppercase text-stone-700">
                        {row.variant.category}
                      </td>

                      <td className="py-3 px-4 text-stone-800">{row.storeName}</td>

                      <td className="py-3 px-4 font-semibold text-stone-900">
                        {formatInr(row.variant.mrp)}
                      </td>

                      <td className="py-3 px-4 font-bold text-stone-900">
                        {row.qty}
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            isLow
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isLow ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        {!canEditDelete ? (
                          <span className="text-xs text-stone-400 font-medium">
                            Read-only
                          </span>
                        ) : confirmDeleteKey === row.rowKey ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="p-1 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(row.rowKey)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      {editingRow && editForm && canManageStoreRow(editingRow.storeId) && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Edit Stock Item
                </h2>
                <p className="text-xs text-stone-500">{editingRow.storeName}</p>
              </div>
              <button
                type="button"
                onClick={closeEdit}
                className="p-1 rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center gap-3">
                {editPhotoPreview || editForm.photoUrl ? (
                  <img
                    src={editPhotoPreview || editForm.photoUrl}
                    alt={editForm.styleName}
                    className="w-14 h-14 rounded-lg object-cover border border-stone-200"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400">
                    <Camera className="w-4 h-4" />
                  </div>
                )}
                <label className="cursor-pointer px-3 py-1.5 rounded-lg border border-stone-300 font-semibold text-stone-800 hover:bg-stone-50">
                  {editPhotoFile ? 'Photo Selected ✓' : 'Change Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        if (editPhotoPreview?.startsWith('blob:')) {
                          URL.revokeObjectURL(editPhotoPreview);
                        }
                        setEditPhotoFile(file);
                        setEditPhotoPreview(URL.createObjectURL(file));
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Product Title
                </label>
                <input
                  type="text"
                  value={editForm.styleName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, styleName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-stone-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    SKU
                  </label>
                  <input
                    type="text"
                    value={editForm.sku}
                    onChange={(e) =>
                      setEditForm({ ...editForm, sku: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={editForm.category}
                    onChange={(e) =>
                      setEditForm({ ...editForm, category: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.mrp}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        mrp: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Qty ({editingRow.storeName})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.qty}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        qty: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 font-mono"
                  />
                </div>
              </div>

              {editError && (
                <p className="text-red-600 font-medium">{editError}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={closeEdit}
                className="px-3.5 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSaveEdit()}
                className="px-4 py-2 rounded-lg bg-[#1C1B1A] text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-60"
              >
                {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}