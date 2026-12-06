const importVariants = (
    rows: {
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
    }[]
  ) => {
    const skuToId = new Map<string, string>();
    const newVariantsToAdd: Variant[] = [];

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
      setVariants((prev) => [...prev, ...newVariantsToAdd]);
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
  };