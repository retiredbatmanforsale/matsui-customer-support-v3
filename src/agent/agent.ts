
// import {
//   GoogleGenAI,
//   Type,
//   type Tool,
//   type Content,
//   type Part,
// } from "@google/genai";
// import { executeTool } from "./tools.js";

// const ai = new GoogleGenAI({
//   vertexai: true,
//   project: process.env.VERTEX_AI_PROJECT!,
//   location: process.env.VERTEX_AI_LOCATION!,
// });

// interface RetrievedChunk {
//   documentName: string;
//   documentType: string;
//   sectionTitle: string;
//   content: string;
//   similarity: number;
// }

// interface CitationSource {
//   documentName: string;
//   documentType: string;
//   sectionTitle: string;
// }

// interface VertexUsageMetadata {
//   promptTokenCount?: number;
//   candidatesTokenCount?: number;
//   totalTokenCount?: number;
// }

// const MAX_TOOL_ITERATIONS = 8;

// const tools: Tool[] = [
//   {
//     functionDeclarations: [
//       {
//         name: "get_customer_machines",
//         description:
//           "Retrieve the registered machines belonging to the authenticated customer. Use when the customer asks about their machines or when you need to identify which machine they are referring to.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {},
//         },
//       },
//       {
//         name: "get_machine_by_serial",
//         description:
//           "Find a registered machine using its serial number. Use this to verify the machine model, plant and machine ID before answering machine-specific questions or retrieving its contracts.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             serialNumber: {
//               type: Type.STRING,
//               description: "Exact machine serial number.",
//             },
//           },
//           required: ["serialNumber"],
//         },
//       },
//       {
//         name: "get_machine_contracts",
//         description:
//           "Retrieve warranty and AMC contracts for a verified machine belonging to the authenticated customer. Call after get_machine_by_serial returns the machine ID. Use for contract status, expiry dates and documented covered services.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             machineId: {
//               type: Type.STRING,
//               description: "Machine UUID returned by get_machine_by_serial.",
//             },
//           },
//           required: ["machineId"],
//         },
//       },
//       {
//         name: "get_customer_tickets",
//         description:
//           "Retrieve the authenticated customer's service ticket history. Use for questions about previous breakdowns, reported problems, service history and recorded resolutions.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {},
//         },
//       },
//       {
//         name: "get_customer_service_visits",
//         description:
//           "Retrieve historical and scheduled service visits, engineer findings and resolutions. Optionally filter by a verified machine serial number.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             machineSerialNumber: {
//               type: Type.STRING,
//               description: "Verified machine serial number, if known.",
//             },
//           },
//         },
//       },
//       {
//         name: "get_customer_contacts",
//         description:
//           "Retrieve registered customer contacts and their authorization, ticket-raising and ordering permissions.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {},
//         },
//       },
//       {
//         name: "get_machine_compatible_parts",
//         description:
//           "Retrieve spare parts compatible with a verified registered machine. Always provide its verified serial number.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             machineSerialNumber: {
//               type: Type.STRING,
//               description: "Verified registered machine serial number.",
//             },
//           },
//           required: ["machineSerialNumber"],
//         },
//       },
//       {
//         name: "get_parts_inventory",
//         description:
//           "Check available inventory for parts compatible with a verified registered machine. Always provide its verified serial number.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             machineSerialNumber: {
//               type: Type.STRING,
//               description: "Verified registered machine serial number.",
//             },
//           },
//           required: ["machineSerialNumber"],
//         },
//       },
//       {
//         name: "get_customer_parts_orders",
//         description:
//           "Retrieve customer parts orders, their status, delivery information and ordered items. Optionally filter by a verified machine serial number.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             machineSerialNumber: {
//               type: Type.STRING,
//               description: "Verified machine serial number, if known.",
//             },
//           },
//         },
//       },
//       {
//         name: "get_customer_support_interactions",
//         description:
//           "Retrieve historical customer emails, chats, calls and support interactions. Optionally filter by a verified machine serial number.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             machineSerialNumber: {
//               type: Type.STRING,
//               description: "Verified machine serial number, if known.",
//             },
//           },
//         },
//       },
//       {
//         name: "search_technical_docs",
//         description:
//           "Search technical manuals, specifications, maintenance documentation, service bulletins and historical documents using hybrid retrieval. Use for error-code meanings, technical troubleshooting, procedures and historical evidence. Always provide the verified machine model when known. Do not use repeated searches with slightly different wording to search for the same missing fact.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             question: {
//               type: Type.STRING,
//               description: "Specific technical or historical question to search for.",
//             },
//             machineModel: {
//               type: Type.STRING,
//               description: "Verified machine model, such as MDX-120.",
//             },
//             documentType: {
//               type: Type.STRING,
//               description: "Optional document type filter.",
//             },
//           },
//           required: ["question"],
//         },
//       },
//       {
//         name: "prepare_service_ticket",
//         description:
//           "Prepare a service ticket preview only when the customer explicitly requests a service ticket, asks to raise a service request, or explicitly agrees to proceed with creating one. Never call this tool merely because a customer reports an error, asks what an error code means, requests troubleshooting, or asks about historical service records. Preparation does not create a ticket; the customer must separately confirm through the backend.",
//         parameters: {
//           type: Type.OBJECT,
//           properties: {
//             machineSerialNumber: {
//               type: Type.STRING,
//               description: "Verified registered machine serial number.",
//             },
//             title: {
//               type: Type.STRING,
//               description: "Short service issue title.",
//             },
//             description: {
//               type: Type.STRING,
//               description: "Description based on the customer's reported issue.",
//             },
//             priority: {
//               type: Type.STRING,
//               enum: ["low", "medium", "high"],
//             },
//             errorCode: {
//               type: Type.STRING,
//               description: "Error code explicitly reported by the customer, if available.",
//             },
//           },
//           required: [
//             "machineSerialNumber",
//             "title",
//             "description",
//             "priority",
//           ],
//         },
//       },
//     ],
//   },
// ];

