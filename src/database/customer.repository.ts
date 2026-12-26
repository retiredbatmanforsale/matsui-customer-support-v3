import { pool } from "./db.js";

export async function getCustomerIdentity(customerId: string) {
  const result = await pool.query(
    `SELECT id, name
     FROM customers
     WHERE id = $1
       AND status = 'active'
     LIMIT 1`,
    [customerId]
  );

  return result.rows[0] ?? null;
}

export async function getCustomerByEmail(email: string) {
  const result = await pool.query(
    `SELECT id, name, email, status
     FROM customers
     WHERE LOWER(email) = LOWER($1)
       AND status = 'active'
     LIMIT 1`,
    [email]
  );

  return result.rows[0] ?? null;
}

export async function getCustomerPlants(customerId: string) {
  const result = await pool.query(
    `SELECT id, name, address, city, state, country
     FROM plants
     WHERE customer_id = $1
     ORDER BY name`,
    [customerId]
  );

  return result.rows;
}

export async function getCustomerMachines(customerId: string) {
  const result = await pool.query(
    `SELECT
       m.id,
       m.serial_number,
       m.model,
       m.manufacturer,
       m.status,
       m.installation_date,
       p.name AS plant_name,
       p.city,
       p.state
     FROM machines m
     JOIN plants p
       ON p.id = m.plant_id
      AND p.customer_id = m.customer_id
     WHERE m.customer_id = $1
     ORDER BY m.serial_number`,
    [customerId]
  );

  return result.rows;
}

export async function getMachineBySerial(
  customerId: string,
  serialNumber: string
) {
  const result = await pool.query(
    `SELECT
       m.*,
       p.name AS plant_name,
       p.city,
       p.state
     FROM machines m
     JOIN plants p
       ON p.id = m.plant_id
      AND p.customer_id = m.customer_id
     WHERE m.customer_id = $1
       AND m.serial_number = $2
     LIMIT 1`,
    [customerId, serialNumber]
  );

  return result.rows[0] ?? null;
}
export async function getMachineContracts(
  customerId: string,
  machineId: string
) {
  const result = await pool.query(
    `WITH scoped_contracts AS (
      SELECT
        sc.*,
        CASE
          WHEN sc.type = 'amc' AND CURRENT_DATE BETWEEN sc.start_date AND sc.end_date THEN
            (
              sc.start_date + make_interval(
                years => EXTRACT(
                  YEAR FROM age(
                    LEAST(CURRENT_DATE, sc.end_date),
                    sc.start_date
                  )
                )::int
              )
            )::date
          ELSE NULL
        END AS usage_period_start,
        CASE
          WHEN sc.type = 'amc' AND CURRENT_DATE BETWEEN sc.start_date AND sc.end_date THEN
            LEAST(
              (
                sc.start_date + make_interval(
                  years => EXTRACT(
                    YEAR FROM age(
                      LEAST(CURRENT_DATE, sc.end_date),
                      sc.start_date
                    )
                  )::int + 1
                )
              )::date,
              sc.end_date + 1
            )
          ELSE NULL
        END AS usage_period_end_exclusive
      FROM service_contracts sc
      WHERE sc.customer_id = $1
        AND sc.machine_id = $2
    )
    SELECT
      sc.id,
      sc.contract_number,
      sc.type,
      sc.status,

      TO_CHAR(sc.start_date, 'YYYY-MM-DD') AS start_date,
      TO_CHAR(sc.end_date, 'YYYY-MM-DD') AS end_date,

      sc.covered_services,
      sc.annual_visit_limit,
      sc.breakdown_visit_fee AS breakdown_visit_fee_inr,

      TO_CHAR(
        sc.usage_period_start,
        'YYYY-MM-DD'
      ) AS visit_usage_period_start,

      TO_CHAR(
        sc.usage_period_end_exclusive - 1,
        'YYYY-MM-DD'
      ) AS visit_usage_period_end,

      CASE
        WHEN sc.type = 'amc'
          AND sc.annual_visit_limit IS NOT NULL
        THEN COALESCE(visit_usage.completed_visits_used, 0)
        ELSE NULL
      END AS completed_visits_used,

      CASE
        WHEN sc.type = 'amc'
          AND sc.annual_visit_limit IS NOT NULL
        THEN GREATEST(
          sc.annual_visit_limit -
          COALESCE(visit_usage.completed_visits_used, 0),
          0
        )
        ELSE NULL
      END AS remaining_annual_visits

    FROM scoped_contracts sc

    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS completed_visits_used
      FROM service_visits sv
      WHERE sv.customer_id = sc.customer_id
        AND sv.service_contract_id = sc.id
        AND sv.status = 'completed'
        AND sc.usage_period_start IS NOT NULL
        AND sc.usage_period_end_exclusive IS NOT NULL
        AND sv.completed_at >= (
          sc.usage_period_start::timestamp
          AT TIME ZONE 'Asia/Kolkata'
        )
        AND sv.completed_at < (
          sc.usage_period_end_exclusive::timestamp
          AT TIME ZONE 'Asia/Kolkata'
        )
    ) AS visit_usage ON TRUE

    ORDER BY sc.end_date DESC`,
    [customerId, machineId]
  );

  return result.rows;
}

