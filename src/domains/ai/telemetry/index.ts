import type { AIGatewayOperation, AIProviderId } from "@/domains/ai/schemas";

/** Safe telemetry event prepared for future AI Gateway audit sinks. */
export interface AIGatewayTelemetryEvent {
  requestId: string;
  correlationId: string;
  useCase: string;
  operation: AIGatewayOperation;
  provider: AIProviderId;
  result: "success" | "failure";
  createdAt: string;
}

/** Builds a secret-free AI Gateway telemetry event for future audit integration. */
export function createAIGatewayTelemetryEvent(event: AIGatewayTelemetryEvent): AIGatewayTelemetryEvent {
  return { ...event };
}
