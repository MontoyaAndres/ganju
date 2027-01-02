import { color } from './output.js';

interface CommandHelp {
  summary: string;
  usage: string[];
  flags?: Array<[string, string]>;
  examples?: string[];
  /** Acts on the linked project, so `--project` applies. */
  project?: boolean;
}

const JSON_FLAG: [string, string] = ['--json', 'machine-readable output'];

/** Each command's own help: what `ganju <command> --help` prints. */
export const COMMANDS: Record<string, CommandHelp> = {
  init: {
    summary: 'Scaffold a project that deploys as-is.',
    usage: ['ganju init [dir]'],
    flags: [
      ['--ts', 'TypeScript, with package.json and tsconfig'],
      ['--empty', 'no example tool'],
      ['--organization <name|id>', 'link it too, without the prompts'],
      ['--project <name|id>', 'the project to link it to']
    ],
    examples: ['ganju init my-tools --ts']
  },
  login: {
    summary: 'Sign in on this machine, in your browser.',
    usage: ['ganju login']
  },
  logout: {
    summary: 'Forget the stored token. Nothing you deployed changes.',
    usage: ['ganju logout']
  },
  whoami: {
    summary: 'Who this machine is signed in as, and against which API.',
    usage: ['ganju whoami']
  },
  link: {
    summary:
      'Point ganju.json at an organization and project. Creates the file if there is none.',
    usage: ['ganju link', 'ganju link --status'],
    flags: [
      ['--organization <name|id>', 'skip the first prompt'],
      ['--project <name|id>', 'skip the second prompt'],
      ['--status', 'show what ganju.json is linked to, without changing it']
    ],
    examples: ['ganju link --organization "Acme" --project "Support bot"']
  },
  build: {
    summary: 'Lint the tools, compile and minify, and report the size.',
    usage: ['ganju build'],
    flags: [
      ['--no-minify', 'keep the bundle readable'],
      [
        '--strict',
        'fail on tool linter warnings, or when allowedHosts is empty'
      ]
    ]
  },
  deploy: {
    summary: 'Build, upload and publish.',
    usage: ['ganju deploy'],
    flags: [
      ['--draft', 'save the version without publishing it'],
      ['--force', 'replace a live version made in the app'],
      ['--no-minify', 'keep the bundle readable']
    ],
    examples: ['ganju deploy', 'ganju deploy --project "Support bot (test)"'],
    project: true
  },
  test: {
    summary: 'Run one tool without publishing it.',
    usage: ['ganju test <tool>'],
    flags: [
      ["--input '<json>'", 'the arguments to call the tool with'],
      ['--input-file <path>', 'the same, from a file'],
      [
        '--version <n|latest|active>',
        'run an existing version instead of this code'
      ],
      ['--keep-draft', 'keep the draft the test uploads'],
      [
        '-y, --yes',
        'run a function that writes data without asking (required without a terminal)'
      ],
      JSON_FLAG
    ],
    examples: [`ganju test lookup-order --input '{"orderId":"A-1"}'`],
    project: true
  },
  logs: {
    summary: 'Recent calls of your tools, with their ctx.log output.',
    usage: ['ganju logs'],
    flags: [
      ['--tool <name>', 'only this tool'],
      ['--limit <n>', 'how many entries (default 20)'],
      ['--follow', 'keep polling for new calls'],
      JSON_FLAG
    ],
    examples: ['ganju logs --tool lookup-order --follow'],
    project: true
  },
  versions: {
    summary: 'Every version, and which one is live.',
    usage: ['ganju versions'],
    flags: [JSON_FLAG],
    project: true
  },
  rollback: {
    summary: 'Put a previously live version back.',
    usage: ['ganju rollback <version>'],
    examples: ['ganju rollback 12'],
    project: true
  },
  secret: {
    summary: 'The values ctx.secret() reads.',
    usage: [
      'ganju secret list',
      'ganju secret set NAME VALUE',
      'ganju secret rm NAME'
    ],
    examples: [
      'GANJU_SECRET_VALUE=… ganju secret set API_KEY   (kept out of shell history)'
    ],
    project: true
  },
  token: {
    summary: 'Credentials for CI, scoped to this project.',
    usage: [
      'ganju token list',
      'ganju token create "<name>"',
      'ganju token revoke <name or id>'
    ],
    flags: [
      ['--expires <days|never>', 'create: when it stops working'],
      JSON_FLAG
    ],
    examples: ['ganju token create "GitHub Actions" --expires 90'],
    project: true
  },
  chat: {
    summary:
      'Talk to the bot as a customer would. Only actions that read run, unless --allow-writes.',
    usage: [
      'ganju chat',
      'ganju chat "<message>" ["<message>"…]',
      'ganju chat --file cases.yaml'
    ],
    flags: [
      [
        '--file <path>',
        'run the cases in a YAML or JSON file; fails if one does'
      ],
      ['--allow-writes', 'run every action for real'],
      JSON_FLAG
    ],
    examples: ['ganju chat "Hola" "¿Cuánto cuesta el domicilio?"'],
    project: true
  },
  instructions: {
    summary: 'How the bot is told to answer on channels.',
    usage: [
      'ganju instructions get',
      'ganju instructions set "<text>"',
      'ganju instructions set --file bot.md'
    ],
    flags: [
      ['--file <path>', 'set: read them from a file (- for stdin)'],
      ['--clear', 'set: remove them'],
      JSON_FLAG
    ],
    project: true
  },
  resource: {
    summary: "The bot's knowledge: what it can search.",
    usage: [
      'ganju resource list',
      'ganju resource add <file...>',
      'ganju resource add-site <url>',
      'ganju resource rm <title, URI or id>'
    ],
    flags: [
      [
        '--title <title>',
        "add/add-site: a name (default: the file's name or the site's address)"
      ],
      ['--description <text>', "add/add-site: what it's about; searched too"],
      ['--replace', 'add: update the file that has the same URI'],
      ['--max-pages <n>', 'add-site: pages to crawl (default 100)'],
      ['--max-depth <n>', 'add-site: clicks from the first page (default 3)'],
      ['--wait', 'add/add-site: wait until the bot can search it'],
      ['-y, --yes', "rm: don't ask"],
      JSON_FLAG
    ],
    examples: ['ganju resource add docs/*.md --replace --wait'],
    project: true
  },
  project: {
    summary: "Change the project's name. Its MCP address stays the same.",
    usage: ['ganju project rename "<name>"'],
    flags: [JSON_FLAG],
    project: true
  },
  channel: {
    summary: 'Where the bot answers.',
    usage: ['ganju channel list', 'ganju channel templates'],
    flags: [JSON_FLAG],
    project: true
  },
  version: {
    summary: 'The installed CLI version.',
    usage: ['ganju version']
  }
};

const PROJECT_FLAG: [string, string] = [
  '--project <name|id>',
  'run it on another project of the linked organization'
];

export const commandHelp = (command: string): string | null => {
  const help = COMMANDS[command];
  if (!help) return null;
  const flags = [
    ...(help.flags ?? []),
    ...(help.project ? [PROJECT_FLAG] : [])
  ];
  const width = Math.max(0, ...flags.map(([flag]) => flag.length));
  const lines = [
    `${color.bold(`ganju ${command}`)} — ${help.summary}`,
    '',
    color.bold('Usage'),
    ...help.usage.map(line => `  ${line}`)
  ];
  if (flags.length) {
    lines.push(
      '',
      color.bold('Flags'),
      ...flags.map(([flag, text]) => `  ${flag.padEnd(width)}  ${text}`)
    );
  }
  if (help.examples?.length) {
    lines.push(
      '',
      color.bold(help.examples.length > 1 ? 'Examples' : 'Example'),
      ...help.examples.map(line => `  ${line}`)
    );
  }
  lines.push('', color.gray('Every command: ganju help'));
  return lines.join('\n');
};
