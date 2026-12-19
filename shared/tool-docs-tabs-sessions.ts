import { ToolDocumentation } from './tool-documentation.js';

export const infoTabAndSessionDocs: ToolDocumentation[] = [
  {
    name: 'browser_get_text',
    title: 'Extract Page Text',
    category: 'Information',
    summary: 'Extracts normalized, human-readable text from the entire page body or a specific CSS selector, stripping scripts and styles.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'selector', type: 'string', required: false, description: 'Optional CSS selector to scope text extraction.' },
      { name: 'ref', type: 'string', required: false, description: 'Element ref from browser_snapshot (for example e12). Takes precedence over selector.' },
    ],
    returns: [
      { field: 'url', type: 'string', description: 'Current URL of the inspected tab.' },
      { field: 'text', type: 'string', description: 'Whitespace-normalized visible text content.' },
    ],
    notes: ['Removes <script>, <style>, and <noscript> blocks automatically before returning text.'],
  },
  {
    name: 'browser_get_dom',
    title: 'Inspect Serialized DOM',
    category: 'Information',
    summary: 'Returns serialized HTML markup for the full document or a matched selector, bounded by a configurable character cap.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'selector', type: 'string', required: false, description: 'Optional CSS selector to inspect a DOM subtree.' },
      { name: 'ref', type: 'string', required: false, description: 'Element ref from browser_snapshot (for example e12). Takes precedence over selector.' },
      { name: 'maxLength', type: 'number', required: false, description: 'Maximum character length returned. Defaults to 20,000.' },
    ],
    returns: [
      { field: 'dom', type: 'string', description: 'Serialized HTML content.' },
      { field: 'truncated', type: 'boolean', description: 'Indicates whether output exceeded maxLength.' },
    ],
    notes: ['Reflects live DOM mutations made by browser_type and browser_select.'],
  },
  {
    name: 'browser_get_url',
    title: 'Get Current URL',
    category: 'Information',
    summary: 'Retrieves the active URL and document title for the target tab without fetching external network resources.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
    ],
    returns: [
      { field: 'url', type: 'string', description: 'Current tab URL.' },
      { field: 'title', type: 'string', description: 'Current tab document title.' },
    ],
    notes: ['Fast metadata lookup operating purely on active tab state.'],
  },
  {
    name: 'browser_screenshot',
    title: 'Capture Screenshot',
    category: 'Information',
    summary: 'Captures a real PNG screenshot of the viewport, the full page, a single element, or the viewport annotated with browser_snapshot refs.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'fullPage', type: 'boolean', required: false, description: 'Capture the entire scrollable page instead of the viewport.' },
      { name: 'selector', type: 'string', required: false, description: 'Capture only this element (CSS or Puppeteer selector).' },
      { name: 'ref', type: 'string', required: false, description: 'Capture only the element with this browser_snapshot ref.' },
      { name: 'annotate', type: 'boolean', required: false, description: 'Draw each visible interactive element\'s ref on the viewport screenshot (also assigns fresh refs).' },
    ],
    returns: [
      { field: 'format', type: 'string', description: 'MIME type of the captured snapshot image.' },
      { field: 'screenshotDataUri', type: 'string', description: 'Base64-encoded visual snapshot data URI.' },
    ],
    notes: ['Delivered in both structured tool output and MCP image content blocks.'],
  },
  {
    name: 'browser_new_tab',
    title: 'Open New Tab',
    category: 'Tab Management',
    summary: 'Opens an additional tab inside an existing browser context and switches focus to the newly created tab.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'url', type: 'string', required: false, description: 'Initial URL to load in the new tab.' },
    ],
    returns: [
      { field: 'tabId', type: 'string', description: 'Identifier assigned to the new tab.' },
      { field: 'tabCount', type: 'number', description: 'Total open tabs in the session.' },
    ],
    notes: ['Enforces the configured maximum tabs per session limit (default 3).'],
  },
  {
    name: 'browser_close_tab',
    title: 'Close Tab',
    category: 'Tab Management',
    summary: 'Closes a specific tab inside an active browser context and reassigns focus if the closed tab was active.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: true, description: 'Identifier of the tab to close.' },
    ],
    returns: [
      { field: 'closedTabId', type: 'string', description: 'Identifier of the removed tab.' },
      { field: 'activeTabId', type: 'string', description: 'Remaining tab now marked as active.' },
    ],
    notes: ['Refuses to close the final remaining tab; use browser_close_session to terminate the context.'],
  },
  {
    name: 'browser_list_tabs',
    title: 'List Session Tabs',
    category: 'Tab Management',
    summary: 'Lists every open tab within an isolated browser context along with its title, URL, and active indicator.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
    ],
    returns: [
      { field: 'activeTabId', type: 'string', description: 'Identifier of the currently focused tab.' },
      { field: 'tabs', type: 'array', description: 'Collection of tab summaries in the context.' },
    ],
    notes: ['Refreshes the session idle activity timestamp when invoked.'],
  },
  {
    name: 'browser_create_session',
    title: 'Create Browser Session',
    category: 'Session Management',
    summary: 'Provisions an isolated browser context with an initial tab, independent history stack, and dedicated form state.',
    parameters: [
      { name: 'initialUrl', type: 'string', required: false, description: 'Optional starting URL to load immediately on creation.' },
    ],
    returns: [
      { field: 'sessionId', type: 'string', description: 'Unique identifier for the isolated session.' },
      { field: 'activeTabId', type: 'string', description: 'Identifier of the initial tab.' },
    ],
    notes: ['Abandoned sessions are automatically cleaned up after the configured idle timeout (default 5 minutes).'],
  },
  {
    name: 'browser_close_session',
    title: 'Close Browser Session',
    category: 'Session Management',
    summary: 'Terminates an active browser context and releases all open tabs and memory associated with it.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the session to terminate.' },
    ],
    returns: [
      { field: 'sessionId', type: 'string', description: 'Identifier of the closed session.' },
      { field: 'closed', type: 'boolean', description: 'True once the session has been removed.' },
    ],
    notes: ['Subsequent calls referencing the closed session ID will fail with a not-found error.'],
  },
  {
    name: 'browser_get_session_status',
    title: 'Get Session Status',
    category: 'Session Management',
    summary: 'Returns lifecycle metadata, last activity timestamp, active tab ID, and open tab summaries for a session.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the session to inspect.' },
    ],
    returns: [
      { field: 'status', type: 'string', description: 'Current lifecycle state of the session.' },
      { field: 'tabs', type: 'array', description: 'Summary list of tabs held by the session.' },
    ],
    notes: ['Confirms session isolation and active tab count before dispatching automation tasks.'],
  },
];
