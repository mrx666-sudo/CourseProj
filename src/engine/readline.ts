export interface CompletionResult {
  /** Replacement text for the current token */
  matches: string[];
  /** Start index of the token being completed in the input buffer */
  tokenStart: number;
  /** End index of the token being completed in the input buffer */
  tokenEnd: number;
  /** Whether to append a trailing space on unique completion (e.g., false for dirs ending with '/') */
  appendSpace?: boolean;
}

export interface ReadlineHooks {
  getPromptHtml: () => string;
  getHistory: () => string[];
  onSubmit: (line: string) => void;
  onInterrupt: (currentLine: string) => void;
  onClear: () => void;
  onEof: () => void;
  onComplete: (buffer: string, cursor: number) => CompletionResult;
  onShowCompletions: (matches: string[]) => void;
  onScrollToBottom: () => void;
}

function longestCommonPrefix(items: string[]): string {
  if (items.length === 0) return '';
  let prefix = items[0];
  for (let i = 1; i < items.length; i++) {
    let j = 0;
    while (j < prefix.length && j < items[i].length && prefix[j] === items[i][j]) {
      j++;
    }
    prefix = prefix.slice(0, j);
    if (!prefix) break;
  }
  return prefix;
}

export class Readline {
  readonly element: HTMLDivElement;
  private readonly promptEl: HTMLSpanElement;
  private readonly lineEl: HTMLSpanElement;
  private readonly beforeEl: HTMLSpanElement;
  private readonly cursorEl: HTMLSpanElement;
  private readonly afterEl: HTMLSpanElement;
  private readonly hiddenInput: HTMLInputElement;
  private readonly hooks: ReadlineHooks;

  private buffer = '';
  private cursor = 0;
  private killBuffer = '';
  private historyIndex = -1;
  private draftBuffer = '';
  private lastTabKey = '';
  private isComposing = false;
  private isFocused = false;
  private typingTimer: number | null = null;

  // Ctrl+R reverse-i-search state
  private searchMode = false;
  private searchQuery = '';
  private searchMatchIndex = -1;
  private searchMatchedCmd = '';

  constructor(hooks: ReadlineHooks) {
    this.hooks = hooks;

    this.element = document.createElement('div');
    this.element.className = 'term-prompt-line';

    this.promptEl = document.createElement('span');
    this.promptEl.className = 'term-prompt';

    this.lineEl = document.createElement('span');
    this.lineEl.className = 'term-input-display';

    this.beforeEl = document.createElement('span');
    this.beforeEl.className = 'term-input-before';

    this.cursorEl = document.createElement('span');
    this.cursorEl.className = 'term-cursor';
    this.cursorEl.textContent = ' ';

    this.afterEl = document.createElement('span');
    this.afterEl.className = 'term-input-after';

    this.lineEl.append(this.beforeEl, this.cursorEl, this.afterEl);

    this.hiddenInput = document.createElement('input');
    this.hiddenInput.type = 'text';
    this.hiddenInput.className = 'term-hidden-input';
    this.hiddenInput.autocomplete = 'off';
    this.hiddenInput.autocapitalize = 'off';
    this.hiddenInput.spellcheck = false;
    this.hiddenInput.setAttribute('autocorrect', 'off');
    this.hiddenInput.setAttribute('aria-label', 'Terminal command input');

    this.element.append(this.promptEl, this.lineEl, this.hiddenInput);

    this.bindEvents();
    this.render();
  }

  focus(scrollToBottom = true): void {
    this.hiddenInput.focus({ preventScroll: true });
    if (scrollToBottom) {
      this.hooks.onScrollToBottom();
    }
  }

  blur(): void {
    this.hiddenInput.blur();
  }

  setVisible(visible: boolean): void {
    this.element.hidden = !visible;
  }

  getBuffer(): string {
    return this.buffer;
  }

  isEmpty(): boolean {
    return this.buffer.length === 0 && !this.searchMode;
  }

  /** Programmatically update the prompt buffer (used by typewriter / AutoPilot) */
  setProgrammaticBuffer(text: string): void {
    this.exitSearchMode();
    this.historyIndex = -1;
    this.draftBuffer = '';
    this.lastTabKey = '';
    this.buffer = text;
    this.cursor = text.length;
    this.markTyping();
    this.render();
    this.hooks.onScrollToBottom();
  }

  resetLine(): void {
    this.buffer = '';
    this.cursor = 0;
    this.historyIndex = -1;
    this.draftBuffer = '';
    this.lastTabKey = '';
    this.exitSearchMode();
    this.syncHiddenInput();
    this.render();
  }

