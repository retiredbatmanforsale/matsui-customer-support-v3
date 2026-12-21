
import {
  getCustomerMachines,
  getMachineBySerial,
  getMachineContracts,
  getCustomerTickets,
  prepareServiceTicketRequest,
} from "../database/customer.repository.js";

import { searchTechnicalDocsHybrid } from "../retrieval/retrieval.js";
import { setPendingTicketRequest } from "../database/conversation.repository.js";

export async function executeTool(
  name: string,
  args: Record<string, string>,
  customerId: string,
  conversationId: string
) {
  switch (name) {
    case "get_customer_machines":
      return getCustomerMachines(customerId);

    case "get_machine_by_serial":
      return getMachineBySerial(customerId, args.serialNumber);

    case "get_machine_contracts":
      return getMachineContracts(customerId, args.machineId);

    case "get_customer_tickets":
      return getCustomerTickets(customerId);

    case "search_technical_docs": {
      const {
        question,
        machineModel,
        documentType,
      } = args as {
        question: string;
        machineModel?: string;
        documentType?: string;
      };

      return searchTechnicalDocsHybrid(
        question,
        customerId,
        machineModel,
        5,
        documentType
      );
    }

    case "prepare_service_ticket": {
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