export async function getCustomerTickets(
  customerId: string,
  machineSerialNumber?: string,
  limit?: number
) {
  const result = await pool.query(
    `SELECT
       t.id,
       t.title,
       t.description,
       t.status,
       t.priority,
       t.error_code,
       t.created_at,
       t.resolved_at,
       m.serial_number,
       m.model,
       p.name AS plant_name
     FROM tickets t
     JOIN machines m
       ON m.id = t.machine_id
      AND m.customer_id = t.customer_id
     JOIN plants p
       ON p.id = t.plant_id
      AND p.customer_id = t.customer_id
     WHERE t.customer_id = $1
       AND ($2::text IS NULL OR m.serial_number = $2)
     ORDER BY t.created_at DESC
     LIMIT $3::int`,
    [customerId, machineSerialNumber ?? null, limit ?? null]
  );

  return result.rows;
}


export async function createServiceTicket(
  customerId: string,
  machineSerialNumber: string,
  title: string,
  description: string,
  priority: "low" | "medium" | "high",
  errorCode?: string
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Resolve the machine and its plant using the authenticated customer.
    const machineResult = await client.query(
      `SELECT id, plant_id, serial_number, model
       FROM machines
       WHERE customer_id = $1
         AND serial_number = $2
       FOR SHARE`,
      [customerId, machineSerialNumber]
    );

    if (machineResult.rows.length === 0) {
      throw new Error("Machine not found for this customer.");
    }

    const machine = machineResult.rows[0];

    const result = await client.query(
      `INSERT INTO tickets (
         customer_id,
         plant_id,
         machine_id,
         title,
         description,
         priority,
         error_code
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, title, status, priority, error_code, created_at`,
      [
        customerId,
        machine.plant_id,
        machine.id,
        title,
        description,
        priority,
        errorCode ?? null,
      ]
    );

    await client.query("COMMIT");

    return {
      ...result.rows[0],
      machine_serial_number: machine.serial_number,
      machine_model: machine.model,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}


export async function prepareServiceTicketRequest(
  customerId: string,
  machineSerialNumber: string,
  title: string,
  description: string,
  priority: "low" | "medium" | "high",
  errorCode?: string
) {
  const machine = await getMachineBySerial(customerId, machineSerialNumber);

  if (!machine) {
    throw new Error("Machine not found for this customer.");
  }

  const result = await pool.query(
    `INSERT INTO service_ticket_requests (
       customer_id, machine_serial_number, title,
       description, priority, error_code
     )
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      customerId,
      machineSerialNumber,
      title,
      description,
      priority,
      errorCode ?? null,
    ]
  );

  return {
    request: result.rows[0],
    machine: {
      serialNumber: machine.serial_number,
      model: machine.model,
      plantName: machine.plant_name,
    },
    requiresConfirmation: true,
  };
}

export async function confirmServiceTicketRequest(
  customerId: string,
  requestId: string
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const requestResult = await client.query(
      `SELECT *
       FROM service_ticket_requests
       WHERE id = $1 AND customer_id = $2
       FOR UPDATE`,
      [requestId, customerId]
    );

    if (requestResult.rows.length === 0) {
      throw new Error("Ticket request not found.");
    }

    const request = requestResult.rows[0];

    // Idempotency: return the existing ticket if already confirmed.
    if (request.status === "confirmed") {
      const existing = await client.query(
        `SELECT id, title, status, priority, error_code, created_at
         FROM tickets
         WHERE id = $1 AND customer_id = $2`,
        [request.ticket_id, customerId]
      );

      await client.query("COMMIT");

      return {
        alreadyConfirmed: true,
        ticket: existing.rows[0],
      };
    }

    if (request.status !== "pending") {
      throw new Error("This ticket request is no longer pending.");
    }

    const machineResult = await client.query(
      `SELECT id, plant_id, serial_number, model
       FROM machines
       WHERE customer_id = $1
         AND serial_number = $2
       FOR SHARE`,
      [customerId, request.machine_serial_number]
    );

    if (machineResult.rows.length === 0) {
      throw new Error("Machine no longer exists for this customer.");
    }

    const machine = machineResult.rows[0];

    const ticketResult = await client.query(
      `INSERT INTO tickets (
         customer_id, plant_id, machine_id,
         title, description, priority, error_code
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, title, status, priority, error_code, created_at`,
      [
        customerId,
        machine.plant_id,
        machine.id,
        request.title,
        request.description,
        request.priority,
        request.error_code,
      ]
    );

    const ticket = ticketResult.rows[0];

    await client.query(
      `UPDATE service_ticket_requests
       SET status = 'confirmed',
           ticket_id = $1,
           confirmed_at = NOW()
       WHERE id = $2 AND customer_id = $3`,
      [ticket.id, requestId, customerId]
    );

    await client.query("COMMIT");

    return {
      alreadyConfirmed: false,
      ticket,
      machine: {
        serialNumber: machine.serial_number,
        model: machine.model,
      },
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}


export async function cancelServiceTicketRequest(
  customerId: string,
  requestId: string
) {
  const result = await pool.query(
    `UPDATE service_ticket_requests
     SET status = 'cancelled'
     WHERE id = $1
       AND customer_id = $2
       AND status = 'pending'
     RETURNING id, status`,
    [requestId, customerId]
  );

  if (result.rows.length === 0) {
    throw new Error("Pending ticket request not found.");
  }

  return result.rows[0];
}


export async function getCustomerServiceVisits(
  customerId: string,
  machineSerialNumber?: string
) {
  const result = await pool.query(
    `SELECT
       sv.id,
       sv.engineer_name,
       sv.status,
       sv.scheduled_at,
       sv.completed_at,
       sv.findings,
       sv.resolution,
       m.serial_number,
       m.model,
       t.title AS ticket_title,
       t.status AS ticket_status
     FROM service_visits sv
     JOIN machines m
       ON m.id = sv.machine_id
      AND m.customer_id = sv.customer_id
     JOIN tickets t
       ON t.id = sv.ticket_id
      AND t.customer_id = sv.customer_id
     WHERE sv.customer_id = $1
       AND ($2::text IS NULL OR m.serial_number = $2)
     ORDER BY sv.scheduled_at DESC
     LIMIT 30`,
    [customerId, machineSerialNumber ?? null]
  );

  return result.rows;
}

export async function getCustomerContacts(customerId: string) {
  const result = await pool.query(
    `SELECT
       c.id,
       c.full_name,
       c.email,
       c.phone,
       c.role,
       c.is_authorized,
       c.can_raise_tickets,
       c.can_place_orders,
       p.name AS plant_name
     FROM contacts c
     LEFT JOIN plants p
       ON p.id = c.plant_id
      AND p.customer_id = c.customer_id
     WHERE c.customer_id = $1
     ORDER BY c.full_name`,
    [customerId]
  );

  return result.rows;
}

export async function getMachineCompatibleParts(
  customerId: string,
  machineSerialNumber: string
) {
  const result = await pool.query(
    `SELECT
       sp.id,
       sp.part_number,
       sp.part_name,
       sp.description,
       sp.category,
       sp.unit,
       sp.list_price,
       sp.lead_time_days,
       m.model AS machine_model,
       mpc.fitment_notes
     FROM machines m
     JOIN machine_part_compatibility mpc
       ON mpc.machine_model = m.model
     JOIN spare_parts sp
       ON sp.id = mpc.spare_part_id
     WHERE m.customer_id = $1
       AND m.serial_number = $2
       AND sp.active = TRUE
     ORDER BY sp.part_name`,
    [customerId, machineSerialNumber]
  );

  return result.rows;
}

export async function getPartsInventory(
  customerId: string,
  machineSerialNumber: string
) {
  const result = await pool.query(
    `SELECT
       sp.part_number,
       sp.part_name,
       sl.location_code,
       sl.location_name,
       sl.city,
       sl.state,
       i.quantity_on_hand,
       i.quantity_reserved,
       (i.quantity_on_hand - i.quantity_reserved) AS available_quantity,
       i.reorder_level,
       i.last_counted_at
     FROM machines m
     JOIN machine_part_compatibility mpc
       ON mpc.machine_model = m.model
     JOIN spare_parts sp
       ON sp.id = mpc.spare_part_id
     JOIN inventory i
       ON i.spare_part_id = sp.id
     JOIN service_locations sl
       ON sl.id = i.service_location_id
     WHERE m.customer_id = $1
       AND m.serial_number = $2
       AND sp.active = TRUE
     ORDER BY sp.part_name, sl.city`,
    [customerId, machineSerialNumber]
  );

  return result.rows;
}

export async function getCustomerPartsOrders(
  customerId: string,
  machineSerialNumber?: string
) {
  const result = await pool.query(
    `SELECT
       po.id,
       po.order_number,
       po.status,
       po.ordered_at,
       po.expected_delivery_at,
       po.dispatched_at,
       po.delivered_at,
       po.shipping_carrier,
       po.tracking_number,
       po.notes,
       m.serial_number,
       m.model,
       p.name AS plant_name,
       c.full_name AS ordered_by,
       COALESCE(
         json_agg(
           json_build_object(
             'partNumber', sp.part_number,
             'partName', sp.part_name,
             'quantity', poi.quantity,
             'unitPrice', poi.unit_price,
             'lineStatus', poi.line_status
           )
         ) FILTER (WHERE poi.id IS NOT NULL),
         '[]'::json
       ) AS items
     FROM parts_orders po
     JOIN machines m
       ON m.id = po.machine_id
      AND m.customer_id = po.customer_id
     JOIN plants p
       ON p.id = po.plant_id
      AND p.customer_id = po.customer_id
     LEFT JOIN contacts c
       ON c.id = po.contact_id
      AND c.customer_id = po.customer_id
     LEFT JOIN parts_order_items poi
       ON poi.order_id = po.id
     LEFT JOIN spare_parts sp
       ON sp.id = poi.spare_part_id
     WHERE po.customer_id = $1
       AND ($2::text IS NULL OR m.serial_number = $2)
     GROUP BY po.id, m.serial_number, m.model, p.name, c.full_name
     ORDER BY po.ordered_at DESC
     LIMIT 30`,
    [customerId, machineSerialNumber ?? null]
  );

  return result.rows;
}

export async function getCustomerSupportInteractions(
  customerId: string,
  machineSerialNumber?: string
) {
  const result = await pool.query(
    `SELECT
       si.id,
       si.channel,
       si.subject,
       si.body,
       si.occurred_at,
       si.source_reference,
       si.raw_format,
       si.metadata,
       c.full_name AS contact_name,
       m.serial_number,
       m.model,
       t.title AS ticket_title
     FROM support_interactions si
     LEFT JOIN contacts c
       ON c.id = si.contact_id
      AND c.customer_id = si.customer_id
     LEFT JOIN machines m
       ON m.id = si.machine_id
      AND m.customer_id = si.customer_id
     LEFT JOIN tickets t
       ON t.id = si.ticket_id
      AND t.customer_id = si.customer_id
     WHERE si.customer_id = $1
       AND ($2::text IS NULL OR m.serial_number = $2)
     ORDER BY si.occurred_at DESC
     LIMIT 30`,
    [customerId, machineSerialNumber ?? null]
  );

  return result.rows;
}