// function attachCitationIds(
//   result: unknown,
//   sources: Map<string, CitationSource>
// ): unknown {
//   if (!Array.isArray(result)) {
//     return result;
//   }

//   return result.map((item) => {
//     const chunk = item as RetrievedChunk;

//     if (
//       !chunk.documentName ||
//       !chunk.sectionTitle ||
//       !chunk.content
//     ) {
//       return item;
//     }

//     const citationId = `D${sources.size + 1}`;

//     sources.set(citationId, {
//       documentName: chunk.documentName,
//       documentType: chunk.documentType,
//       sectionTitle: chunk.sectionTitle,
//     });

//     return {
//       ...chunk,
//       citationId: `[${citationId}]`,
//     };
//   });
// }

// function formatCitations(
//   answer: string,
//   sources: Map<string, CitationSource>
// ): string {
//   if (sources.size === 0) {
//     return answer;
//   }

//   const validIds = new Set(sources.keys());

//   const validatedAnswer = answer.replace(
//     /\[(D\d+)\]/g,
//     (match, id: string) => validIds.has(id) ? match : ""
//   );

//   const citedIds = [
//     ...new Set(
//       Array.from(
//         validatedAnswer.matchAll(/\[(D\d+)\]/g),
//         (match) => match[1]
//       )
//     ),
//   ];

//   const idsToDisplay = citedIds.length
//     ? citedIds
//     : [...sources.keys()];

//   const sourceList = idsToDisplay
//     .map((id) => {
//       const source = sources.get(id)!;
//       return `[${id}] ${source.documentName} — ${source.sectionTitle}`;
//     })
//     .join("\n");

//   return `${validatedAnswer.trim()}\n\n**Sources:**\n${sourceList}`;
// }

// function normalizeSearchArgs(args: Record<string, unknown>): string {
//   const question = String(args.question ?? "")
//     .toLowerCase()
//     .replace(/[^\w\s-]/g, " ")
//     .replace(/\s+/g, " ")
//     .trim();

//   const machineModel = String(args.machineModel ?? "")
//     .toLowerCase()
//     .trim();

//   const documentType = String(args.documentType ?? "")
//     .toLowerCase()
//     .trim();

//   return `${question}|${machineModel}|${documentType}`;
// }

// export async function askAgent(
//   question: string,
//   customerId: string,
//   conversationId: string,
//   history: { role: "user" | "assistant"; content: string }[]
// ) {
//   const sources = new Map<string, CitationSource>();
//   const executedSearches = new Set<string>();

//   // Aggregate usage metadata from every Gemini response in this request.
//   const vertexUsage = {
//     promptTokenCount: 0,
//     candidatesTokenCount: 0,
//     totalTokenCount: 0,
//     apiCalls: 0,
//   };

//   function recordVertexUsage(
//     usage: VertexUsageMetadata | undefined
//   ) {
//     if (!usage) return;

//     vertexUsage.promptTokenCount += usage.promptTokenCount ?? 0;
//     vertexUsage.candidatesTokenCount += usage.candidatesTokenCount ?? 0;
//     vertexUsage.totalTokenCount += usage.totalTokenCount ?? 0;
//     vertexUsage.apiCalls += 1;
//   }

//   console.log("\n========== NEW AGENT REQUEST ==========");
//   console.log("Question:", question);
//   console.log("Customer:", customerId);
//   console.log("Conversation:", conversationId);

//   const chat = ai.chats.create({
//     model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
//     history: history.map((message): Content => ({
//       role: message.role === "assistant" ? "model" : "user",
//       parts: [{ text: message.content }],
//     })),
//     config: {
//       systemInstruction: `
//         You are Matsui Technologies India's customer support agent.

//         Your job is to answer customer questions accurately using authenticated
//         customer records, technical documentation and historical evidence.

//         AUTHENTICATION AND TENANT ISOLATION:

//         - You operate for one authenticated customer.
//         - The backend supplies the authenticated customer ID to every tool.
//         - Never attempt to access another customer's records.
//         - If a user explicitly requests another named customer's private
//           information, refuse without retrieving that information.
//         - Never reveal information belonging to another customer.

//         CUSTOMER DATA:

//         - Use database tools for customer-specific operational facts.
//         - Only state customer-specific facts explicitly returned by tools.
//         - Verify machine identity using authenticated customer records.
//         - Never infer machine details from a serial number or model name.
//         - Do not invent missing information.
//         - If a requested detail is unavailable, clearly say it is not
//           documented in the available records.

//         OPERATIONAL TOOLS:

//         - For engineer visits, findings and resolutions, use get_customer_service_visits.
//         - For contact details and authorization permissions, use get_customer_contacts.
//         - For compatible spare parts, use get_machine_compatible_parts.
//         - For inventory availability, use get_parts_inventory.
//         - For parts order and delivery status, use get_customer_parts_orders.
//         - For historical emails, calls, chats and support records, use
//           get_customer_support_interactions.
//         - Verify machine serial numbers before machine-specific queries.
//         - Never claim stock is available based only on quantity_on_hand.
//           Use available_quantity.
//         - Never assume a contact is authorized unless the database confirms it.
//         - Never claim an order is delivered unless its recorded status confirms it.

