'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  AppNotification,
  InventoryBalance,
  Role,
  StockMovement,
  Store,
  TransferChallan,
  TransferItem,
  Variant,
} from './types';
import {
  deleteVariantPhoto,
  loadAllVariantPhotos,
  saveVariantPhoto,
} from './photoStorage';

export interface ImportVariantRow {
  sku: string;
  styleName: string;
  category: string;
  color: string;
  size: Variant['size'];
  mrp: number;
  hsnCode: string;
  gstPercent: number;
  storeId: string;
  qty: number;
}

const INITIAL_STORES: Store[] = [
  { id: 'store-mum', name: 'Mumbai Studio', city: 'Mumbai' },
  { id: 'store-del', name: 'Delhi Studio', city: 'New Delhi' },
  { id: 'store-vad', name: 'Vadodara Boutique', city: 'Vadodara' },
];

const INITIAL_VARIANTS: Variant[] = [
  {
    id: 'var-1',
    sku: 'AK-LEH-RED-M',
    styleName: 'Crimson Bridal Lehenga',
    category: 'Bridal',
    color: 'Crimson Red',
    size: 'M',
    mrp: 45000,
    hsnCode: '6204',
    gstPercent: 12,
  },
  {
    id: 'var-2',
    sku: 'AK-ANARK-GLD-S',
    styleName: 'Zardozi Gold Anarkali',
    category: 'Festive',
    color: 'Antique Gold',
    size: 'S',
    mrp: 32000,
    hsnCode: '6204',
    gstPercent: 12,
  },
  {
    id: 'var-3',
    sku: 'AK-KURTA-IVR-L',
    styleName: 'Ivory Silk Kurta Set',
    category: 'Pret',
    color: 'Ivory',
    size: 'L',
    mrp: 14500,
    hsnCode: '6206',
    gstPercent: 12,
  },
];

const INITIAL_BALANCES: InventoryBalance[] = [
  { storeId: 'store-mum', variantId: 'var-1', availableQty: 34, inTransitQty: 0 },
  { storeId: 'store-del', variantId: 'var-1', availableQty: 26, inTransitQty: 2 },
  { storeId: 'store-vad', variantId: 'var-1', availableQty: 24, inTransitQty: 0 },
  { storeId: 'store-mum', variantId: 'var-2', availableQty: 30, inTransitQty: 0 },
  { storeId: 'store-del', variantId: 'var-2', availableQty: 23, inTransitQty: 0 },
  { storeId: 'store-vad', variantId: 'var-2', availableQty: 25, inTransitQty: 0 },
  { storeId: 'store-mum', variantId: 'var-3', availableQty: 38, inTransitQty: 0 },
  { storeId: 'store-del', variantId: 'var-3', availableQty: 31, inTransitQty: 0 },
  { storeId: 'store-vad', variantId: 'var-3', availableQty: 27, inTransitQty: 0 },
];

const INITIAL_TRANSFERS: TransferChallan[] = [
  {
    id: 'tr-105',
    challanNo: 'TR-105',
    fromStoreId: 'store-mum',
    toStoreId: 'store-del',
    status: 'IN_TRANSIT',
    carrier: 'Blue Dart Express',
    dispatchedAt: '2026-12-05 14:30',
    items: [{ variantId: 'var-1', sentQty: 2, receivedQty: 0 }],
  },
];

const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'notif-1',
    title: 'Parcel #TR-104 Received',
    message: 'Delhi Studio verified 5 units from Mumbai Studio. Stock updated automatically.',
    recipientRole: 'OWNER_ADMIN',
    isRead: false,
    createdAt: '2 hours ago',
  },
];

const INITIAL_MOVEMENTS: StockMovement[] = [
  {
    id: 'mov-1',
    createdAt: '2026-12-05 11:15',
    type: 'OPENING_STOCK',
    storeId: 'store-mum',
    variantId: 'var-1',
    deltaQty: 34,
    reference: 'CSV-BATCH-01',
    actorRole: 'OWNER_ADMIN',
  },
];

