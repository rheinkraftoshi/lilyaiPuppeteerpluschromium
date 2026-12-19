import { McpToolName } from './mcp-protocol-types.js';
import { advancedDocs } from './tool-docs-advanced.js';
import { navigationAndInteractionDocs } from './tool-docs-core.js';
import { infoTabAndSessionDocs } from './tool-docs-tabs-sessions.js';
import { ToolDocumentation } from './tool-documentation.js';

export type { ToolDocumentation, ToolParamDoc, ToolReturnDoc } from './tool-documentation.js';

const ALL_DOCS: ToolDocumentation[] = [
  ...navigationAndInteractionDocs,
  ...infoTabAndSessionDocs,
  ...advancedDocs,
];

const DOC_MAP = new Map<McpToolName, ToolDocumentation>(
  ALL_DOCS.map((doc) => [doc.name, doc]),
);

export function getToolDocumentation(name: McpToolName): ToolDocumentation | null {
  return DOC_MAP.get(name) ?? null;
}

export function listAllToolDocumentation(): ToolDocumentation[] {
  return ALL_DOCS;
}