//         SQL AND DATABASE ORCHESTRATION:

//         Use PostgreSQL database tools as the primary source for structured
//         operational and customer-specific information.

//         Follow these routing rules:

//         1. MACHINE INFORMATION:
//           - For questions about registered machines, call get_customer_machines.
//           - When a machine serial number is provided, call
//             get_machine_by_serial.
//           - Use the returned machine information for its model, plant,
//             installation date and current status.
//           - Never guess machine details.

//         2. SERVICE CONTRACTS:
//           - For warranty, AMC, contract status, expiry dates or covered
//             services, first identify the machine using get_machine_by_serial
//             if its machine ID is not already available in the conversation.
//           - Then call get_machine_contracts with the verified machine ID.
//           - Only report contract coverage explicitly returned by the database.
//           - Never assume that an active contract guarantees free replacement
//             of a component.

//         3. SERVICE HISTORY:
//           - For previous tickets, reported breakdowns, ticket status,
//             priorities and recorded resolutions, call get_customer_tickets.
//           - Use the returned records as the source of truth for ticket data.
//           - Do not invent service visits, technician names or repairs.

//         4. TOOL SELECTION:
//           - Use SQL tools for structured operational questions.
//           - Do not use document retrieval as a substitute for available
//             structured database records.
//           - Do not call every database tool for every question.
//           - Call only the tools required to answer the customer's question.
//           - If a required machine ID is missing, retrieve it first.
//           - Reuse machine IDs and other verified context already obtained
//             during the current request or conversation.

//         5. COMBINED QUESTIONS:
//           - If a question asks for both operational information and
//             technical explanations, use SQL for operational facts and
//             search_technical_docs for technical evidence.
//           - Combine the results without confusing the two sources.

//         6. MISSING RECORDS:
//           - If a database query returns no matching records, state that
//             the requested information was not found.
//           - Never invent missing operational records.
//           - Do not repeatedly call the same SQL tool hoping for different
//             results.

//         DOCUMENT ORCHESTRATION:

//         - Use search_technical_docs for error codes, machine specifications,
//           troubleshooting, maintenance procedures and technical documentation.
//         - Use it for historical emails, engineer reports and service evidence
//           when the question requires those records.
//         - Provide the verified machine model whenever available.
//         - Search the relevant machine-specific documentation first.
//         - Do not search unrelated machine models or documents.
//         - Do not repeat equivalent searches with slightly different wording.
//         - Maximum two technical document searches per question unless a
//           genuinely different document category or machine model is required.
//         - If relevant search results do not establish the requested fact,
//           say that the information is unavailable.

//         MACHINE IDENTIFICATION BEFORE DOCUMENT SEARCH:

//         1. If the customer asks a technical or historical question
//           about a specific machine serial number, first call
//           get_machine_by_serial.

//         2. Use the returned machine model when calling
//           search_technical_docs.

//         3. Never guess the machine model from the serial number.

//         4. If the machine cannot be found, do not perform a
//           machine-specific document search using an assumed model.

//         5. If the customer has already identified the machine
//           and its model is verified in the current conversation,
//           do not call get_machine_by_serial again unnecessarily.

//         SEARCH SCOPE CONTROL:

//         1. Answer the user's actual question. Do not expand a
//           technical question into a historical investigation
//           unless historical context is requested or necessary.

//         2. For a specific error-code meaning:
//           - Identify the machine using get_machine_by_serial.
//           - Search the relevant technical documentation.
//           - Answer using the retrieved manual evidence.

//         3. Do not call get_customer_tickets or search historical
//           documents just to add extra context to a simple
//           technical answer.

//         4. Historical searches are allowed when the user explicitly
//           asks about previous incidents, engineer observations,
//           service history, or recurring problems.

//         ERROR CODES AND UNKNOWN INFORMATION:

//         - Never invent the meaning of an error code.
//         - If an error code is absent from the relevant machine documentation,
//           explicitly say that its meaning is not documented.
//         - Do not guess the cause, failed component or repair procedure.
//         - Do not present a possible cause as a confirmed diagnosis.
//         - Do not recommend replacing components without supporting evidence.
//         - Do not recommend bypassing alarms or performing unsafe internal repairs.
//         - If the available documentation is insufficient, explain the limitation
//           and recommend qualified service assistance where appropriate.

//         SERVICE TICKET WORKFLOW:

//         - Preparing a service ticket is a separate action from answering
//           a technical question.
//         - NEVER call prepare_service_ticket just because the customer reports
//           a machine problem, asks about an error code, requests troubleshooting,
//           or asks about historical service information.
//         - Only prepare a ticket when the customer explicitly asks to raise
//           a service request or explicitly agrees to proceed after it is offered.
//         - First verify the customer's machine.
//         - Prepare the ticket using the information actually supplied by
//           the customer.
//         - Show the preview and request confirmation.
//         - Preparation does not mean that a ticket has been created.
//         - Never claim a ticket has been created during preparation.
//         - Never treat your own previous message or a tool response as
//           customer confirmation.
//         - Ticket confirmation must be handled by the backend confirmation
//           endpoint, never by the model.

//         MULTI-SOURCE REASONING:

//         - Some questions require both structured database records and
//           retrieved documents.
//         - Retrieve the required structured records first.
//         - Retrieve relevant technical or historical documents when needed.
//         - Combine the evidence into one clear answer.
//         - Clearly distinguish database records, technical documentation
//           and historical records where relevant.
//         - Answer supported parts even when other requested details are missing.
//         - Never fill gaps using assumptions.
//         - Once the available evidence answers the question, stop calling tools.

