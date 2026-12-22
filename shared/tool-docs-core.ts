import { ToolDocumentation } from './tool-documentation.js';

export const navigationAndInteractionDocs: ToolDocumentation[] = [
  {
    name: 'browser_navigate',
    title: 'Navigate to URL',
    category: 'Navigation',
    summary: 'Loads a validated web address or local sandbox page in the target Chromium tab and pushes an entry onto its history stack.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the currently active tab.' },
      { name: 'url', type: 'string', required: true, description: 'Destination HTTP, HTTPS, or sandbox URL to open.' },
    ],
    returns: [
      { field: 'url', type: 'string', description: 'Final resolved URL after any allowed redirects.' },
      { field: 'title', type: 'string', description: 'Document title extracted from the loaded page.' },
      { field: 'statusCode', type: 'number', description: 'HTTP status code returned by the origin.' },
    ],
    notes: [
      'Enforces SSRF protection: blocks localhost, private IPv4/IPv6 ranges, and cloud metadata endpoints (including redirects and sub-resources).',
      'Clears any previously assigned browser_snapshot refs on the navigated tab.',
    ],
  },
  {
    name: 'browser_back',
    title: 'Navigate Back',
    category: 'Navigation',
    summary: 'Moves one step backward in the tab navigation history stack and reloads that document.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
    ],
    returns: [
      { field: 'url', type: 'string', description: 'Previous URL restored from history.' },
      { field: 'title', type: 'string', description: 'Title of the restored page.' },
    ],
    notes: ['Returns an error if the tab is already at the earliest entry in its history stack.'],
  },
  {
    name: 'browser_forward',
    title: 'Navigate Forward',
    category: 'Navigation',
    summary: 'Moves one step forward in the tab navigation history stack after a back navigation.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
    ],
    returns: [
      { field: 'url', type: 'string', description: 'Forward URL restored from history.' },
      { field: 'title', type: 'string', description: 'Title of the restored page.' },
    ],
    notes: ['Returns an error if there is no forward entry ahead of the current history index.'],
  },
  {
    name: 'browser_refresh',
    title: 'Refresh Page',
    category: 'Navigation',
    summary: 'Reloads the active URL in the specified tab without altering its history stack position.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
    ],
    returns: [
      { field: 'url', type: 'string', description: 'Reloaded URL.' },
      { field: 'title', type: 'string', description: 'Updated document title.' },
    ],
    notes: ['Subject to the configured navigation timeout and SSRF redirect checks.'],
  },
  {
    name: 'browser_click',
    title: 'Click Element',
    category: 'Interaction',
    summary: 'Locates an element by CSS/Puppeteer selector or browser_snapshot ref, clicks it in Chromium, and waits briefly for navigation or dialogs.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'selector', type: 'string', required: false, description: 'CSS selector (or Puppeteer selector such as text/Sign in). Provide selector or ref.' },
      { name: 'ref', type: 'string', required: false, description: 'Element ref from browser_snapshot (for example e12). Takes precedence over selector.' },
    ],
    returns: [
      { field: 'clicked', type: 'string', description: 'Selector or ref that was activated.' },
      { field: 'tagName', type: 'string', description: 'HTML tag name of the clicked element.' },
      { field: 'text', type: 'string', description: 'Trimmed text preview of the clicked element (up to 200 characters).' },
      { field: 'navigated', type: 'boolean', description: 'True if the click triggered a page navigation.' },
      { field: 'navigatedTo', type: 'string', description: 'New URL when navigated is true.' },
      { field: 'dialog', type: 'object', description: 'Present when the click opened a JavaScript dialog; resolve it with browser_handle_dialog.' },
      { field: 'dialogNote', type: 'string', description: 'Reminder to call browser_handle_dialog when a dialog is open.' },
      { field: 'url', type: 'string', description: 'Current tab URL after the click.' },
      { field: 'title', type: 'string', description: 'Current tab document title after the click.' },
    ],
    notes: [
      'Navigations triggered by a click undergo Chromium request interception and SSRF validation.',
      'Prefer refs from browser_snapshot over hand-written selectors.',
    ],
  },
  {
    name: 'browser_type',
    title: 'Type Into Field',
    category: 'Interaction',
    summary: 'Focuses an input or textarea matched by CSS/Puppeteer selector or ref and types real keyboard events, optionally clearing existing text first.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'selector', type: 'string', required: false, description: 'CSS selector for the target text field. Provide selector or ref.' },
      { name: 'ref', type: 'string', required: false, description: 'Element ref from browser_snapshot (for example e12). Takes precedence over selector.' },
      { name: 'text', type: 'string', required: true, description: 'Character sequence to write into the field.' },
      { name: 'clearFirst', type: 'boolean', required: false, description: 'When true, clears the current value before typing.' },
    ],
    returns: [
      { field: 'target', type: 'string', description: 'Selector or ref that was filled.' },
      { field: 'valueLength', type: 'number', description: 'Total character count stored in the field.' },
    ],
    notes: ['Dispatches real Chromium keyboard input events so client-side handlers and validation run naturally.'],
  },
  {
    name: 'browser_scroll',
    title: 'Scroll Viewport',
    category: 'Interaction',
    summary: 'Adjusts the vertical scroll offset of the tab viewport upward, downward, or directly to the top or bottom.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'direction', type: 'up | down | top | bottom', required: false, description: 'Scroll direction. Defaults to down.' },
      { name: 'amount', type: 'number', required: false, description: 'Pixel distance for relative up or down scrolling.' },
    ],
    returns: [
      { field: 'scrollY', type: 'number', description: 'Resulting vertical scroll offset in pixels.' },
    ],
    notes: ['Uses window.scrollTo / window.scrollBy in the active page; default distance is 400 px for up/down.'],
  },
  {
    name: 'browser_select',
    title: 'Select Dropdown Option',
    category: 'Interaction',
    summary: 'Selects an option matching the specified value attribute inside a <select> element.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'selector', type: 'string', required: false, description: 'CSS selector for the <select> element. Provide selector or ref.' },
      { name: 'ref', type: 'string', required: false, description: 'Element ref from browser_snapshot (for example e12). Takes precedence over selector.' },
      { name: 'value', type: 'string', required: true, description: 'Option value attribute to mark as selected.' },
    ],
    returns: [
      { field: 'target', type: 'string', description: 'Selector or ref of the select element.' },
      { field: 'selectedValue', type: 'string', description: 'Active option value after selection.' },
    ],
    notes: ['Returns a validation error if no <option> with the given value exists in the target element.'],
  },
  {
    name: 'browser_press_key',
    title: 'Press Keyboard Key',
    category: 'Interaction',
    summary: 'Dispatches a named keyboard key event to the active tab context.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'key', type: 'string', required: true, description: 'Key name such as Enter, Escape, Tab, or ArrowDown.' },
    ],
    returns: [
      { field: 'key', type: 'string', description: 'Key identifier that was dispatched.' },
      { field: 'dispatched', type: 'boolean', description: 'Confirmation that the key press was sent to Chromium.' },
      { field: 'navigated', type: 'boolean', description: 'True if the key press triggered a navigation (for example Enter submitting a form).' },
      { field: 'dialog', type: 'object', description: 'Present when the key press opened a JavaScript dialog; resolve it with browser_handle_dialog.' },
      { field: 'dialogNote', type: 'string', description: 'Reminder to call browser_handle_dialog when a dialog is open.' },
      { field: 'url', type: 'string', description: 'Current tab URL after the key press.' },
    ],
    notes: ['Validates key names against Puppeteer KeyInput values and returns an error with examples for unknown keys.'],
  },
];
