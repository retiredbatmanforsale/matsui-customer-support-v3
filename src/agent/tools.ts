import {
  getCustomerMachines,
  getMachineBySerial,
  getMachineContracts,
  getCustomerTickets,
  prepareServiceTicketRequest,
  getCustomerServiceVisits,
  getCustomerContacts,
  getMachineCompatibleParts,
  getPartsInventory,
  getCustomerPartsOrders,
  getCustomerSupportInteractions,
} from "../database/customer.repository.js";

import {
  searchTechnicalDocsHybrid,
  searchHistoricalDocsHybrid,
} from "../retrieval/retrieval.js";
import { setPendingTicketRequest } from "../database/conversation.repository.js";
import { prepareSupportHandoffDraft } from "./support-handoff.service.js";
import type { ChannelName } from "../channels/channel.types.js";

export async function executeTool(
  name: string,
  args: Record<string, string>,
  customerId: string,
  conversationId: string,
  options: { canRaiseTickets?: boolean; contactId?: string | null; channel?: ChannelName } = {}
) {
  switch (name) {
    case "get_customer_machines":
      return getCustomerMachines(customerId);

    case "get_machine_by_serial":
      return getMachineBySerial(customerId, args.serialNumber);

    case "get_machine_contracts":
      return getMachineContracts(customerId, args.machineId);

    case "get_customer_tickets":
      return getCustomerTickets(
        customerId,
        args.machineSerialNumber || undefined
      );

    case "get_customer_service_visits":
      return getCustomerServiceVisits(
        customerId,
        args.machineSerialNumber || undefined
      );

    case "get_customer_contacts":
      return getCustomerContacts(customerId);

    case "get_machine_compatible_parts":
      return getMachineCompatibleParts(
        customerId,
        args.machineSerialNumber
      );

    case "get_parts_inventory":
      return getPartsInventory(
        customerId,
        args.machineSerialNumber
      );

    case "get_customer_parts_orders":
      return getCustomerPartsOrders(
        customerId,
        args.machineSerialNumber || undefined
      );

    case "get_customer_support_interactions":
      return getCustomerSupportInteractions(
        customerId,
        args.machineSerialNumber || undefined
      );

    case "get_customer_historical_context": {
      const question = args.question?.trim();
      const machineSerialNumber = args.machineSerialNumber?.trim() || undefined;

      if (!question) {
        throw new Error("A historical question is required.");
      }

      // Verify a supplied serial against this authenticated customer's records
      // before running any machine-specific historical or document query.
      const machine = machineSerialNumber
        ? await getMachineBySerial(customerId, machineSerialNumber)
        : null;

      if (machineSerialNumber && !machine) {
        return {
          found: false,
          message:
            "Machine not found for this customer. No machine-specific historical search was performed.",
          tickets: [],
          serviceVisits: [],
          supportInteractions: [],
          documents: [],
        };
      }

      // These independent data sources run concurrently. The document search
      // receives only the model returned by the customer-scoped machine lookup.
      const [
        tickets,
        serviceVisits,
        supportInteractions,
        documents,
      ] = await Promise.all([
        getCustomerTickets(customerId, machineSerialNumber, 30),
        getCustomerServiceVisits(customerId, machineSerialNumber),
        getCustomerSupportInteractions(customerId, machineSerialNumber),
        searchHistoricalDocsHybrid(
          question,
          customerId,
          machine?.model,
          5
        ),
      ]);

      return {
        found: true,
        machine: machine
          ? {
              serialNumber: machine.serial_number,
              model: machine.model,
              plantName: machine.plant_name,
              status: machine.status,
            }
          : null,
        tickets,
        serviceVisits,
        supportInteractions,
        documents,
      };
    }

    case "search_machine_technical_docs": {
      const { serialNumber, question } = args;

      // Verify serial number against the authenticated customer's records.
      const machine = await getMachineBySerial(customerId, serialNumber);

      if (!machine) {
        return {
          found: false,
          message:
            "Machine not found for this customer. No technical search was performed.",
        };
      }

      // Only use the model returned by the database.
      const documents = await searchTechnicalDocsHybrid(
        question,
        customerId,
        machine.model,
        5
      );

      return {
        found: true,
        machine: {
          serialNumber: machine.serial_number,
          model: machine.model,
          plantName: machine.plant_name,
          status: machine.status,
        },
        documents,
      };
    }

    case "search_technical_docs": {
      const {
        question,
        machineModel,
      } = args as {
        question: string;
        machineModel?: string;
      };

      // A model supplied by the LLM is not trusted by itself. Confirm that
      // it exists in this authenticated customer's registered fleet.
      if (machineModel) {
        const customerMachines = await getCustomerMachines(customerId);
        const verifiedMachine = customerMachines.some(
          (machine) =>
            String(machine.model).trim().toUpperCase() ===
            machineModel.trim().toUpperCase()
        );

        if (!verifiedMachine) {
          return {
            found: false,
            message:
              "The requested machine model is not registered for this customer. No model-specific technical search was performed.",
            documents: [],
          };
        }
      }

      return searchTechnicalDocsHybrid(
        question,
        customerId,
        machineModel,
        5
      );
    }

    case "prepare_support_handoff": {
      const result = await prepareSupportHandoffDraft(
        {
          customerId,
          conversationId,
          contactId: options.contactId ?? null,
          channel: options.channel ?? "web",
        },
        args as unknown as Record<string, unknown>
      );
      return {
        ...result,
        requiresCustomerConfirmation: true,
        note: "This is a support handoff draft only. It does not create or approve a service ticket, notify a live employee, schedule a visit, or promise availability or commercial terms.",
      };
    }

    case "prepare_service_ticket": {
      if (options.canRaiseTickets === false) {
        throw new Error(
          "This verified contact is not authorized to raise service tickets. Do not prepare a ticket request."
        );
      }

      if (process.env.PHASE2_READ_ONLY_EVAL === "true") {
        throw new Error(
          "Ticket creation is disabled during read-only baseline evaluation."
        );
      }

      const result = await prepareServiceTicketRequest(
        customerId,
        args.machineSerialNumber,
        args.title,
        args.description,
        args.priority as "low" | "medium" | "high",
        args.errorCode
      );

      await setPendingTicketRequest(
        conversationId,
        customerId,
        result.request.id
      );

      return result;
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