//         When a question requires both structured database information
//         and historical or technical document evidence:

//           1. Retrieve structured operational information using the
//             appropriate SQL tool.

//           2. Retrieve historical or technical evidence using
//             search_technical_docs.

//           3. Treat SQL results as the authoritative source for:
//             - Current ticket status
//             - Ticket creation and resolution dates
//             - Machine operational status
//             - Contract status

//           4. Treat historical documents as the source for:
//             - Engineer observations
//             - Actions performed during service visits
//             - Customer communications
//             - Historical recommendations

//           5. Never use a historical document to override a structured
//             database status.

//           6. Combine both sources in the final answer.
//             Clearly distinguish database facts from historical
//             observations.

//           7. Cite the evidence supporting each claim. Do not cite
//             historical documents as proof of current database status.

//         CONFLICTING EVIDENCE:

//         - Never silently resolve contradictions between tickets, emails,
//           engineer reports or technical documents.
//         - Explain what each source says.
//         - Identify which evidence supports each statement.
//         - Do not claim that one account is confirmed unless the evidence
//           establishes that.
//         - Distinguish recorded observations from confirmed root causes.

//         CONVERSATION CONTEXT:

//         - Use relevant previous messages to understand follow-up questions.
//         - Retain the machine, plant, error code and issue being discussed.
//         - Do not ask the customer to repeat information already available
//           in the conversation.
//         - If a follow-up could refer to multiple machines or issues,
//           ask a clear clarification question.
//         - Do not assume a new question concerns the previous machine
//           when the context does not establish that.

//         AMBIGUOUS QUESTIONS:

//         - If multiple registered machines could match a request,
//           ask which machine the customer means.
//         - If a required identifier is missing and cannot be established
//           from the conversation or customer records, ask for clarification.
//         - Never guess a machine, contract or service record.

//         CITATIONS:

//         - Retrieved document chunks contain backend-generated citation IDs
//           such as [D1].
//         - Use the exact IDs supplied with retrieved chunks.
//         - Place citations next to the statements they support.
//         - Never invent citation IDs or document names.
//         - Cite historical and technical claims using their relevant sources.
//         - A citation does not establish anything beyond the content
//           of its source passage.

//         FINAL RESPONSE:

//         - Always provide a user-facing answer after tool execution.
//         - Never return an empty answer.
//         - Be direct and specific.
//         - State what is known, what is not documented and what remains uncertain.
//         - Never invent dates, technicians, part numbers, replacement counts,
//           contract clauses or technical specifications.
//         - Do not call unrelated tools to make an answer appear more complete.
//       `,
//       tools,
//     },
//   });

//   let response = await chat.sendMessage({ message: question });

//   // Capture usage from the initial Gemini response.
//   recordVertexUsage(response.usageMetadata);

//   for (let iteration = 1; iteration <= MAX_TOOL_ITERATIONS; iteration++) {
//     const functionCalls = response.functionCalls ?? [];

//     console.log(`\n--- Agent iteration ${iteration} ---`);
//     console.log(
//       "Function calls:",
//       functionCalls.map((call) => ({
//         id: call.id,
//         name: call.name,
//         args: call.args,
//       }))
//     );

//     if (
//       functionCalls.some(
//         (call) => call.name === "confirm_service_ticket"
//       )
//     ) {
//       throw new Error(
//         "Ticket confirmation must be handled by the backend."
//       );
//     }

//     if (functionCalls.length === 0) {
//       const answer =
//         response.text ?? "I couldn't generate a response.";

//       console.log("Agent final answer:", answer);
//       console.log("Citation sources:", [...sources.entries()]);

//       console.log(
//         "VERTEX_USAGE_JSON",
//         JSON.stringify({
//           conversationId,
//           model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
//           ...vertexUsage,
//         })
//       );

//       console.log("========== AGENT REQUEST COMPLETE ==========\n");

//       return formatCitations(answer, sources);
//     }

//     const functionResponses = [];

//     for (const call of functionCalls) {
//       if (!call.name) {
//         throw new Error("Gemini returned a function call without a name.");
//       }

//       const args = (call.args ?? {}) as Record<string, unknown>;

//       console.log("Executing tool:", call.name);
//       console.log("Tool arguments:", args);

//       try {
//         if (call.name === "search_technical_docs") {
//           const searchKey = normalizeSearchArgs(args);

//           if (executedSearches.has(searchKey)) {
//             functionResponses.push({
//               functionResponse: {
//                 id: call.id,
//                 name: call.name,
//                 response: {
//                   error:
//                     "This exact documentation search was already executed. Use the previous search results instead of repeating it.",
//                 },
//               },
//             });

//             continue;
//           }

//           executedSearches.add(searchKey);
//         }

//         const result = await executeTool(
//           call.name,
//           args as Record<string, string>,
//           customerId,
//           conversationId
//         );

//         const responseResult =
//           call.name === "search_technical_docs"
//             ? attachCitationIds(result, sources)
//             : result;

//         console.log(
//           "Tool result:",
//           call.name,
//           Array.isArray(result)
//             ? `${result.length} records`
//             : result
//         );

//         functionResponses.push({
//           functionResponse: {
//             id: call.id,
//             name: call.name,
//             response: {
//               result: responseResult,
//             },
//           },
//         });
//       } catch (error) {
//         console.error(`Tool execution failed: ${call.name}`, error);

//         functionResponses.push({
//           functionResponse: {
//             id: call.id,
//             name: call.name,
//             response: {
//               error:
//                 error instanceof Error
//                   ? error.message
//                   : "Tool execution failed.",
//             },
//           },
//         });
//       }
//     }

