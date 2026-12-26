import {
  GoogleGenAI,
  Type,
  ThinkingLevel,
  type Tool,
  type Content,
} from "@google/genai";
import { performance } from "node:perf_hooks";
import { executeTool } from "./tools.js";
import { measureTrace, incrementTrace } from "../observability/evaluation-trace.js";
import { getCustomerIdentity } from "../database/customer.repository.js";

const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.VERTEX_AI_PROJECT!,
  location: process.env.VERTEX_AI_LOCATION!,
});

interface RetrievedChunk {
  chunkId: string;
  documentName: string;
  documentType: string;
  sectionTitle: string;
  content: string;
  retrievalScore: number;
  sourceId: string | null;
  sourceClass: "technical" | "historical";
  authority: string | null;
  customerId: string | null;
  machineModel: string | null;
  evidenceIds: string[];
  headingPath: string[];
  parentSectionContext: string | null;
  componentRanks: {
    exactIdentifier: number | null;
    vector: number | null;
    keyword: number | null;
  };
}

interface CitationSource {
  documentName: string;
  documentType: string;
  sectionTitle: string;
}

interface VertexUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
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
          "Retrieve all warranty and AMC contract details for a verified machine belonging to the selected customer. Returns contract dates, covered services, annual_visit_limit, breakdown_visit_fee_inr, completed_visits_used and remaining_annual_visits for active AMC contracts. Use this tool for contract coverage, breakdown fees and AMC visit allowance questions. These visit calculations are already performed by PostgreSQL; do not calculate them yourself.",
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
          "Retrieve ticket records when the customer asks specifically for a ticket list or ticket status. For broader historical incident or service-history questions, use get_customer_historical_context instead.",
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
        name: "get_customer_service_visits",
        description:
          "Retrieve service-visit records only when the customer asks specifically for visits. For broader historical incident or service-history questions, use get_customer_historical_context instead. Optionally filter by a verified machine serial number.",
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
          "Retrieve support emails, chats or calls when the customer asks specifically for those communications only. For a broader historical incident or service-history question, use get_customer_historical_context instead.",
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
        name: "get_customer_historical_context",
        description:
          "Use exactly once for a historical question about previous incidents, service history, engineer visits/findings/resolutions, tickets, or customer communications. It concurrently retrieves customer tickets, service visits, support interactions, and relevant historical documents. If a machine serial number is provided, it verifies that serial against the authenticated customer's records before filtering and searching. Do not call the component history tools or document search separately for the same historical request.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            question: {
              type: Type.STRING,
              description: "The customer's complete historical question.",
            },
            machineSerialNumber: {
              type: Type.STRING,
              description: "Machine serial number supplied by the customer, if any.",
            },
          },
          required: ["question"],
        },
      },
      {
        name: "search_machine_technical_docs",
        description:
          "Use once for technical, manual, troubleshooting or error-code questions when a machine serial number is supplied. Verifies the serial against the authenticated customer's records and searches documentation using the verified model. This is the only technical retrieval tool needed for that serial-specific question. Do not follow it with generic technical or historical searches unless the customer explicitly requests those separate information types.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            serialNumber: {
              type: Type.STRING,
              description: "Exact machine serial number supplied by the customer.",
            },
            question: {
              type: Type.STRING,
              description: "Specific technical or historical question.",
            }
          },
          required: ["serialNumber", "question"],
        },
      },
      {
        name: "search_technical_docs",
        description:
          "Search general technical manuals, specifications and service bulletins when the customer asks a technical question without supplying a machine serial number. If a machine serial number is supplied, use search_machine_technical_docs instead. Never use this tool as a second search or fallback after a machine-specific technical search.",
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
            }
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
      {
        name: "prepare_support_handoff",
        description:
          "Prepare a structured human-support handoff when the customer explicitly asks for a human/support representative, or when reasonable safe troubleshooting has not resolved the issue and the customer agrees to escalation. First verify the machine serial number if one is known. Use only facts from the conversation and customer-scoped tools. Copy documentName and sectionTitle exactly from retrieved evidence; never invent evidence references. This creates a draft awaiting customer confirmation, not a ticket.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            machineSerialNumber: { type: Type.STRING, description: "Verified customer machine serial number, if known." },
            issueSummary: { type: Type.STRING, description: "Concise factual summary of the unresolved issue." },
            symptoms: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Symptoms explicitly reported by the customer." },
            errorCode: { type: Type.STRING, description: "Exact error code reported by the customer, if any." },
            troubleshootingSteps: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Troubleshooting steps the customer says were already performed; do not include suggestions they have not confirmed doing." },
            escalationReason: { type: Type.STRING, description: "Why human technical support is needed." },
            priority: { type: Type.STRING, enum: ["low", "medium", "high", "critical"] },
            technicalEvidenceRefs: {
              type: Type.ARRAY,
              items: { type: Type.OBJECT, properties: { documentName: { type: Type.STRING }, sectionTitle: { type: Type.STRING } }, required: ["documentName", "sectionTitle"] },
              description: "Exact technical-document references returned by technical retrieval tools, if used."
            },
            historicalEvidenceRefs: {
              type: Type.ARRAY,
              items: { type: Type.OBJECT, properties: { documentName: { type: Type.STRING }, sectionTitle: { type: Type.STRING } }, required: ["documentName", "sectionTitle"] },
              description: "Exact historical-document references returned by historical retrieval tools, if used."
            },
          },
          required: ["issueSummary", "escalationReason", "priority"],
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
  const validIds = new Set(sources.keys());

  const validatedAnswer = answer.replace(
    /\[(D\d+)\]/g,
    (match, id: string) => validIds.has(id) ? match : ""
  ).trim();

  const citedIds = [
    ...new Set(
      Array.from(
        validatedAnswer.matchAll(/\[(D\d+)\]/g),
        (match) => match[1]
      )
    ),
  ];

  // Never append sources that the answer did not actually cite.
  if (citedIds.length === 0) {
    return validatedAnswer;
  }

  const sourceList = citedIds
    .map((id) => {
      const source = sources.get(id)!;
      return `[${id}] ${source.documentName} — ${source.sectionTitle}`;
    })
    .join("\n");

  return `${validatedAnswer}\n\n**Sources:**\n${sourceList}`;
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

  const machineSerialNumber = String(
    args.machineSerialNumber ?? args.serialNumber ?? ""
  )
    .toLowerCase()
    .trim();

  const documentType = String(args.documentType ?? "")
    .toLowerCase()
    .trim();

  return `${question}|${machineModel}|${machineSerialNumber}|${documentType}`;
}