  refreshPrompt(): void {
    this.render();
  }

  private bindEvents(): void {
    this.hiddenInput.addEventListener('focus', () => {
      this.isFocused = true;
      this.element.classList.add('is-focused');
      this.render();
    });

    this.hiddenInput.addEventListener('blur', () => {
      this.isFocused = false;
      this.element.classList.remove('is-focused');
      this.render();
    });

    this.hiddenInput.addEventListener('compositionstart', () => {
      this.isComposing = true;
    });

    this.hiddenInput.addEventListener('compositionend', () => {
      this.isComposing = false;
      this.pullFromHiddenInput();
    });

    this.hiddenInput.addEventListener('input', () => {
      if (this.isComposing) return;
      this.pullFromHiddenInput();
    });

    this.hiddenInput.addEventListener('keydown', (e) => {
      if (this.isComposing || e.isComposing) return;
      this.handleKeyDown(e);
    });
  }

  private pullFromHiddenInput(): void {
    const val = this.hiddenInput.value;
    if (!val) return;
    this.hiddenInput.value = '';
    this.lastTabKey = '';

    if (this.searchMode) {
      this.searchQuery += val;
      this.updateReverseSearch(this.hooks.getHistory().length - 1);
      this.markTyping();
      this.render();
      return;
    }

    this.insertText(val);
  }

