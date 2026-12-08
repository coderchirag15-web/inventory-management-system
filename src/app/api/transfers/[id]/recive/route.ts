import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

interface ReceiveItemInput {
  variantId: string;
  receivedQty: number;
  discrepancyNote?: string;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const client = await pool.connect();

  try {
    const body = (await req.json()) as { items: ReceiveItemInput[]; actorRole?: string };
    await client.query('BEGIN');

    const trRes = await client.query(
      `select t.id, t.challan_no, t.to_store_id, t.status, s.name as to_store_name
       from transfers t
       join stores s on s.id = t.to_store_id
       where t.id = $1
       for update`,
      [id]
    );

    if (trRes.rowCount === 0) {
      throw new Error('Transfer challan not found.');
    }
    const challan = trRes.rows[0];
    if (challan.status === 'RECEIVED') {
      throw new Error('This challan has already been received.');
    }

    let totalReceived = 0;
    let hasDiscrepancy = false;

    for (const input of body.items ?? []) {
      const tiRes = await client.query(
        `select sent_qty from transfer_items where transfer_id = $1 and variant_id = $2`,
        [id, input.variantId]
      );
      if (tiRes.rowCount === 0) continue;

      const sentQty: number = tiRes.rows[0].sent_qty;
      const receivedQty = Math.max(0, Math.min(sentQty, Math.floor(Number(input.receivedQty))));
      if (receivedQty < sentQty || Boolean(input.discrepancyNote?.trim())) {
        hasDiscrepancy = true;
      }
      totalReceived += receivedQty;

      await client.query(
        `update transfer_items
         set received_qty = $1, discrepancy_note = $2
         where transfer_id = $3 and variant_id = $4`,
        [receivedQty, input.discrepancyNote?.trim() || null, id, input.variantId]
      );

      await client.query(
        `update inventory
         set in_transit_qty = greatest(0, in_transit_qty - $1),
             available_qty = available_qty + $2,
             updated_at = now()
         where store_id = $3 and variant_id = $4`,
        [sentQty, receivedQty, challan.to_store_id, input.variantId]
      );

      if (receivedQty > 0) {
        await client.query(
          `insert into stock_movements (movement_type, store_id, variant_id, delta_qty, reference_code, actor_role)
           values ('TRANSFER_IN', $1, $2, $3, $4, $5)`,
          [
            challan.to_store_id,
            input.variantId,
            receivedQty,
            `CHALLAN #${challan.challan_no}`,
            body.actorRole ?? 'STORE_MANAGER',
          ]
        );
      }
    }

    await client.query(
      `update transfers set status = 'RECEIVED', received_at = now() where id = $1`,
      [id]
    );

    const alertTitle = `Challan #${challan.challan_no} Received at ${challan.to_store_name}`;
    const alertMessage = `+${totalReceived} units added to ${challan.to_store_name}.${
      hasDiscrepancy ? ' Discrepancy flagged—please review.' : ''
    }`;

    await client.query(
      `insert into notifications (title, message, transfer_id, recipient_role)
       values ($1, $2, $3, 'OWNER_ADMIN')`,
      [alertTitle, alertMessage, id]
    );

    await client.query('COMMIT');
    return NextResponse.json({ ok: true, challanNo: challan.challan_no, totalReceived, hasDiscrepancy });
  } catch (err) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Failed to confirm receipt.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    client.release();
  }
}