interface InventoryContextType {
  currentRole: Role;
  setCurrentRole: (role: Role) => void;
  activeStoreId: string;
  setActiveStoreId: (id: string) => void;
  stores: Store[];
  variants: Variant[];
  balances: InventoryBalance[];
  transfers: TransferChallan[];
  notifications: AppNotification[];
  movements: StockMovement[];
  refreshFromBackend: () => Promise<void>;
  updateVariantAndStock: (
    variantId: string,
    updates: Partial<Variant>,
    storeQuantities: Record<string, number>
  ) => void;
  deleteVariant: (variantId: string) => void;
  dispatchTransfer: (
    fromStoreId: string,
    toStoreId: string,
    carrier: string,
    items: { variantId: string; qty: number }[]
  ) => TransferChallan;
  receiveTransfer: (transferId: string, verifiedItems: TransferItem[]) => void;
  importVariants: (rows: ImportVariantRow[]) => void;
  addStockAllStores: (qtyPerStore?: number) => void;
  recordSaleOrReturn: (
    storeId: string,
    variantId: string,
    type: 'SALE' | 'RETURN',
    qty: number,
    billOrNote?: string
  ) => { ok: boolean; error?: string };
  markAllNotificationsRead: () => void;
}

const InventoryContext = createContext<InventoryContextType | null>(null);

async function parseSafeJson(res: Response, endpointLabel: string) {
  const raw = await res.text();
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {
      error: `${endpointLabel} returned HTML instead of JSON (HTTP ${res.status}). Check that the API route file exists.`,
    };
  }
}