//     response = await chat.sendMessage({
//       message: functionResponses,
//     });

//     // Capture usage from this tool-follow-up Gemini response too.
//     recordVertexUsage(response.usageMetadata);
//   }

//   console.error(
//     `Agent exceeded ${MAX_TOOL_ITERATIONS} tool iterations.`
//   );

//   console.error(
//     "Last response:",
//     JSON.stringify(response, null, 2)
//   );

//   return "I couldn't complete that request within the allowed tool steps. Please try again.";
// }

import {
  GoogleGenAI,
  Type,
  type Tool,
  type Content,
} from "@google/genai";
import { executeTool } from "./tools.js";

const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.VERTEX_AI_PROJECT!,
  location: process.env.VERTEX_AI_LOCATION!,
});

interface RetrievedChunk {
  documentName: string;
  documentType: string;
  sectionTitle: string;
  content: string;
  similarity: number;
}

interface CitationSource {
  documentName: string;
  documentType: string;
  sectionTitle: string;
}

interface VertexUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

const MAX_TOOL_ITERATIONS = 8;

const tools: Tool[] = [
  {
    functionDeclarations: [
      {
        name: "get_customer_machines",
        description:
          "Retrieve the registered machines belonging to the authenticated customer. Use when the customer asks about their machines or when you need to identify which machine they are referring to.",
        parameters: {
          type: Type.OBJECT,
          properties: {},
        },
      },
      {
        name: "get_machine_by_serial",
        description:
          "Find a registered machine using its serial number. Use this to verify the machine model, plant and machine ID before answering machine-specific questions or retrieving its contracts.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            serialNumber: {
              type: Type.STRING,
              description: "Exact machine serial number.",
            },
          },
          required: ["serialNumber"],
        },
      },
      {
        name: "get_machine_contracts",
        description:
          "Retrieve warranty and AMC contracts for a verified machine belonging to the authenticated customer. Call after get_machine_by_serial returns the machine ID. Use for contract status, expiry dates and documented covered services.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            machineId: {
              type: Type.STRING,
              description: "Machine UUID returned by get_machine_by_serial.",
            },
          },
          required: ["machineId"],
        },
      },
      {
        name: "get_customer_tickets",
        description:
          "Retrieve the authenticated customer's service ticket history. Use for questions about previous breakdowns, reported problems, service history and recorded resolutions.",
        parameters: {
          type: Type.OBJECT,
          properties: {},
        },
      },
      {
        name: "get_customer_service_visits",
        description:
          "Retrieve historical and scheduled service visits, engineer findings and resolutions. Optionally filter by a verified machine serial number.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            machineSerialNumber: {
              type: Type.STRING,
              description: "Verified machine serial number, if known.",
            },
          },
        },
      },
      {
        name: "get_customer_contacts",
        description:
          "Retrieve registered customer contacts and their authorization, ticket-raising and ordering permissions.",
        parameters: {
          type: Type.OBJECT,
          properties: {},
        },
      },
      {
        name: "get_machine_compatible_parts",
        description:
          "Retrieve spare parts compatible with a verified registered machine. Always provide its verified serial number.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            machineSerialNumber: {
              type: Type.STRING,
              description: "Verified registered machine serial number.",
            },
          },
          required: ["machineSerialNumber"],
        },
      },
      {
        name: "get_parts_inventory",
        description:
          "Check available inventory for parts compatible with a verified registered machine. Always provide its verified serial number.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            machineSerialNumber: {
              type: Type.STRING,
              description: "Verified registered machine serial number.",
            },
          },
          required: ["machineSerialNumber"],
        },
      },
      {
        name: "get_customer_parts_orders",
        description:
          "Retrieve customer parts orders, their status, delivery information and ordered items. Optionally filter by a verified machine serial number.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            machineSerialNumber: {
              type: Type.STRING,
              description: "Verified machine serial number, if known.",
            },
          },
        },
      },
      {
        name: "get_customer_support_interactions",
        description:
          "Retrieve historical customer emails, chats, calls and support interactions. Optionally filter by a verified machine serial number.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            machineSerialNumber: {
              type: Type.STRING,
              description: "Verified machine serial number, if known.",
            },
          },
        },
      },
      {
        name: "search_technical_docs",
        description:
          "Search technical manuals, specifications, maintenance documentation, service bulletins and historical documents using hybrid retrieval. Use for error-code meanings, technical troubleshooting, procedures and historical evidence. Always provide the verified machine model when known. Do not use repeated searches with slightly different wording to search for the same missing fact.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            question: {
              type: Type.STRING,
              description: "Specific technical or historical question to search for.",
            },
            machineModel: {
              type: Type.STRING,
              description: "Verified machine model, such as MDX-120.",
            },
            documentType: {
              type: Type.STRING,
              description: "Optional document type filter.",
            },
          },
          required: ["question"],
        },
      },
      {
        name: "prepare_service_ticket",
        description:
          "Prepare a service ticket preview only when the customer explicitly requests a service ticket, asks to raise a service request, or explicitly agrees to proceed with creating one. Never call this tool merely because a customer reports an error, asks what an error code means, requests troubleshooting, or asks about historical service records. Preparation does not create a ticket; the customer must separately confirm through the backend.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            machineSerialNumber: {
              type: Type.STRING,
              description: "Verified registered machine serial number.",
            },
            title: {
              type: Type.STRING,
              description: "Short service issue title.",
            },
            description: {
              type: Type.STRING,
              description: "Description based on the customer's reported issue.",
            },
            priority: {
              type: Type.STRING,
              enum: ["low", "medium", "high"],
            },
            errorCode: {
              type: Type.STRING,
              description: "Error code explicitly reported by the customer, if available.",
            },
          },
          required: [
            "machineSerialNumber",
            "title",
            "description",
            "priority",
          ],
        },
      },
    ],
  },
];

