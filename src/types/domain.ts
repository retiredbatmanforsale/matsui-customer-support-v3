
// ---------- 1. Reusable types ----------

export type CustomerStatus = "active" | "inactive";

export type MachineStatus =
  | "active"
  | "inactive"
  | "under_maintenance"
  | "decommissioned";

export type ContractType = "amc" | "warranty";

export type ContractStatus =
  | "active"
  | "expired"
  | "suspended";

export type TicketStatus =
  | "open"
  | "in_progress"
  | "waiting_for_parts"
  | "resolved"
  | "closed";

export type TicketPriority = "low" | "medium" | "high" | "critical";

export type VisitStatus =
  | "scheduled"
  | "completed"
  | "cancelled";

// ---------- 2. Customer ----------

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: CustomerStatus;
  createdAt: string;
}

// ---------- 3. Plant ----------

export interface Plant {
  id: string;
  customerId: string;
  name: string;
  address: string;
  city: string;
  state: string;
  country: string;
}

// ---------- 4. Machine ----------

export interface Machine {
  id: string;
  customerId: string;
  plantId: string;
  serialNumber: string;
  model: string;
  manufacturer: string;
  installationDate: string;
  status: MachineStatus;
}

// ---------- 5. Service contract ----------

export interface ServiceContract {
  id: string;
  customerId: string;
  machineId: string;
  contractNumber: string;
  type: ContractType;
  status: ContractStatus;
  startDate: string;
  endDate: string;
  coveredServices: string[];
}

// ---------- 6. Ticket ----------

export interface Ticket {
  id: string;
  customerId: string;
  machineId: string;
  plantId: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  errorCode?: string;
  createdAt: string;
  resolvedAt?: string;
}

// ---------- 7. Service visit ----------

export interface ServiceVisit {
  id: string;
  customerId: string;
  machineId: string;
  ticketId: string;
  engineerName: string;
  status: VisitStatus;
  scheduledAt: string;
  completedAt?: string;
  findings?: string;
  resolution?: string;
}