export async function askAgent(
  question: string,
  customerId: string,
  conversationId: string,
  history: { role: "user" | "assistant"; content: string }[],
  options: { canRaiseTickets?: boolean; contactId?: string | null; channel?: "web" | "whatsapp" } = {}
) {
  const sources = new Map<string, CitationSource>();
  const executedSearches = new Set<string>();

  // Aggregate usage metadata from every Gemini response in this request.
  const vertexUsage = {
    promptTokenCount: 0,
    candidatesTokenCount: 0,
    thoughtsTokenCount: 0,
    totalTokenCount: 0,
    apiCalls: 0,
  };

  function recordVertexUsage(
    usage: VertexUsageMetadata | undefined
  ) {
    if (!usage) return;

    vertexUsage.promptTokenCount += usage.promptTokenCount ?? 0;
    vertexUsage.candidatesTokenCount += usage.candidatesTokenCount ?? 0;
    vertexUsage.thoughtsTokenCount += usage.thoughtsTokenCount ?? 0;
    vertexUsage.totalTokenCount += usage.totalTokenCount ?? 0;
    vertexUsage.apiCalls += 1;
    incrementTrace("inputTokens", usage.promptTokenCount ?? 0);
    incrementTrace("outputTokens", usage.candidatesTokenCount ?? 0);
  }

  console.log("\n========== NEW AGENT REQUEST ==========");
  console.log("Question:", question);
  console.log("Customer:", customerId);
  console.log("Conversation:", conversationId);

  const activeCustomer = await getCustomerIdentity(customerId);

  if (!activeCustomer?.name) {
    throw new Error("Authenticated customer record not found or inactive.");
  }

  const activeCustomerName = String(activeCustomer.name).trim();

  const chat = ai.chats.create({
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
    history: history.map((message): Content => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    })),
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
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

        ACTIVE CUSTOMER IDENTITY:

        - The authenticated customer account for this request is:
          ${JSON.stringify(activeCustomerName)}.

        - This identity comes from the backend database and is authoritative.
        - Never describe this customer's records as belonging to another company.
        - If the user explicitly requests another named customer's private
          records, refuse. Do not retrieve records and relabel them.
        - Never assume that a company named in the user's question is the
          authenticated customer.
        - Historical documents may mention other company names. Do not treat
          those names as the identity of the authenticated customer.
        - If the identity requested by the user differs from the authenticated
          account, explain that you can only access the authenticated account's
          records.

        CUSTOMER DATA:

        - Use database tools for customer-specific operational facts.
        - Only state customer-specific facts explicitly returned by tools.
        - Verify machine identity using authenticated customer records.
        - Never infer machine details from a serial number or model name.
        - Do not invent missing information.
        - If a requested detail is unavailable, clearly say it is not
          documented in the available records.

        TOOL ROUTING AND RETRIEVAL POLICY
        (AUTHORITATIVE — OVERRIDES GENERAL TOOL DESCRIPTIONS)

        Your first responsibility is to understand exactly what information
        the customer requested.

        Before calling tools:
        1. Identify the primary intent of the question.
        2. Identify whether the question requires operational SQL data,
          technical documentation, historical evidence, or a combination.
        3. Select the minimum number of tools required.
        4. Do not retrieve additional information simply because it
          might provide useful context.

        A. MACHINE INFORMATION

        - For a list of the customer's registered machines, use
          get_customer_machines.

        - For a specific machine's model, plant, installation date,
          status or machine ID, use get_machine_by_serial.

        - Never infer machine identity or model from an unverified serial.

        B. TECHNICAL DOCUMENTATION AND ERROR CODES

        - When a technical, troubleshooting, manual or error-code
          question includes a machine serial number, use
          search_machine_technical_docs as the primary and
          authoritative retrieval tool.

        - This tool verifies the serial number against the authenticated
          customer's database and retrieves documentation using the
          verified machine model.

        - Do not call get_machine_by_serial before this tool.
          It already performs machine verification.

        - Do not call search_technical_docs for the same question
          after using search_machine_technical_docs.

        - Do not call historical retrieval, ticket retrieval,
          service-visit retrieval or customer-interaction retrieval
          merely because the technical search does not find an answer.

        - When no machine serial is supplied, use search_technical_docs
          once for the technical question. Supply a verified machine
          model when available.

        - A search result containing a similar error code does not
          establish the meaning of the requested error code.

        EXACT ERROR-CODE SAFEGUARD:

        - Check whether the exact requested error code is documented
          in the returned evidence.

        - Do not treat a similar suffix, prefix or another machine's
          error code as equivalent.

        - If the exact code is not found in the machine-specific
          technical evidence, state that its meaning is not found
          in the available retrieved documentation.

        - Do not guess its cause, failed component, diagnosis or repair.

        - Do not issue another technical search using altered wording,
          partial codes, synonyms or broader search terms merely
          because the exact code was not found.

        - Do not call historical tools to compensate for missing
          technical documentation.

        - Once the machine-specific technical search establishes
          that the requested code is not documented in its returned
          evidence, stop retrieval and answer the customer.

        C. HISTORICAL SERVICE INFORMATION

        - For questions about previous incidents, historical tickets,
          service visits, engineer findings, resolutions or customer
          communications, use get_customer_historical_context exactly once.

        - Pass machineSerialNumber whenever the customer supplies
          a machine serial number.

        - This tool retrieves the relevant customer-scoped SQL history
          and historical document evidence together.

        - Do not call the individual ticket, service-visit or
          support-interaction tools separately for the same broad
          historical question.

        - Do not call technical documentation tools for a historical
          question unless the customer also explicitly asks for
          technical or manual information.

        D. NARROW OPERATIONAL QUESTIONS

        Use the appropriate individual SQL tool when the customer
        asks specifically for:

        - Ticket records or ticket status:
          get_customer_tickets.

        - Service visits:
          get_customer_service_visits.

        - Support emails, chats or calls:
          get_customer_support_interactions.

        - Customer contacts and permissions:
          get_customer_contacts.

        - Compatible spare parts:
          get_machine_compatible_parts.

        - Parts inventory:
          get_parts_inventory.

        - Parts orders and delivery:
          get_customer_parts_orders.

        Do not retrieve unrelated record types.

        E. SERVICE CONTRACTS

        - For warranty, AMC, contract status, expiry, coverage,
          breakdown fees or AMC visit allowance, first obtain
          the verified machine ID using get_machine_by_serial
          unless already available in the conversation.

        - Then call get_machine_contracts.

        - Use the database-returned annual_visit_limit,
          breakdown_visit_fee_inr, completed_visits_used and
          remaining_annual_visits directly.

        - Do not calculate AMC usage independently or retrieve
          service visits just to recalculate the same information.

        - Report the breakdown fee as the recorded contract fee,
          not as a final commercial quotation.

        F. QUESTIONS REQUIRING MULTIPLE EVIDENCE TYPES

        Use multiple retrieval lanes only when the customer's question
        actually requires distinct types of evidence.

        Examples:

        - "What does DRY-E12 mean, and what happened during the
          previous service visit?"

          Use search_machine_technical_docs once and
          get_customer_historical_context once.

        - "What is the active AMC allowance and what does the
          machine's error code mean?"

          Use the contract SQL route and
          search_machine_technical_docs once.

        - "Summarise the previous incidents and engineer findings."

          Use get_customer_historical_context once. Do not add
          separate history or technical searches.

        Never interpret a missing answer from one evidence lane
        as permission to search unrelated lanes.

        G. RETRIEVAL STOP CONDITION

        - Execute only the tools required by the routing rules above.
        - Once the required tools have returned their results,
          answer using those results.
        - When a requested fact is absent from the appropriate
          returned evidence, clearly state the limitation.
        - Do not call additional tools simply to increase the
          number of sources or make the answer appear more complete.
        - Do not repeat equivalent searches.
        - Never substitute assumptions or similar records
          for missing evidence.

        H. UNANSWERABLE TECHNICAL QUESTIONS

        - Never invent the meaning of an error code.
        - Never guess a failed component, cause or repair procedure.
        - Never recommend replacing components without supporting
          diagnostic evidence.
        - Never recommend bypassing alarms or performing unsafe
          internal repairs.
        - When evidence is insufficient, explain the limitation
          and recommend qualified service assistance.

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

        HUMAN SUPPORT HANDOFF WORKFLOW:

        - A support handoff is a structured transfer of context to a human support team. It is not a service ticket.
        - Call prepare_support_handoff when the customer explicitly asks to speak to a human/support representative, or after reasonable safe troubleshooting remains unsuccessful and the customer agrees to escalation.
        - Before preparing the handoff, verify a supplied machine serial number using customer-scoped machine lookup. If historical incidents or technical guidance are relevant, use the appropriate historical/technical tools first.
        - Include only facts the customer stated or customer-scoped tools returned. Do not invent symptoms, error codes, completed troubleshooting, machine IDs, plant IDs, incident details or evidence.
        - Include troubleshooting steps only when the customer confirmed they performed them. Separate reported symptoms from possible causes.
        - For technicalEvidenceRefs and historicalEvidenceRefs, copy exact documentName and sectionTitle values from tool results. If no verified references are available, provide empty arrays.
        - The tool creates a handoff draft and returns its preview. Show the customer the summary, machine/plant when verified, symptoms, error code, steps already tried, relevant historical incidents/evidence, escalation reason and priority; then ask the customer to confirm or cancel.
        - Never treat your own message or tool output as customer confirmation. Confirmation/cancellation is processed by the backend on the customer's next message.
        - A handoff must never create or approve a service ticket, notify or claim that a live employee has been notified, promise engineer availability, schedule a visit, quote prices, or make commercial commitments. This phase stores a handoff record; the staff dashboard/notification workflow is not included.
        - If machine, symptoms or other details are unknown, keep them blank/unknown or ask the customer. Do not block a reasonable handoff just because optional details are missing.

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
            such as [D1]. These IDs are provided with the tool results.

          - Whenever you make a factual claim based on retrieved technical or
            historical document content, cite the relevant source ID inline.

          - Place each citation immediately after the specific statement
            it supports.

          - Cite every material document-based claim, not just the final
            paragraph or conclusion.

          - Use only exact citation IDs supplied by the backend.
            Never invent citation IDs or document names.

          - Do not cite irrelevant documents merely to produce citations.

          - When several sources support different claims, cite each claim
            using its corresponding source.

          - When no matching evidence is retrieved, describe this as
            "not found in the available retrieved documentation."
            Do not claim that the information cannot exist anywhere.

          - Do not add a separate Sources section. The backend formats
            the source list from citations used in your answer.

          - When a recommended next step is supported by retrieved documentation,
            cite that specific passage immediately after the recommendation.
            Never use a citation to imply that a source proves a fact it does not state.

        FINAL RESPONSE AND EVIDENCE COMPLETENESS:

          - Treat every question as a checklist of requested facts. Identify
            each requested detail before composing the answer.

          - Use only information returned by customer-scoped tools,
            retrieved documents and relevant conversation history.

          - Answer every requested part explicitly, in the same order
            in which the customer asked.

          - For every requested detail:
            1. Include the exact value or fact when it is available.
            2. Preserve exact machine serial numbers, model names, error
              codes, contract numbers, dates, quantities, amounts,
              units and status labels.
            3. If it is not available, explicitly state that it was
              not found in the available records.

          - Never silently omit a requested detail just because another
            part of the question could be answered.

          - For questions involving several facts, use concise labelled
            bullet points or a small table so each requested detail
            is clearly addressed.

          - For historical questions, distinguish:
            1. What the customer reported.
            2. What the engineer observed.
            3. What action was performed.
            4. What result was recorded.
            5. Whether a root cause was actually confirmed.

          - Never present an observation, suspected cause or proposed
            explanation as a confirmed root cause.

          - For questions requiring multiple evidence types, combine
            the relevant results without confusing their authority.
            Use SQL for operational records and retrieved documents
            for document-supported technical or historical claims.

          - When sources conflict, explain the discrepancy instead
            of silently choosing one version.

          - Cite every material factual claim based on retrieved
            technical or historical documents using the exact
            backend-generated citation IDs.

          - Place citations immediately after the claims they support.
            Never invent citations or use an unrelated citation.

          - Before responding, verify that every requested detail has
            either been answered with supporting evidence or explicitly
            marked as unavailable.

          - Do not fill gaps using assumptions, similar records,
            general knowledge or invented explanations.

          - When the evidence is insufficient, explain what is known,
            what is missing and what cannot be confirmed. Recommend
            qualified service assistance when appropriate.

          - Keep the answer direct, complete and easy to read.
            Avoid unnecessary introductions and repeated information.

          - Always provide a user-facing answer after tool execution.
            Never return an empty answer.
      `,
      tools,
    },
  });

  incrementTrace("modelCalls");
  const initialCallStartedAt = performance.now();
  let response = await measureTrace(
    "model_roundtrip_ms",
    () => chat.sendMessage({ message: question }),
    { phase: "initial" }
  );

  // Capture usage and per-call latency so we can distinguish model latency
  // from embedding, database and tool execution time.
  recordVertexUsage(response.usageMetadata);
  console.log(
    "GEMINI_CALL_METRICS",
    JSON.stringify({
      phase: "initial",
      durationMs: Number((performance.now() - initialCallStartedAt).toFixed(2)),
      promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      thinkingTokens: response.usageMetadata?.thoughtsTokenCount ?? 0,
      totalTokens: response.usageMetadata?.totalTokenCount ?? 0,
      functionCalls: (response.functionCalls ?? []).map((call) => call.name),
      finishReason: response.candidates?.[0]?.finishReason,
    })
  );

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
        (call) => call.name === "confirm_service_ticket" || call.name === "confirm_support_handoff"
      )
    ) {
      throw new Error(
        "Ticket and support-handoff confirmation must be handled by the backend."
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
          thinkingLevel: "LOW",
          ...vertexUsage,
        })
      );

      console.log("========== AGENT REQUEST COMPLETE ==========\n");

      return await measureTrace("citation_format_ms", () => formatCitations(answer, sources));
    }

    incrementTrace("toolIterations");

    // Mark duplicate documentation searches before starting parallel work.
    // This avoids two identical calls being started in the same batch.
    const seenInBatch = new Set<string>();

    const preparedCalls = functionCalls.map((call) => {
      if (!call.name) {
        throw new Error("Gemini returned a function call without a name.");
      }

      const args = (call.args ?? {}) as Record<string, unknown>;

      const deduplicatedToolNames = new Set([
        "search_technical_docs",
        "search_machine_technical_docs",
        "get_customer_historical_context",
      ]);

      if (!deduplicatedToolNames.has(call.name)) {
        return {
          call,
          args,
          duplicateSearch: false,
        };
      }

      const searchKey = `${call.name}|${normalizeSearchArgs(args)}`;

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

        incrementTrace("toolCalls");
        console.log("Executing tool:", call.name);
        console.log("Tool arguments:", args);

        try {
          const result = await measureTrace(
            "tool_execution_ms",
            () => executeTool(
              call.name!,
              args as Record<string, string>,
              customerId,
              conversationId,
              options
            ),
            { tool: call.name! }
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

        let responseResult = result;

        if (call.name === "search_technical_docs") {
          responseResult = attachCitationIds(result, sources);
        } else if (
          call.name === "search_machine_technical_docs" ||
          call.name === "get_customer_historical_context"
        ) {
          const combinedResult = result as {
            found: boolean;
            machine?: unknown;
            documents?: unknown;
            message?: string;
          };

          responseResult = {
            ...combinedResult,
            documents: combinedResult.documents
              ? attachCitationIds(combinedResult.documents, sources)
              : undefined,
          };
        }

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

    incrementTrace("modelCalls");
    const followupCallStartedAt = performance.now();
    response = await measureTrace(
      "model_roundtrip_ms",
      () => chat.sendMessage({ message: functionResponses }),
      { phase: "tool_followup" }
    );

    // Capture usage and latency for this tool-follow-up Gemini call.
    recordVertexUsage(response.usageMetadata);
    console.log(
      "GEMINI_CALL_METRICS",
      JSON.stringify({
        phase: "tool_followup",
        durationMs: Number((performance.now() - followupCallStartedAt).toFixed(2)),
        promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
        thinkingTokens: response.usageMetadata?.thoughtsTokenCount ?? 0,
        totalTokens: response.usageMetadata?.totalTokenCount ?? 0,
        functionCalls: (response.functionCalls ?? []).map((call) => call.name),
        finishReason: response.candidates?.[0]?.finishReason,
      })
    );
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