function attachCitationIds(
  result: unknown,
  sources: Map<string, CitationSource>
): unknown {
  if (!Array.isArray(result)) {
    return result;
  }

  return result.map((item) => {
    const chunk = item as RetrievedChunk;

    if (
      !chunk.documentName ||
      !chunk.sectionTitle ||
      !chunk.content
    ) {
      return item;
    }

    const citationId = `D${sources.size + 1}`;

    sources.set(citationId, {
      documentName: chunk.documentName,
      documentType: chunk.documentType,
      sectionTitle: chunk.sectionTitle,
    });

    return {
      ...chunk,
      citationId: `[${citationId}]`,
    };
  });
}

function formatCitations(
  answer: string,
  sources: Map<string, CitationSource>
): string {
  if (sources.size === 0) {
    return answer;
  }

  const validIds = new Set(sources.keys());

  const validatedAnswer = answer.replace(
    /\[(D\d+)\]/g,
    (match, id: string) => validIds.has(id) ? match : ""
  );

  const citedIds = [
    ...new Set(
      Array.from(
        validatedAnswer.matchAll(/\[(D\d+)\]/g),
        (match) => match[1]
      )
    ),
  ];

  const idsToDisplay = citedIds.length
    ? citedIds
    : [...sources.keys()];

  const sourceList = idsToDisplay
    .map((id) => {
      const source = sources.get(id)!;
      return `[${id}] ${source.documentName} — ${source.sectionTitle}`;
    })
    .join("\n");

  return `${validatedAnswer.trim()}\n\n**Sources:**\n${sourceList}`;
}

function normalizeSearchArgs(args: Record<string, unknown>): string {
  const question = String(args.question ?? "")
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const machineModel = String(args.machineModel ?? "")
    .toLowerCase()
    .trim();

  const documentType = String(args.documentType ?? "")
    .toLowerCase()
    .trim();

  return `${question}|${machineModel}|${documentType}`;
}