  private insertText(text: string): void {
    // Strip newlines if pasted multi-line; collapse to single line
    const clean = text.replace(/\r?\n/g, ' ');
    this.buffer = this.buffer.slice(0, this.cursor) + clean + this.buffer.slice(this.cursor);
    this.cursor += clean.length;
    this.historyIndex = -1;
    this.markTyping();
    this.render();
    this.hooks.onScrollToBottom();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
    const alt = e.altKey && !e.ctrlKey && !e.metaKey;
    const key = e.key;

    // Allow browser copy/paste when Ctrl+Shift+C / Ctrl+Shift+V or standard Ctrl+V
    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'v') {
      return;
    }
    // Allow Ctrl+C to copy when text is selected in the terminal output!
    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'c') {
      const selection = window.getSelection()?.toString();
      if (selection && selection.length > 0) {
        return;
      }
    }

    if (this.searchMode) {
      this.handleSearchKeyDown(e);
      return;
    }

    if (key !== 'Tab') {
      this.lastTabKey = '';
    }

    // Enter -> submit
    if (key === 'Enter') {
      e.preventDefault();
      const submitted = this.buffer;
      this.resetLine();
      this.hooks.onSubmit(submitted);
      return;
    }

    // Tab -> autocomplete
    if (key === 'Tab') {
      e.preventDefault();
      this.handleTab();
      return;
    }

    // Backspace
    if (key === 'Backspace') {
      e.preventDefault();
      if (this.cursor > 0) {
        this.buffer = this.buffer.slice(0, this.cursor - 1) + this.buffer.slice(this.cursor);
        this.cursor--;
        this.markTyping();
        this.render();
      }
      return;
    }

    // Delete
    if (key === 'Delete') {
      e.preventDefault();
      if (this.cursor < this.buffer.length) {
        this.buffer = this.buffer.slice(0, this.cursor) + this.buffer.slice(this.cursor + 1);
        this.markTyping();
        this.render();
      }
      return;
    }

    // Cursor navigation
    if (key === 'ArrowLeft' || (ctrl && key.toLowerCase() === 'b')) {
      e.preventDefault();
      if (e.ctrlKey && key === 'ArrowLeft') {
        this.moveWordBack();
      } else if (this.cursor > 0) {
        this.cursor--;
      }
      this.markTyping();
      this.render();
      return;
    }

    if (key === 'ArrowRight' || (ctrl && key.toLowerCase() === 'f')) {
      e.preventDefault();
      if (e.ctrlKey && key === 'ArrowRight') {
        this.moveWordForward();
      } else if (this.cursor < this.buffer.length) {
        this.cursor++;
      }
      this.markTyping();
      this.render();
      return;
    }

    if (alt && key.toLowerCase() === 'b') {
      e.preventDefault();
      this.moveWordBack();
      this.markTyping();
      this.render();
      return;
    }

    if (alt && key.toLowerCase() === 'f') {
      e.preventDefault();
      this.moveWordForward();
      this.markTyping();
      this.render();
      return;
    }

    if (key === 'Home' || (ctrl && key.toLowerCase() === 'a')) {
      e.preventDefault();
      this.cursor = 0;
      this.markTyping();
      this.render();
      return;
    }

    if (key === 'End' || (ctrl && key.toLowerCase() === 'e')) {
      e.preventDefault();
      this.cursor = this.buffer.length;
      this.markTyping();
      this.render();
      return;
    }

    // History navigation
    if (key === 'ArrowUp' || (ctrl && key.toLowerCase() === 'p')) {
      e.preventDefault();
      this.navigateHistory(-1);
      return;
    }

    if (key === 'ArrowDown' || (ctrl && key.toLowerCase() === 'n')) {
      e.preventDefault();
      this.navigateHistory(1);
      return;
    }

    // Readline kill / yank / control keys
    if (ctrl) {
      const lower = key.toLowerCase();
      switch (lower) {
        case 'c': {
          e.preventDefault();
          const prev = this.buffer;
          this.resetLine();
          this.hooks.onInterrupt(prev);
          return;
        }
        case 'l': {
          e.preventDefault();
          this.hooks.onClear();
          return;
        }
        case 'u': {
          e.preventDefault();
          if (this.cursor > 0) {
            this.killBuffer = this.buffer.slice(0, this.cursor);
            this.buffer = this.buffer.slice(this.cursor);
            this.cursor = 0;
            this.markTyping();
            this.render();
          }
          return;
        }
        case 'k': {
          e.preventDefault();
          if (this.cursor < this.buffer.length) {
            this.killBuffer = this.buffer.slice(this.cursor);
            this.buffer = this.buffer.slice(0, this.cursor);
            this.markTyping();
            this.render();
          }
          return;
        }
        case 'w': {
          e.preventDefault();
          this.killPrevWord();
          return;
        }
        case 'y': {
          e.preventDefault();
          if (this.killBuffer) {
            this.insertText(this.killBuffer);
          }
          return;
        }
        case 'd': {
          e.preventDefault();
          if (this.buffer.length === 0) {
            this.hooks.onEof();
          } else if (this.cursor < this.buffer.length) {
            this.buffer = this.buffer.slice(0, this.cursor) + this.buffer.slice(this.cursor + 1);
            this.markTyping();
            this.render();
          }
          return;
        }
        case 'r': {
          e.preventDefault();
          this.enterSearchMode();
          return;
        }
      }
    }
  }

  private enterSearchMode(): void {
    this.searchMode = true;
    this.searchQuery = '';
    this.searchMatchIndex = this.hooks.getHistory().length;
    this.searchMatchedCmd = '';
    this.render();
  }

  private exitSearchMode(): void {
    this.searchMode = false;
    this.searchQuery = '';
    this.searchMatchIndex = -1;
    this.searchMatchedCmd = '';
  }

  private handleSearchKeyDown(e: KeyboardEvent): void {
    const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
    const key = e.key;

    if (ctrl && key.toLowerCase() === 'r') {
      e.preventDefault();
      const startFrom = this.searchMatchIndex > 0 ? this.searchMatchIndex - 1 : this.hooks.getHistory().length - 1;
      this.updateReverseSearch(startFrom);
      this.render();
      return;
    }

    if ((ctrl && (key.toLowerCase() === 'c' || key.toLowerCase() === 'g')) || key === 'Escape') {
      e.preventDefault();
      this.exitSearchMode();
      this.render();
      return;
    }

    if (key === 'Backspace') {
      e.preventDefault();
      this.searchQuery = this.searchQuery.slice(0, -1);
      this.updateReverseSearch(this.hooks.getHistory().length - 1);
      this.render();
      return;
    }

    if (key === 'Enter') {
      e.preventDefault();
      const cmd = this.searchMatchedCmd;
      this.exitSearchMode();
      this.resetLine();
      if (cmd) {
        this.hooks.onSubmit(cmd);
      }
      return;
    }

    if (key === 'Tab' || key === 'ArrowRight' || key === 'ArrowLeft') {
      e.preventDefault();
      if (this.searchMatchedCmd) {
        this.buffer = this.searchMatchedCmd;
        this.cursor = this.buffer.length;
      }
      this.exitSearchMode();
      this.render();
      return;
    }
  }

  private updateReverseSearch(fromIndex: number): void {
    const history = this.hooks.getHistory();
    if (!this.searchQuery) {
      this.searchMatchedCmd = '';
      this.searchMatchIndex = history.length;
      return;
    }

    for (let i = Math.min(fromIndex, history.length - 1); i >= 0; i--) {
      if (history[i].includes(this.searchQuery)) {
        this.searchMatchIndex = i;
        this.searchMatchedCmd = history[i];
        return;
      }
    }

    this.searchMatchIndex = -1;
    this.searchMatchedCmd = '';
  }

  private navigateHistory(delta: -1 | 1): void {
    const history = this.hooks.getHistory();
    if (history.length === 0) return;

    if (this.historyIndex === -1) {
      if (delta === 1) return;
      this.draftBuffer = this.buffer;
      this.historyIndex = history.length - 1;
    } else {
      const next = this.historyIndex + delta;
      if (next < 0) {
        return;
      }
      if (next >= history.length) {
        this.historyIndex = -1;
        this.buffer = this.draftBuffer;
        this.cursor = this.buffer.length;
        this.render();
        return;
      }
      this.historyIndex = next;
    }

    this.buffer = history[this.historyIndex];
    this.cursor = this.buffer.length;
    this.markTyping();
    this.render();
    this.hooks.onScrollToBottom();
  }

  private moveWordBack(): void {
    let i = this.cursor;
    while (i > 0 && /\s/.test(this.buffer[i - 1])) i--;
    while (i > 0 && !/\s/.test(this.buffer[i - 1])) i--;
    this.cursor = i;
  }

  private moveWordForward(): void {
    let i = this.cursor;
    const len = this.buffer.length;
    while (i < len && /\s/.test(this.buffer[i])) i++;
    while (i < len && !/\s/.test(this.buffer[i])) i++;
    this.cursor = i;
  }

  private killPrevWord(): void {
    if (this.cursor === 0) return;
    let i = this.cursor;
    while (i > 0 && /\s/.test(this.buffer[i - 1])) i--;
    while (i > 0 && !/\s/.test(this.buffer[i - 1])) i--;
    this.killBuffer = this.buffer.slice(i, this.cursor);
    this.buffer = this.buffer.slice(0, i) + this.buffer.slice(this.cursor);
    this.cursor = i;
    this.markTyping();
    this.render();
  }

  private handleTab(): void {
    const result = this.hooks.onComplete(this.buffer, this.cursor);
    const { matches, tokenStart, tokenEnd, appendSpace = true } = result;
    if (matches.length === 0) return;

    const currentToken = this.buffer.slice(tokenStart, tokenEnd);

    if (matches.length === 1) {
      const match = matches[0];
      const suffix = appendSpace && !match.endsWith('/') ? ' ' : '';
      const replacement = `${match}${suffix}`;
      this.buffer = this.buffer.slice(0, tokenStart) + replacement + this.buffer.slice(tokenEnd);
      this.cursor = tokenStart + replacement.length;
      this.lastTabKey = '';
      this.markTyping();
      this.render();
      return;
    }

    const common = longestCommonPrefix(matches);
    if (common.length > currentToken.length) {
      this.buffer = this.buffer.slice(0, tokenStart) + common + this.buffer.slice(tokenEnd);
      this.cursor = tokenStart + common.length;
      this.lastTabKey = `${this.buffer}@${this.cursor}`;
      this.markTyping();
      this.render();
      return;
    }

    const tabKey = `${this.buffer}@${this.cursor}`;
    if (this.lastTabKey === tabKey) {
      this.hooks.onShowCompletions(matches);
      this.lastTabKey = '';
    } else {
      this.lastTabKey = tabKey;
    }
  }

  private markTyping(): void {
    this.element.classList.add('is-typing');
    if (this.typingTimer !== null) {
      window.clearTimeout(this.typingTimer);
    }
    this.typingTimer = window.setTimeout(() => {
      this.element.classList.remove('is-typing');
      this.typingTimer = null;
    }, 500);
  }

  private syncHiddenInput(): void {
    this.hiddenInput.value = '';
  }

  private render(): void {
    if (this.searchMode) {
      const failed = this.searchQuery.length > 0 && !this.searchMatchedCmd;
      const label = failed ? 'failing reverse-i-search' : 'reverse-i-search';
      this.promptEl.textContent = `(${label})\`${this.searchQuery}': `;
      this.beforeEl.textContent = this.searchMatchedCmd;
      this.cursorEl.textContent = ' ';
      this.afterEl.textContent = '';
      this.element.classList.toggle('is-focused', this.isFocused);
      return;
    }

    this.promptEl.innerHTML = this.hooks.getPromptHtml();

    const before = this.buffer.slice(0, this.cursor);
    const charAtCursor = this.cursor < this.buffer.length ? this.buffer[this.cursor] : ' ';
    const after = this.cursor < this.buffer.length ? this.buffer.slice(this.cursor + 1) : '';

    this.beforeEl.textContent = before;
    this.cursorEl.textContent = charAtCursor;
    this.afterEl.textContent = after;
    this.element.classList.toggle('is-focused', this.isFocused);
  }
}