export function InventoryProvider({ children }: { children: React.ReactNode }) {
  const [currentRole, setCurrentRole] = useState<Role>('OWNER_ADMIN');
  const [activeStoreId, setActiveStoreId] = useState<string>('store-mum');
  const [stores, setStores] = useState<Store[]>(INITIAL_STORES);
  const [variants, setVariants] = useState<Variant[]>(INITIAL_VARIANTS);
  const [balances, setBalances] = useState<InventoryBalance[]>(INITIAL_BALANCES);
  const [transfers, setTransfers] = useState<TransferChallan[]>(INITIAL_TRANSFERS);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const [movements, setMovements] = useState<StockMovement[]>(INITIAL_MOVEMENTS);

  const photosCacheRef = useRef<Record<string, string>>({});

  const applyPhotosToVariants = (list: Variant[]): Variant[] => {
    const cache = photosCacheRef.current;
    return list.map((v) => {
      const photo =
        cache[v.id] ??
        cache[`sku:${v.sku}`] ??
        cache[v.sku] ??
        v.photoUrl;
      return photo ? { ...v, photoUrl: photo } : v;
    });
  };

  const nowLabel = () =>
    new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

  const refreshFromBackend = async () => {
    try {
      const photos = await loadAllVariantPhotos();
      photosCacheRef.current = { ...photosCacheRef.current, ...photos };

      const res = await fetch('/api/bootstrap', { cache: 'no-store' });
      if (!res.ok) {
        setVariants((prev) => applyPhotosToVariants(prev));
        return;
      }
      const data = await parseSafeJson(res, '/api/bootstrap');
      if (Array.isArray(data.stores) && data.stores.length > 0) setStores(data.stores);
      if (Array.isArray(data.variants) && data.variants.length > 0) {
        setVariants(applyPhotosToVariants(data.variants as Variant[]));
      } else {
        setVariants((prev) => applyPhotosToVariants(prev));
      }
      if (Array.isArray(data.balances) && data.balances.length > 0) setBalances(data.balances);
      if (Array.isArray(data.transfers)) {
        setTransfers(
          data.transfers.map((t: TransferChallan) => ({
            ...t,
            items: Array.isArray(t.items) ? t.items : [],
          }))
        );
      }
      if (Array.isArray(data.movements)) setMovements(data.movements);
      if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    } catch {
      setVariants((prev) => applyPhotosToVariants(prev));
    }
  };

  useEffect(() => {
    void refreshFromBackend();
  }, []);

  const updateVariantAndStock = (
    variantId: string,
    updates: Partial<Variant>,
    storeQuantities: Record<string, number>
  ) => {
    const timestamp = nowLabel();
    const targetVariant = variants.find((v) => v.id === variantId);
    const skuKey = updates.sku ?? targetVariant?.sku;

    if ('photoUrl' in updates) {
      if (updates.photoUrl) {
        photosCacheRef.current[variantId] = updates.photoUrl;
        if (skuKey) photosCacheRef.current[`sku:${skuKey}`] = updates.photoUrl;
        void saveVariantPhoto(variantId, updates.photoUrl);
        if (skuKey) void saveVariantPhoto(`sku:${skuKey}`, updates.photoUrl);
      } else {
        delete photosCacheRef.current[variantId];
        if (skuKey) delete photosCacheRef.current[`sku:${skuKey}`];
        void deleteVariantPhoto(variantId);
        if (skuKey) void deleteVariantPhoto(`sku:${skuKey}`);
      }
    }

    setBalances((prev) => {
      const next = [...prev];
      const deltaMovements: StockMovement[] = [];

      for (const [storeId, qty] of Object.entries(storeQuantities)) {
        const cleanQty = Math.max(0, Math.floor(Number(qty) || 0));
        const idx = next.findIndex(
          (b) => b.storeId === storeId && b.variantId === variantId
        );
        const prevQty = idx >= 0 ? Number(next[idx].availableQty) || 0 : 0;
        const diff = cleanQty - prevQty;

        if (diff !== 0) {
          deltaMovements.push({
            id: `mov-edit-${Date.now()}-${storeId}-${variantId}`,
            createdAt: timestamp,
            type: 'ADJUSTMENT',
            storeId,
            variantId,
            deltaQty: diff,
            reference: 'CATALOG-EDIT',
            actorRole: currentRole,
          });
        }

        if (idx >= 0) {
          next[idx] = { ...next[idx], availableQty: cleanQty };
        } else {
          next.push({
            storeId,
            variantId,
            availableQty: cleanQty,
            inTransitQty: 0,
          });
        }
      }

      if (deltaMovements.length > 0) {
        setMovements((mPrev) => [...deltaMovements, ...mPrev]);
      }

      return next;
    });

    setVariants((prev) =>
      applyPhotosToVariants(
        prev.map((v) => (v.id === variantId ? { ...v, ...updates } : v))
      )
    );
  };

  const deleteVariant = (variantId: string) => {
    const targetVariant = variants.find((v) => v.id === variantId);
    delete photosCacheRef.current[variantId];
    void deleteVariantPhoto(variantId);
    if (targetVariant?.sku) {
      delete photosCacheRef.current[`sku:${targetVariant.sku}`];
      void deleteVariantPhoto(`sku:${targetVariant.sku}`);
    }
    setVariants((prev) => prev.filter((v) => v.id !== variantId));
    setBalances((prev) => prev.filter((b) => b.variantId !== variantId));
  };

  const addStockAllStores = (qtyPerStore = 20) => {
    if (qtyPerStore <= 0) return;
    const timestamp = nowLabel();

    const rowsToSync: ImportVariantRow[] = [];
    const newMovements: StockMovement[] = [];

    setBalances((prev) => {
      const next = [...prev];
      for (const store of stores) {
        for (const variant of variants) {
          rowsToSync.push({
            sku: variant.sku,
            styleName: variant.styleName,
            category: variant.category,
            color: variant.color,
            size: variant.size,
            mrp: variant.mrp,
            hsnCode: variant.hsnCode,
            gstPercent: variant.gstPercent,
            storeId: store.id,
            qty: qtyPerStore,
          });

          newMovements.push({
            id: `mov-add20-${Date.now()}-${store.id}-${variant.id}`,
            createdAt: timestamp,
            type: 'ADJUSTMENT',
            storeId: store.id,
            variantId: variant.id,
            deltaQty: qtyPerStore,
            reference: `BULK-+${qtyPerStore}-ALL-STORES`,
            actorRole: currentRole,
          });

          const idx = next.findIndex(
            (b) => b.storeId === store.id && b.variantId === variant.id
          );
          if (idx >= 0) {
            next[idx] = {
              ...next[idx],
              availableQty: next[idx].availableQty + qtyPerStore,
            };
          } else {
            next.push({
              storeId: store.id,
              variantId: variant.id,
              availableQty: qtyPerStore,
              inTransitQty: 0,
            });
          }
        }
      }
      return next;
    });

    if (newMovements.length > 0) {
      setMovements((prev) => [...newMovements, ...prev]);
    }

    if (rowsToSync.length > 0) {
      void fetch('/api/catalog/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: rowsToSync, actorRole: currentRole }),
      })
        .then((res) => {
          if (res.ok) void refreshFromBackend();
        })
        .catch(() => {});
    }
  };

  const dispatchTransfer = (
    fromStoreId: string,
    toStoreId: string,
    carrier: string,
    items: { variantId: string; qty: number }[]
  ): TransferChallan => {
    const nextNumber = 106 + transfers.length;
    const timestamp = nowLabel();

    const newChallan: TransferChallan = {
      id: `tr-${nextNumber}`,
      challanNo: `TR-${nextNumber}`,
      fromStoreId,
      toStoreId,
      status: 'PENDING_APPROVAL',
      carrier,
      dispatchedAt: timestamp,
      items: items.map((i) => ({
        variantId: i.variantId,
        sentQty: i.qty,
        receivedQty: 0,
      })),
    };

    setTransfers((prev) => [newChallan, ...prev]);

    const payloadItems = items.map((line) => {
      const sku = variants.find((v) => v.id === line.variantId)?.sku;
      return {
        variantId: line.variantId,
        sku,
        sentQty: line.qty,
        qty: line.qty,
      };
    });

    void fetch('/api/transfers/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromStoreId,
        toStoreId,
        carrier,
        actorRole: currentRole,
        items: payloadItems,
      }),
    })
      .then(async (res) => {
        const data = await parseSafeJson(res, '/api/transfers/dispatch');
        if (!res.ok) {
          console.error('[dispatchTransfer] Server rejected challan creation:', res.status, data);
          alert(data?.error || `Failed to save challan to database (HTTP ${res.status}).`);
          void refreshFromBackend();
          return;
        }
        window.dispatchEvent(new Event('notifications-updated'));
        void refreshFromBackend();
      })
      .catch((err) => {
        console.error('[dispatchTransfer] Network error:', err);
      });

    return newChallan;
  };

  const receiveTransfer = (transferId: string, verifiedItems: TransferItem[]) => {
    const target = transfers.find((t) => t.id === transferId);
    if (!target || target.status === 'RECEIVED') return;

    const timestamp = nowLabel();
    const toStore = stores.find((s) => s.id === target.toStoreId);
    const fromStore = stores.find((s) => s.id === target.fromStoreId);

    setBalances((prev) =>
      prev.map((bal) => {
        if (bal.storeId !== target.toStoreId) return bal;
        const line = verifiedItems.find((i) => i.variantId === bal.variantId);
        if (!line) return bal;
        return {
          ...bal,
          inTransitQty: Math.max(0, bal.inTransitQty - line.sentQty),
          availableQty: bal.availableQty + line.receivedQty,
        };
      })
    );

    setMovements((prev) => [
      ...verifiedItems
        .filter((line) => line.receivedQty > 0)
        .map((line, idx) => ({
          id: `mov-in-${Date.now()}-${idx}`,
          createdAt: timestamp,
          type: 'TRANSFER_IN' as const,
          storeId: target.toStoreId,
          variantId: line.variantId,
          deltaQty: line.receivedQty,
          reference: `CHALLAN #${target.challanNo}`,
          actorRole: currentRole,
        })),
      ...prev,
    ]);

    setTransfers((prev) =>
      prev.map((t) =>
        t.id === transferId
          ? {
              ...t,
              status: 'RECEIVED',
              receivedAt: timestamp,
              items: verifiedItems,
            }
          : t
      )
    );

    const totalReceived = verifiedItems.reduce((sum, i) => sum + i.receivedQty, 0);
    const hasDiscrepancy = verifiedItems.some(
      (i) => i.receivedQty < i.sentQty || Boolean(i.discrepancyNote)
    );

    const alertMsg: AppNotification = {
      id: `notif-${Date.now()}`,
      title: `Challan #${target.challanNo} Received at ${toStore?.name ?? 'Destination'}`,
      message: `+${totalReceived} units added to ${toStore?.name} from ${fromStore?.name}.${
        hasDiscrepancy ? ' Discrepancy flagged—review challan.' : ''
      }`,
      transferId: target.id,
      recipientRole: 'OWNER_ADMIN',
      isRead: false,
      createdAt: 'Just now',
    };

    setNotifications((prev) => [alertMsg, ...prev]);

    void fetch(`/api/transfers/${encodeURIComponent(transferId)}/receive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: verifiedItems,
        actorRole: currentRole,
      }),
    })
      .then((res) => {
        if (res.ok) {
          window.dispatchEvent(new Event('notifications-updated'));
          void refreshFromBackend();
        }
      })
      .catch(() => {});
  };

  const importVariants = (rows: ImportVariantRow[]) => {
    const skuToId = new Map<string, string>();
    const newVariantsToAdd: Variant[] = [];
    const timestamp = nowLabel();

    variants.forEach((v) => skuToId.set(v.sku, v.id));

    rows.forEach((row, idx) => {
      if (!skuToId.has(row.sku)) {
        const id = `var-${Date.now()}-${idx}`;
        skuToId.set(row.sku, id);
        newVariantsToAdd.push({
          id,
          sku: row.sku,
          styleName: row.styleName,
          category: row.category || 'Festive',
          color: row.color,
          size: row.size,
          mrp: row.mrp,
          hsnCode: row.hsnCode || '6204',
          gstPercent: row.gstPercent || 12,
        });
      }
    });

    if (newVariantsToAdd.length > 0) {
      setVariants((prev) => applyPhotosToVariants([...prev, ...newVariantsToAdd]));
    }

    setBalances((prev) => {
      const next = [...prev];
      rows.forEach((row) => {
        const targetVariantId = skuToId.get(row.sku);
        if (!targetVariantId) return;

        const existingIdx = next.findIndex(
          (b) => b.storeId === row.storeId && b.variantId === targetVariantId
        );
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            availableQty: next[existingIdx].availableQty + row.qty,
          };
        } else {
          next.push({
            storeId: row.storeId,
            variantId: targetVariantId,
            availableQty: row.qty,
            inTransitQty: 0,
          });
        }
      });
      return next;
    });

    const batchMovements: StockMovement[] = [];
    rows.forEach((row, idx) => {
      const targetVariantId = skuToId.get(row.sku);
      if (!targetVariantId || row.qty <= 0) return;
      batchMovements.push({
        id: `mov-imp-${Date.now()}-${idx}`,
        createdAt: timestamp,
        type: 'OPENING_STOCK',
        storeId: row.storeId,
        variantId: targetVariantId,
        deltaQty: row.qty,
        reference: 'CSV-BULK-IMPORT',
        actorRole: currentRole,
      });
    });

    if (batchMovements.length > 0) {
      setMovements((prev) => [...batchMovements, ...prev]);
    }

    void fetch('/api/catalog/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows, actorRole: currentRole }),
    })
      .then((res) => {
        if (res.ok) void refreshFromBackend();
      })
      .catch(() => {});
  };

  const recordSaleOrReturn = (
    storeId: string,
    variantId: string,
    type: 'SALE' | 'RETURN',
    qty: number,
    billOrNote = ''
  ): { ok: boolean; error?: string } => {
    if (qty <= 0) return { ok: false, error: 'Quantity must be at least 1.' };

    const currentBal =
      balances.find((b) => b.storeId === storeId && b.variantId === variantId)?.availableQty ?? 0;

    if (type === 'SALE' && currentBal < qty) {
      return {
        ok: false,
        error: `Only ${currentBal} unit(s) available at this store for sale.`,
      };
    }

    const delta = type === 'SALE' ? -qty : qty;
    const sku = variants.find((v) => v.id === variantId)?.sku;

    setBalances((prev) => {
      const exists = prev.some((b) => b.storeId === storeId && b.variantId === variantId);
      if (!exists) {
        return [...prev, { storeId, variantId, availableQty: Math.max(0, delta), inTransitQty: 0 }];
      }
      return prev.map((b) =>
        b.storeId === storeId && b.variantId === variantId
          ? { ...b, availableQty: Math.max(0, b.availableQty + delta) }
          : b
      );
    });

    setMovements((prev) => [
      {
        id: `mov-${Date.now()}`,
        createdAt: nowLabel(),
        type,
        storeId,
        variantId,
        deltaQty: delta,
        reference: billOrNote.trim() || (type === 'SALE' ? 'POS-COUNTER' : 'CUSTOMER-RETURN'),
        actorRole: currentRole,
      },
      ...prev,
    ]);

    if (sku) {
      void fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          sku,
          type,
          qty,
          reference: billOrNote,
          actorRole: currentRole,
        }),
      })
        .then((res) => {
          if (res.ok) void refreshFromBackend();
        })
        .catch(() => {});
    }

    return { ok: true };
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    void fetch('/api/notifications', { method: 'PATCH' }).catch(() => {});
    window.dispatchEvent(new Event('notifications-updated'));
  };

  return (
    <InventoryContext.Provider
      value={{
        currentRole,
        setCurrentRole,
        activeStoreId,
        setActiveStoreId,
        stores,
        variants,
        balances,
        transfers,
        notifications,
        movements,
        refreshFromBackend,
        updateVariantAndStock,
        deleteVariant,
        dispatchTransfer,
        receiveTransfer,
        importVariants,
        addStockAllStores,
        recordSaleOrReturn,
        markAllNotificationsRead,
      }}
    >
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used within InventoryProvider');
  return ctx;
}