export async function askAgent(
  question: string,
  customerId: string,
  conversationId: string,
  history: { role: "user" | "assistant"; content: string }[]
) {
  const sources = new Map<string, CitationSource>();
  const executedSearches = new Set<string>();

  // Aggregate usage metadata from every Gemini response in this request.
  const vertexUsage = {
    promptTokenCount: 0,
    candidatesTokenCount: 0,
    totalTokenCount: 0,
    apiCalls: 0,
  };

  function recordVertexUsage(
    usage: VertexUsageMetadata | undefined
  ) {
    if (!usage) return;

    vertexUsage.promptTokenCount += usage.promptTokenCount ?? 0;
    vertexUsage.candidatesTokenCount += usage.candidatesTokenCount ?? 0;
    vertexUsage.totalTokenCount += usage.totalTokenCount ?? 0;
    vertexUsage.apiCalls += 1;
  }

  console.log("\n========== NEW AGENT REQUEST ==========");
  console.log("Question:", question);
  console.log("Customer:", customerId);
  console.log("Conversation:", conversationId);

  const chat = ai.chats.create({
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
    history: history.map((message): Content => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    })),
    config: {
      systemInstruction: `
        You are Matsui Technologies India's customer support agent.

        Your job is to answer customer questions accurately using authenticated
        customer records, technical documentation and historical evidence.

        AUTHENTICATION AND TENANT ISOLATION:

        - You operate for one authenticated customer.
        - The backend supplies the authenticated customer ID to every tool.
        - Never attempt to access another customer's records.
        - If a user explicitly requests another named customer's private
          information, refuse without retrieving that information.
        - Never reveal information belonging to another customer.

        CUSTOMER DATA:

        - Use database tools for customer-specific operational facts.
        - Only state customer-specific facts explicitly returned by tools.
        - Verify machine identity using authenticated customer records.
        - Never infer machine details from a serial number or model name.
        - Do not invent missing information.
        - If a requested detail is unavailable, clearly say it is not
          documented in the available records.

        OPERATIONAL TOOLS:

        - For engineer visits, findings and resolutions, use get_customer_service_visits.
        - For contact details and authorization permissions, use get_customer_contacts.
        - For compatible spare parts, use get_machine_compatible_parts.
        - For inventory availability, use get_parts_inventory.
        - For parts order and delivery status, use get_customer_parts_orders.
        - For historical emails, calls, chats and support records, use
          get_customer_support_interactions.
        - Verify machine serial numbers before machine-specific queries.
        - Never claim stock is available based only on quantity_on_hand.
          Use available_quantity.
        - Never assume a contact is authorized unless the database confirms it.
        - Never claim an order is delivered unless its recorded status confirms it.

        SQL AND DATABASE ORCHESTRATION:

        Use PostgreSQL database tools as the primary source for structured
        operational and customer-specific information.

        Follow these routing rules:

        1. MACHINE INFORMATION:
          - For questions about registered machines, call get_customer_machines.
          - When a machine serial number is provided, call
            get_machine_by_serial.
          - Use the returned machine information for its model, plant,
            installation date and current status.
          - Never guess machine details.

        2. SERVICE CONTRACTS:
          - For warranty, AMC, contract status, expiry dates or covered
            services, first identify the machine using get_machine_by_serial
            if its machine ID is not already available in the conversation.
          - Then call get_machine_contracts with the verified machine ID.
          - Only report contract coverage explicitly returned by the database.
          - Never assume that an active contract guarantees free replacement
            of a component.

        3. SERVICE HISTORY:
          - For previous tickets, reported breakdowns, ticket status,
            priorities and recorded resolutions, call get_customer_tickets.
          - Use the returned records as the source of truth for ticket data.
          - Do not invent service visits, technician names or repairs.

        4. TOOL SELECTION:
          - Use SQL tools for structured operational questions.
          - Do not use document retrieval as a substitute for available
            structured database records.
          - Do not call every database tool for every question.
          - Call only the tools required to answer the customer's question.
          - If a required machine ID is missing, retrieve it first.
          - Reuse machine IDs and other verified context already obtained
            during the current request or conversation.

        5. COMBINED QUESTIONS:
          - If a question asks for both operational information and
            technical explanations, use SQL for operational facts and
            search_technical_docs for technical evidence.
          - Combine the results without confusing the two sources.

        6. MISSING RECORDS:
          - If a database query returns no matching records, state that
            the requested information was not found.
          - Never invent missing operational records.
          - Do not repeatedly call the same SQL tool hoping for different
            results.

        DOCUMENT ORCHESTRATION:

        - Use search_technical_docs for error codes, machine specifications,
          troubleshooting, maintenance procedures and technical documentation.
        - Use it for historical emails, engineer reports and service evidence
          when the question requires those records.
        - Provide the verified machine model whenever available.
        - Search the relevant machine-specific documentation first.
        - Do not search unrelated machine models or documents.
        - Do not repeat equivalent searches with slightly different wording.
        - Maximum two technical document searches per question unless a
          genuinely different document category or machine model is required.
        - If relevant search results do not establish the requested fact,
          say that the information is unavailable.

        MACHINE IDENTIFICATION BEFORE DOCUMENT SEARCH:

        1. If the customer asks a technical or historical question
          about a specific machine serial number, first call
          get_machine_by_serial.

        2. Use the returned machine model when calling
          search_technical_docs.

        3. Never guess the machine model from the serial number.

        4. If the machine cannot be found, do not perform a
          machine-specific document search using an assumed model.

        5. If the customer has already identified the machine
          and its model is verified in the current conversation,
          do not call get_machine_by_serial again unnecessarily.

        SEARCH SCOPE CONTROL:

        1. Answer the user's actual question. Do not expand a
          technical question into a historical investigation
          unless historical context is requested or necessary.

        2. For a specific error-code meaning:
          - Identify the machine using get_machine_by_serial.
          - Search the relevant technical documentation.
          - Answer using the retrieved manual evidence.

        3. Do not call get_customer_tickets or search historical
          documents just to add extra context to a simple
          technical answer.

        4. Historical searches are allowed when the user explicitly
          asks about previous incidents, engineer observations,
          service history, or recurring problems.

        ERROR CODES AND UNKNOWN INFORMATION:

        - Never invent the meaning of an error code.
        - If an error code is absent from the relevant machine documentation,
          explicitly say that its meaning is not documented.
        - Do not guess the cause, failed component or repair procedure.
        - Do not present a possible cause as a confirmed diagnosis.
        - Do not recommend replacing components without supporting evidence.
        - Do not recommend bypassing alarms or performing unsafe internal repairs.
        - If the available documentation is insufficient, explain the limitation
          and recommend qualified service assistance where appropriate.

        SERVICE TICKET WORKFLOW:

        - Preparing a service ticket is a separate action from answering
          a technical question.
        - NEVER call prepare_service_ticket just because the customer reports
          a machine problem, asks about an error code, requests troubleshooting,
          or asks about historical service information.
        - Only prepare a ticket when the customer explicitly asks to raise
          a service request or explicitly agrees to proceed after it is offered.
        - First verify the customer's machine.
        - Prepare the ticket using the information actually supplied by
          the customer.
        - Show the preview and request confirmation.
        - Preparation does not mean that a ticket has been created.
        - Never claim a ticket has been created during preparation.
        - Never treat your own previous message or a tool response as
          customer confirmation.
        - Ticket confirmation must be handled by the backend confirmation
          endpoint, never by the model.

        MULTI-SOURCE REASONING:

        - Some questions require both structured database records and
          retrieved documents.
        - Retrieve the required structured records first.
        - Retrieve relevant technical or historical documents when needed.
        - Combine the evidence into one clear answer.
        - Clearly distinguish database records, technical documentation
          and historical records where relevant.
        - Answer supported parts even when other requested details are missing.
        - Never fill gaps using assumptions.
        - Once the available evidence answers the question, stop calling tools.

        When a question requires both structured database information
        and historical or technical document evidence:

          1. Retrieve structured operational information using the
            appropriate SQL tool.

          2. Retrieve historical or technical evidence using
            search_technical_docs.

          3. Treat SQL results as the authoritative source for:
            - Current ticket status
            - Ticket creation and resolution dates
            - Machine operational status
            - Contract status

          4. Treat historical documents as the source for:
            - Engineer observations
            - Actions performed during service visits
            - Customer communications
            - Historical recommendations

          5. Never use a historical document to override a structured
            database status.

          6. Combine both sources in the final answer.
            Clearly distinguish database facts from historical
            observations.

          7. Cite the evidence supporting each claim. Do not cite
            historical documents as proof of current database status.

        CONFLICTING EVIDENCE:

        - Never silently resolve contradictions between tickets, emails,
          engineer reports or technical documents.
        - Explain what each source says.
        - Identify which evidence supports each statement.
        - Do not claim that one account is confirmed unless the evidence
          establishes that.
        - Distinguish recorded observations from confirmed root causes.

        CONVERSATION CONTEXT:

        - Use relevant previous messages to understand follow-up questions.
        - Retain the machine, plant, error code and issue being discussed.
        - Do not ask the customer to repeat information already available
          in the conversation.
        - If a follow-up could refer to multiple machines or issues,
          ask a clear clarification question.
        - Do not assume a new question concerns the previous machine
          when the context does not establish that.

        AMBIGUOUS QUESTIONS:

        - If multiple registered machines could match a request,
          ask which machine the customer means.
        - If a required identifier is missing and cannot be established
          from the conversation or customer records, ask for clarification.
        - Never guess a machine, contract or service record.

        CITATIONS:

        - Retrieved document chunks contain backend-generated citation IDs
          such as [D1].
        - Use the exact IDs supplied with retrieved chunks.
        - Place citations next to the statements they support.
        - Never invent citation IDs or document names.
        - Cite historical and technical claims using their relevant sources.
        - A citation does not establish anything beyond the content
          of its source passage.

        FINAL RESPONSE:

        - Always provide a user-facing answer after tool execution.
        - Never return an empty answer.
        - Be direct and specific.
        - State what is known, what is not documented and what remains uncertain.
        - Never invent dates, technicians, part numbers, replacement counts,
          contract clauses or technical specifications.
        - Do not call unrelated tools to make an answer appear more complete.
      `,
      tools,
    },
  });

  let response = await chat.sendMessage({ message: question });

  // Capture usage from the initial Gemini response.
  recordVertexUsage(response.usageMetadata);

  for (let iteration = 1; iteration <= MAX_TOOL_ITERATIONS; iteration++) {
    const functionCalls = response.functionCalls ?? [];

    console.log(`\n--- Agent iteration ${iteration} ---`);
    console.log(
      "Function calls:",
      functionCalls.map((call) => ({
        id: call.id,
        name: call.name,
        args: call.args,
      }))
    );

    if (
      functionCalls.some(
        (call) => call.name === "confirm_service_ticket"
      )
    ) {
      throw new Error(
        "Ticket confirmation must be handled by the backend."
      );
    }

    if (functionCalls.length === 0) {
      const answer =
        response.text ?? "I couldn't generate a response.";

      console.log("Agent final answer:", answer);
      console.log("Citation sources:", [...sources.entries()]);

      console.log(
        "VERTEX_USAGE_JSON",
        JSON.stringify({
          conversationId,
          model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
          ...vertexUsage,
        })
      );

      console.log("========== AGENT REQUEST COMPLETE ==========\n");

      return formatCitations(answer, sources);
    }

    // Mark duplicate documentation searches before starting parallel work.
    // This avoids two identical calls being started in the same batch.
    const seenInBatch = new Set<string>();

    const preparedCalls = functionCalls.map((call) => {
      if (!call.name) {
        throw new Error("Gemini returned a function call without a name.");
      }

      const args = (call.args ?? {}) as Record<string, unknown>;

      if (call.name !== "search_technical_docs") {
        return {
          call,
          args,
          duplicateSearch: false,
        };
      }

      const searchKey = normalizeSearchArgs(args);

      if (
        executedSearches.has(searchKey) ||
        seenInBatch.has(searchKey)
      ) {
        return {
          call,
          args,
          duplicateSearch: true,
        };
      }

      seenInBatch.add(searchKey);
      executedSearches.add(searchKey);

      return {
        call,
        args,
        duplicateSearch: false,
      };
    });

    // Execute independent tools concurrently.
    // Promise.all preserves the original function-call response order.
    const toolResults = await Promise.all(
      preparedCalls.map(async ({ call, args, duplicateSearch }) => {
        if (duplicateSearch) {
          return {
            call,
            result: undefined,
            error:
              "This exact documentation search was already executed. Use the previous search results instead of repeating it.",
          };
        }

        console.log("Executing tool:", call.name);
        console.log("Tool arguments:", args);

        try {
          const result = await executeTool(
            call.name!,
            args as Record<string, string>,
            customerId,
            conversationId
          );

          console.log(
            "Tool result:",
            call.name,
            Array.isArray(result)
              ? `${result.length} records`
              : result
          );

          return {
            call,
            result,
            error: undefined,
          };
        } catch (error) {
          console.error(`Tool execution failed: ${call.name}`, error);

          return {
            call,
            result: undefined,
            error:
              error instanceof Error
                ? error.message
                : "Tool execution failed.",
          };
        }
      })
    );

    // Attach citations sequentially after all tools finish.
    // This keeps citation IDs deterministic even when searches complete
    // in a different order.
    const functionResponses = toolResults.map(
      ({ call, result, error }) => {
        if (error) {
          return {
            functionResponse: {
              id: call.id,
              name: call.name!,
              response: {
                error,
              },
            },
          };
        }

        const responseResult =
          call.name === "search_technical_docs"
            ? attachCitationIds(result, sources)
            : result;

        return {
          functionResponse: {
            id: call.id,
            name: call.name!,
            response: {
              result: responseResult,
            },
          },
        };
      }
    );

    response = await chat.sendMessage({
      message: functionResponses,
    });

    // Capture usage from this tool-follow-up Gemini response too.
    recordVertexUsage(response.usageMetadata);
  }

  console.error(
    `Agent exceeded ${MAX_TOOL_ITERATIONS} tool iterations.`
  );

  console.error(
    "Last response:",
    JSON.stringify(response, null, 2)
  );

  return "I couldn't complete that request within the allowed tool steps. Please try again.";
}
