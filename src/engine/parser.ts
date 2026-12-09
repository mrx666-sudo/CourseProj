export type ChainOperator = ';' | '&&' | '||';

export interface SimpleCommand {
  argv: string[];
  raw: string;
}

export interface Pipeline {
  commands: SimpleCommand[];
  operatorAfter: ChainOperator | null;
}

export interface ParseResult {
  pipelines: Pipeline[];
  error?: string;
}

interface Token {
  type: 'word' | 'pipe' | 'semi' | 'and' | 'or';
  value: string;
}

function expandVariables(text: string, env: Record<string, string>): string {
  return text.replace(/\$(\?|[A-Za-z_][A-Za-z0-9_]*|\{[A-Za-z_][A-Za-z0-9_]*\})/g, (_match, key: string) => {
    const clean = key.startsWith('{') && key.endsWith('}') ? key.slice(1, -1) : key;
    return env[clean] ?? '';
  });
}

function tokenize(input: string, env: Record<string, string>): { tokens: Token[]; error?: string } {
  const tokens: Token[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    // Skip whitespace
    while (i < len && /\s/.test(input[i])) i++;
    if (i >= len) break;

    const ch = input[i];

    // Comment starts when unquoted # appears at token boundary
    if (ch === '#') {
      break;
    }

    // Operators
    if (ch === ';') {
      tokens.push({ type: 'semi', value: ';' });
      i++;
      continue;
    }
    if (ch === '|') {
      if (input[i + 1] === '|') {
        tokens.push({ type: 'or', value: '||' });
        i += 2;
      } else {
        tokens.push({ type: 'pipe', value: '|' });
        i++;
      }
      continue;
    }
    if (ch === '&') {
      if (input[i + 1] === '&') {
        tokens.push({ type: 'and', value: '&&' });
        i += 2;
        continue;
      }
      return { tokens: [], error: `syntax error near unexpected token '&'` };
    }

    // Word token (supports mixed quotes & escapes)
    let word = '';
    while (i < len && !/\s/.test(input[i]) && !';|&'.includes(input[i])) {
      const c = input[i];

      if (c === "'") {
        i++;
        const start = i;
        while (i < len && input[i] !== "'") i++;
        if (i >= len) {
          return { tokens: [], error: `unexpected EOF while looking for matching "'"` };
        }
        word += input.slice(start, i);
        i++; // closing '
      } else if (c === '"') {
        i++;
        let segment = '';
        while (i < len && input[i] !== '"') {
          if (input[i] === '\\' && i + 1 < len) {
            const next = input[i + 1];
            if (next === '"' || next === '\\' || next === '$') {
              segment += next;
              i += 2;
              continue;
            }
          }
          segment += input[i];
          i++;
        }
        if (i >= len) {
          return { tokens: [], error: `unexpected EOF while looking for matching '"'` };
        }
        word += expandVariables(segment, env);
        i++; // closing "
      } else if (c === '\\') {
        if (i + 1 < len) {
          word += input[i + 1];
          i += 2;
        } else {
          i++;
        }
      } else {
        // Collect unquoted chunk until special char
        let chunk = '';
        while (
          i < len &&
          !/\s/.test(input[i]) &&
          !';|&"\'\\'.includes(input[i])
        ) {
          chunk += input[i];
          i++;
        }
        word += expandVariables(chunk, env);
      }
    }

    tokens.push({ type: 'word', value: word });
  }

  return { tokens };
}

export function parseCommandLine(input: string, env: Record<string, string>): ParseResult {
  const { tokens, error } = tokenize(input, env);
  if (error) {
    return { pipelines: [], error };
  }
  if (tokens.length === 0) {
    return { pipelines: [] };
  }

  const pipelines: Pipeline[] = [];
  let currentPipeline: SimpleCommand[] = [];
  let currentArgv: string[] = [];

  const flushCommand = (): string | null => {
    if (currentArgv.length === 0) {
      return 'syntax error near unexpected token';
    }
    currentPipeline.push({
      argv: currentArgv,
      raw: currentArgv.join(' '),
    });
    currentArgv = [];
    return null;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'word') {
      currentArgv.push(tok.value);
      continue;
    }

    if (tok.type === 'pipe') {
      const err = flushCommand();
      if (err) {
        return { pipelines: [], error: `syntax error near unexpected token '|'` };
      }
      continue;
    }

    // Chain operators: ; && ||
    if (tok.type === 'semi' && currentArgv.length === 0 && currentPipeline.length === 0) {
      return { pipelines: [], error: `syntax error near unexpected token ';'` };
    }
    const err = flushCommand();
    if (err) {
      return { pipelines: [], error: `syntax error near unexpected token '${tok.value}'` };
    }

    const op: ChainOperator = tok.type === 'semi' ? ';' : tok.type === 'and' ? '&&' : '||';
    pipelines.push({
      commands: currentPipeline,
      operatorAfter: op,
    });
    currentPipeline = [];
  }

  // Trailing tokens check
  if (currentArgv.length > 0) {
    currentPipeline.push({
      argv: currentArgv,
      raw: currentArgv.join(' '),
    });
    pipelines.push({
      commands: currentPipeline,
      operatorAfter: null,
    });
  } else if (currentPipeline.length > 0) {
    // Ended with trailing pipe `ls |`
    return { pipelines: [], error: `syntax error: unexpected end of command after '|'` };
  } else if (pipelines.length > 0) {
    const lastOp = pipelines[pipelines.length - 1].operatorAfter;
    if (lastOp === '&&' || lastOp === '||') {
      return { pipelines: [], error: `syntax error: unexpected end of command after '${lastOp}'` };
    }
    // Trailing ';' is valid in bash
    pipelines[pipelines.length - 1].operatorAfter = null;
  }

  return { pipelines };
}
