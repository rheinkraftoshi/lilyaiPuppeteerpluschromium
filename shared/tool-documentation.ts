import { McpToolDescriptor, McpToolName } from './mcp-protocol-types.js';

export interface ToolParamDoc {
  name: string;
  type: string;
  required: boolean;
  description: string;
  /** Optional JSON Schema override for complex types (arrays, objects). */
  schema?: Record<string, unknown>;
}

export interface ToolReturnDoc {
  field: string;
  type: string;
  description: string;
}

export interface ToolDocumentation {
  name: McpToolName;
  title: string;
  category: McpToolDescriptor['category'];
  summary: string;
  parameters: ToolParamDoc[];
  returns: ToolReturnDoc[];
  notes: string[];
}
