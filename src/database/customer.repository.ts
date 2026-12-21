import { pool } from "./db.js";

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
    `SELECT id, contract_number, type, status,
            start_date, end_date, covered_services
     FROM service_contracts
     WHERE customer_id = $1
       AND machine_id = $2
     ORDER BY end_date DESC`,
    [customerId, machineId]
  );

  return result.rows;
}

export async function getCustomerTickets(customerId: string) {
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
     ORDER BY t.created_at DESC`,
    [customerId]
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
