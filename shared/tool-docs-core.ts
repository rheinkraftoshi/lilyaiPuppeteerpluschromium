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
      'Enforces SSRF protection: blocks localhost, private IPv4/IPv6 ranges, and cloud metadata endpoints.',
      'Resets form input buffers and scroll position on the navigated tab.',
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
    summary: 'Locates the first DOM element matching a CSS selector, activates it, and follows link or form submit targets.',
    parameters: [
      { name: 'sessionId', type: 'string', required: true, description: 'Identifier of the active browser context.' },
      { name: 'tabId', type: 'string', required: false, description: 'Target tab identifier. Defaults to the active tab.' },
      { name: 'selector', type: 'string', required: false, description: 'CSS selector (or Puppeteer selector such as text/Sign in). Provide selector or ref.' },
      { name: 'ref', type: 'string', required: false, description: 'Element ref from browser_snapshot (for example e12). Takes precedence over selector.' },
    ],
    returns: [
      { field: 'clicked', type: 'string', description: 'Selector or ref that was activated.' },
      { field: 'dialog', type: 'object', description: 'Present when the click opened a JavaScript dialog; resolve it with browser_handle_dialog.' },
      { field: 'navigatedTo', type: 'string', description: 'New URL if the element triggered navigation.' },
      { field: 'tagName', type: 'string', description: 'HTML tag name of the clicked element.' },
    ],
    notes: [
      'Any href or form action triggered by a click undergoes SSRF URL validation before loading.',
      'Prefer refs from browser_snapshot over hand-written selectors.',
    ],
  },
  {
    name: 'browser_type',
    title: 'Type Into Field',
    category: 'Interaction',
    summary: 'Enters text into an input or textarea element matched by CSS selector, optionally clearing existing content first.',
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
    notes: ['Persists updated input state inside the isolated tab context for subsequent DOM reads or snapshots.'],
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
    notes: ['Scroll position is reflected in the tab summary and viewport snapshot metadata.'],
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
      { field: 'dispatched', type: 'boolean', description: 'Confirmation that the event was recorded.' },
    ],
    notes: ['Records the dispatched key on the tab activity trace for inspection.'],
  },
];
