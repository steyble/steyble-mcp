import type { ToolClassification } from './classification.js';

export interface ToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

export interface ToolContext {
  identity: string;
  tenantId?: string;
  environment: string;
}

export interface ToolDescriptor<TInput = unknown> {
  name: string;
  title: string;
  description: string;
  classification: ToolClassification;
  handler: (input: TInput, ctx: ToolContext) => Promise<ToolResult> | ToolResult;
}
